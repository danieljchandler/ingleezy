import {
  closeSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

export interface PhoneViolation {
  kind: "horizontal-scroll" | "text-overflow" | "tap-target";
  selector: string;
  text: string;
  size: string;
  detail?: string;
}

export interface PhoneBaselineEntry {
  path: string;
  kind: PhoneViolation["kind"];
  selector: string;
  text: string;
  reason: string;
}

export interface PhoneBaseline {
  version: 1;
  known: PhoneBaselineEntry[];
}

interface PhoneAuditResult {
  url: string;
  viewportWidth: number;
  viewportHeight: number;
  violations: PhoneViolation[];
}

const MIN_TAP_PX = 44;
const TAP_TOLERANCE_PX = 0.5;
const EDGE_TOLERANCE_PX = 1;

const DEFAULT_BASELINE_REASON =
  "pre-existing on main 2026-12-06; fix tracked separately";

const SUPPORT_DIR = dirname(fileURLToPath(import.meta.url));
const BASELINE_PATH = join(SUPPORT_DIR, "phoneBaseline.json");
const LOCK_PATH = join(SUPPORT_DIR, "phoneBaseline.json.lock");

const LOCK_RETRY_MS = 25;
const LOCK_MAX_ATTEMPTS = 240;
const LOCK_STALE_MS = 30_000;

const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEGMENT_RE = /^\d+$/;

const warnedKnownKeys = new Set<string>();

/**
 * Normalize a URL (or pathname) to a baseline path by replacing any UUID or
 * numeric path segment with `:id`.
 */
export function normalizePhonePath(url: string): string {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    pathname = url.split("?")[0] ?? "/";
  }
  return pathname
    .split("/")
    .map((segment) =>
      UUID_SEGMENT_RE.test(segment) || NUMERIC_SEGMENT_RE.test(segment)
        ? ":id"
        : segment,
    )
    .join("/");
}


/** Longest wait for finite animations to finish before measuring. */
const ANIMATION_SETTLE_TIMEOUT_MS = 600;
function baselineKey(entry: {
  path: string;
  kind: PhoneViolation["kind"];
  selector: string;
  text: string;
}): string {
  return JSON.stringify([entry.path, entry.kind, entry.selector, entry.text]);
}

function getErrorCode(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function isViolationKind(value: unknown): value is PhoneViolation["kind"] {
  return (
    value === "horizontal-scroll" ||
    value === "text-overflow" ||
    value === "tap-target"
  );
}

function isBaselineEntry(value: unknown): value is PhoneBaselineEntry {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.path === "string" &&
    isViolationKind(record.kind) &&
    typeof record.selector === "string" &&
    typeof record.text === "string" &&
    typeof record.reason === "string"
  );
}

function readBaselineFile(): PhoneBaseline {
  let raw: string;
  try {
    raw = readFileSync(BASELINE_PATH, "utf8");
  } catch (err) {
    if (getErrorCode(err) === "ENOENT") {
      return { version: 1, known: [] };
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Failed to parse phone baseline JSON at ${BASELINE_PATH}: ${String(err)}`,
    );
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error(`Invalid phone baseline at ${BASELINE_PATH}: expected object`);
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1 || !Array.isArray(obj.known)) {
    throw new Error(
      `Invalid phone baseline at ${BASELINE_PATH}: expected { version: 1, known: [...] }`,
    );
  }

  const known: PhoneBaselineEntry[] = [];
  for (const item of obj.known) {
    if (!isBaselineEntry(item)) {
      throw new Error(
        `Invalid entry in phone baseline at ${BASELINE_PATH}: ${JSON.stringify(item)}`,
      );
    }
    known.push(item);
  }
  return { version: 1, known };
}

function writeBaselineFile(baseline: PhoneBaseline): void {
  const payload = `${JSON.stringify(baseline, null, 2)}\n`;
  const tmpPath = join(
    SUPPORT_DIR,
    `.phoneBaseline.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  writeFileSync(tmpPath, payload, "utf8");
  try {
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        renameSync(tmpPath, BASELINE_PATH);
        return;
      } catch (err) {
        const code = getErrorCode(err);
        if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") {
          throw err;
        }
      }
    }
    // Windows fallback when another process briefly holds the target file;
    // the caller holds LOCK_PATH so no concurrent writer exists.
    writeFileSync(BASELINE_PATH, payload, "utf8");
  } finally {
    try {
      unlinkSync(tmpPath);
    } catch {
      // Already renamed away or cleaned up.
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withBaselineLock<T>(fn: () => T): Promise<T> {
  let lockFd: number | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < LOCK_MAX_ATTEMPTS; attempt++) {
    try {
      lockFd = openSync(LOCK_PATH, "wx");
      break;
    } catch (err) {
      lastError = err;
      const code = getErrorCode(err);
      if (code !== "EEXIST" && code !== "EPERM" && code !== "EACCES") {
        throw err;
      }
      if (code === "EEXIST") {
        try {
          const stat = statSync(LOCK_PATH);
          if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
            unlinkSync(LOCK_PATH);
            continue;
          }
        } catch {
          // Lock vanished between openSync and statSync; retry immediately.
          continue;
        }
      }
      await sleep(LOCK_RETRY_MS + Math.floor(Math.random() * 25));
    }
  }

  if (lockFd === null) {
    throw new Error(
      `Timed out waiting for phone baseline lock at ${LOCK_PATH}: ${String(lastError)}`,
    );
  }

  try {
    return fn();
  } finally {
    try {
      closeSync(lockFd);
    } catch {
      // Ignore close errors during cleanup.
    }
    try {
      unlinkSync(LOCK_PATH);
    } catch {
      // Ignore unlink errors during cleanup so fn()'s error is not masked.
    }
  }
}

function warnKnownViolation(path: string, violation: PhoneViolation): void {
  const key = baselineKey({
    path,
    kind: violation.kind,
    selector: violation.selector,
    text: violation.text,
  });
  if (warnedKnownKeys.has(key)) return;
  warnedKnownKeys.add(key);
  const extra = violation.detail ? ` (${violation.detail})` : "";
  console.warn(
    `known: [${violation.kind}] ${path} | ${violation.selector} | text="${violation.text}" | size=${violation.size}${extra}`,
  );
}

/**
 * Only enforce phone layout and touch-target assertions on mobile/touch
 * projects. Existing desktop projects still run `@phone`-tagged specs, and
 * Tailwind's `coarse:min-h-11` / `.touch-target` utilities only expand under
 * `@media (pointer: coarse)`.
 */
function isPhoneProject(): boolean {
  try {
    const { isMobile, hasTouch } = test.info().project.use;
    return Boolean(isMobile || hasTouch);
  } catch {
    return true;
  }
}

/**
 * Assert that the current settled screen is safe on a narrow phone viewport:
 *
 * 1. No horizontal page scroll (`documentElement.scrollWidth <= clientWidth + 1`).
 * 2. No visible text element whose left or right edge leaves the viewport.
 * 3. Every visible enabled `button`, `a[href]`, `input`, or `[role="button"]`
 *    is at least 44×44 CSS px, or has / sits inside `.touch-target` (which
 *    expands its hit area to 44×44 via `::after` under `pointer: coarse`), or
 *    is an inline button/link inside a run of text (WCAG 2.5.8 inline
 *    exception).
 *
 * Violations matching `e2e/support/phoneBaseline.json` on normalized path,
 * kind, selector, and text are logged once via `console.warn` (`known: ...`)
 * and do not fail the assertion. Set `PHONE_BASELINE_WRITE=1` to append
 * unmatched violations to `e2e/support/phoneBaseline.json` without failing.
 */
export async function expectPhoneSafe(page: Page): Promise<void> {
  if (!isPhoneProject()) return;

  // Let finite arrival animations (a popover's zoom-in, a sheet's slide-in) settle,
  // so transforms do not produce transient scaled or off-viewport boxes. Infinite
  // animations (shimmer, pulse) are skipped.
  await page.evaluate(async (timeoutMs: number) => {
    const running = document.getAnimations().filter((anim) => {
      const timing = anim.effect?.getTiming();
      return anim.playState === "running" && timing !== undefined && timing.iterations !== Infinity;
    });
    if (running.length > 0) {
      await Promise.race([
        Promise.allSettled(running.map((anim) => anim.finished)),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
      ]);
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  }, ANIMATION_SETTLE_TIMEOUT_MS);

  const result: PhoneAuditResult = await page.evaluate(
    async ({ minTapPx, tapTolerancePx, edgeTolerancePx }) => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

      const docEl = document.documentElement;
      const viewportWidth = docEl.clientWidth;
      const viewportHeight = docEl.clientHeight;
      const violations: PhoneViolation[] = [];

      if (!document.body) {
        return { url: window.location.href, viewportWidth, viewportHeight, violations };
      }

      const describeSelector = (el: Element): string => {
        const parts: string[] = [];
        let cur: Element | null = el;
        let depth = 0;
        while (cur && cur !== document.body && depth < 4) {
          let seg = cur.tagName.toLowerCase();
          if (cur.id) {
            seg += `#${cur.id}`;
            parts.unshift(seg);
            break;
          }
          const role = cur.getAttribute("role");
          if (role) seg += `[role="${role}"]`;
          const ariaLabel = cur.getAttribute("aria-label");
          if (ariaLabel) {
            seg += `[aria-label="${ariaLabel.slice(0, 30)}"]`;
          } else if (cur.classList.length > 0) {
            const simpleClasses = Array.from(cur.classList)
              .filter((c) => /^[a-zA-Z0-9_-]+$/.test(c))
              .slice(0, 2);
            if (simpleClasses.length > 0) seg += `.${simpleClasses.join(".")}`;
          }
          parts.unshift(seg);
          cur = cur.parentElement;
          depth++;
        }
        return parts.join(" > ") || el.tagName.toLowerCase();
      };

      const describeText = (el: Element): string => {
        const candidates: Array<string | null> = [
          el instanceof HTMLElement ? el.innerText : el.textContent,
          el.getAttribute("aria-label"),
          el.getAttribute("title"),
          el instanceof HTMLInputElement ? el.placeholder || el.name || el.type : null,
        ];
        for (const candidate of candidates) {
          const compact = (candidate ?? "").replace(/\s+/g, " ").trim();
          if (compact) {
            return compact.length > 60 ? `${compact.slice(0, 57)}...` : compact;
          }
        }
        return "(no text)";
      };

      const isHiddenOrClipped = (el: Element): boolean => {
        if (el.closest("[hidden], [inert], [aria-hidden='true'], .sr-only")) {
          return true;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || el.getClientRects().length === 0) {
          return true;
        }
        const style = window.getComputedStyle(el);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.visibility === "collapse" ||
          style.clip === "rect(0px, 0px, 0px, 0px)" ||
          style.clipPath === "inset(50%)"
        ) {
          return true;
        }
        if (
          rect.width <= 1 &&
          rect.height <= 1 &&
          (style.overflow === "hidden" || style.overflow === "clip")
        ) {
          return true;
        }

        let cur: Element | null = el;
        while (cur && cur !== docEl) {
          const cs = window.getComputedStyle(cur);
          if (parseFloat(cs.opacity) === 0) return true;
          const clipsX = cs.overflowX === "hidden" || cs.overflowX === "clip";
          const clipsY = cs.overflowY === "hidden" || cs.overflowY === "clip";
          if (clipsX || clipsY) {
            const cr = cur.getBoundingClientRect();
            if ((clipsX && cr.width <= 0) || (clipsY && cr.height <= 0)) {
              return true;
            }
          }
          cur = cur.parentElement;
        }
        return false;
      };

      // 1. Horizontal scroll check
      if (docEl.scrollWidth > viewportWidth + edgeTolerancePx) {
        violations.push({
          kind: "horizontal-scroll",
          selector: "html",
          text: "(document)",
          size: `${docEl.scrollWidth}x${docEl.scrollHeight}px`,
          detail: `scrollWidth=${docEl.scrollWidth}px > clientWidth=${viewportWidth}px (+${edgeTolerancePx}px)`,
        });
      }

      // 2. Visible text edge clipping check
      const seenTextElements = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let node: Node | null = walker.nextNode();
      while (node) {
        const raw = node.nodeValue ?? "";
        const trimmed = raw.trim();
        const el = node.parentElement;
        if (
          trimmed &&
          el &&
          !seenTextElements.has(el) &&
          !el.closest("script, style, noscript, template, svg, option") &&
          !isHiddenOrClipped(el)
        ) {
          const startOffset = raw.indexOf(trimmed);
          const endOffset = startOffset + trimmed.length;
          range.setStart(node, startOffset);
          range.setEnd(node, endOffset);
          const textRect = range.getBoundingClientRect();

          if (textRect.width > 0 && textRect.height > 0) {
            let left = textRect.left;
            let right = textRect.right;

            // Clamp to ancestors that explicitly clip horizontally (e.g. `truncate`).
            let cur: Element | null = el;
            while (cur && cur !== docEl) {
              const cs = window.getComputedStyle(cur);
              if (cs.overflowX === "hidden" || cs.overflowX === "clip") {
                const cr = cur.getBoundingClientRect();
                left = Math.max(left, cr.left);
                right = Math.min(right, cr.right);
              }
              cur = cur.parentElement;
            }

            if (
              right > left &&
              (left < -edgeTolerancePx || right > viewportWidth + edgeTolerancePx)
            ) {
              seenTextElements.add(el);
              const elRect = el.getBoundingClientRect();
              violations.push({
                kind: "text-overflow",
                selector: describeSelector(el),
                text: describeText(el),
                size: `${Math.round(elRect.width)}x${Math.round(elRect.height)}px`,
                detail: `left=${Math.round(left)}px, right=${Math.round(right)}px, viewport=0..${viewportWidth}px`,
              });
            }
          }
        }
        node = walker.nextNode();
      }

      // 3. Touch target size check
      const inlineControlDisplays = new Set(["inline", "inline-block"]);
      const inlineWrapperDisplays = new Set([
        "inline",
        "inline-block",
        "contents",
      ]);
      const blockContainerDisplays = new Set([
        "block",
        "list-item",
        "table-cell",
        "table-caption",
        "flow-root",
      ]);

      const hasVisibleText = (root: Element): boolean => {
        const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let tNode: Node | null = textWalker.nextNode();
        while (tNode) {
          if ((tNode.nodeValue ?? "").trim().length > 0) {
            const parent = tNode.parentElement;
            if (
              parent &&
              !parent.closest("script, style, noscript, template, svg, option") &&
              !isHiddenOrClipped(parent)
            ) {
              return true;
            }
          }
          tNode = textWalker.nextNode();
        }
        return false;
      };

      const hasInlineRunSibling = (
        container: Element,
        target: Element,
      ): boolean => {
        for (const child of Array.from(container.childNodes)) {
          if (child.nodeType === Node.TEXT_NODE) {
            if ((child.nodeValue ?? "").trim().length > 0) {
              return true;
            }
            continue;
          }
          if (child.nodeType !== Node.ELEMENT_NODE) {
            continue;
          }
          const childEl = child as Element;
          if (childEl === target) {
            continue;
          }
          const childDisplay = window.getComputedStyle(childEl).display;
          if (childDisplay === "none") {
            continue;
          }
          if (childDisplay !== "contents" && isHiddenOrClipped(childEl)) {
            continue;
          }
          if (childEl.contains(target)) {
            if (
              inlineWrapperDisplays.has(childDisplay) &&
              hasInlineRunSibling(childEl, target)
            ) {
              return true;
            }
            continue;
          }
          if (
            inlineWrapperDisplays.has(childDisplay) &&
            hasVisibleText(childEl)
          ) {
            return true;
          }
        }
        return false;
      };

      // WCAG 2.5.8 "inline" exception: a button or link whose size is
      // constrained by the line height of surrounding text in a block container.
      const isInlineInTextRun = (el: Element): boolean => {
        const tag = el.tagName.toLowerCase();
        const isButtonOrLink =
          tag === "button" ||
          tag === "a" ||
          el.getAttribute("role") === "button";
        if (!isButtonOrLink) {
          return false;
        }
        const elDisplay = window.getComputedStyle(el).display;
        if (!inlineControlDisplays.has(elDisplay)) {
          return false;
        }
        if (!hasVisibleText(el)) {
          return false;
        }

        let cur: Element | null = el.parentElement;
        while (cur && cur !== docEl) {
          const display = window.getComputedStyle(cur).display;
          if (inlineWrapperDisplays.has(display)) {
            cur = cur.parentElement;
            continue;
          }
          if (!blockContainerDisplays.has(display)) {
            return false;
          }
          return hasInlineRunSibling(cur, el);
        }
        return false;
      };

      const interactiveSelector =
        'button, a[href], input:not([type="hidden"]), [role="button"]';
      const controls = document.body.querySelectorAll(interactiveSelector);
      for (const el of controls) {
        if (el.matches(":disabled") || el.getAttribute("aria-disabled") === "true") {
          continue;
        }
        if (isHiddenOrClipped(el)) {
          continue;
        }
        if (el.closest(".touch-target") !== null) {
          continue;
        }
        if (isInlineInTextRun(el)) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (
          rect.width < minTapPx - tapTolerancePx ||
          rect.height < minTapPx - tapTolerancePx
        ) {
          violations.push({
            kind: "tap-target",
            selector: describeSelector(el),
            text: describeText(el),
            size: `${Math.round(rect.width)}x${Math.round(rect.height)}px`,
            detail: `min ${minTapPx}x${minTapPx}px`,
          });
        }
      }

      return {
        url: window.location.href,
        viewportWidth,
        viewportHeight,
        violations,
      };
    },
    {
      minTapPx: MIN_TAP_PX,
      tapTolerancePx: TAP_TOLERANCE_PX,
      edgeTolerancePx: EDGE_TOLERANCE_PX,
    },
  );

  const path = normalizePhonePath(result.url);

  if (process.env.PHONE_BASELINE_WRITE === "1") {
    if (result.violations.length === 0) return;

    await withBaselineLock(() => {
      const baseline = readBaselineFile();
      const existingKeys = new Set(baseline.known.map(baselineKey));
      const addedKeys = new Set<string>();

      for (const violation of result.violations) {
        const entry: PhoneBaselineEntry = {
          path,
          kind: violation.kind,
          selector: violation.selector,
          text: violation.text,
          reason: DEFAULT_BASELINE_REASON,
        };
        const key = baselineKey(entry);
        if (existingKeys.has(key)) {
          warnKnownViolation(path, violation);
          continue;
        }
        if (addedKeys.has(key)) {
          continue;
        }
        addedKeys.add(key);
        baseline.known.push(entry);
      }

      if (addedKeys.size > 0) {
        writeBaselineFile(baseline);
      }
    });
    return;
  }

  const baseline = readBaselineFile();
  const knownKeys = new Set(baseline.known.map(baselineKey));
  const unmatched: PhoneViolation[] = [];

  for (const violation of result.violations) {
    const key = baselineKey({
      path,
      kind: violation.kind,
      selector: violation.selector,
      text: violation.text,
    });
    if (knownKeys.has(key)) {
      warnKnownViolation(path, violation);
    } else {
      unmatched.push(violation);
    }
  }

  const summary =
    unmatched.length === 0
      ? ""
      : `expectPhoneSafe failed on ${result.url} (${result.viewportWidth}x${result.viewportHeight}) with ${unmatched.length} issue(s):\n` +
        unmatched
          .map((v) => {
            const extra = v.detail ? ` (${v.detail})` : "";
            return `  - [${v.kind}] ${v.selector} | text="${v.text}" | size=${v.size}${extra}`;
          })
          .join("\n");

  expect(unmatched, summary).toEqual([]);
}
