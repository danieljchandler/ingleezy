/**
 * Puts the English interface on top of what React rendered.
 *
 * Watches the document and rewrites Arabic chrome — text runs and the
 * placeholder / title / aria-label / alt attributes — to English with a
 * `Translator`. It only ever changes a text node's value or an attribute in
 * place; it never adds, moves or removes nodes, so React's own bookkeeping
 * stays valid. When React later writes a new value into a node, the observer
 * sees it, treats it as the new original and translates that.
 *
 * Every original is remembered, which is what lets `stop()` put the Arabic
 * back and lets hybrid mode show the Arabic of whatever the learner taps.
 *
 * Opt-outs: anything inside `[data-no-translate]`, editable fields, and
 * script/style. Learning content mostly opts itself out by not being in the
 * dictionary at all.
 */
import { hasArabic, type Translator } from "./translate";

const ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const OPTED_OUT = "[data-no-translate],script,style,noscript,[contenteditable=''],[contenteditable='true']";
// A textarea's text is the learner's; its placeholder and label are chrome.
const SKIP_SELECTOR = `${OPTED_OUT},textarea`;

interface Applied {
  original: string;
  applied: string;
}

export interface DomTranslation {
  /** Put every original back and stop watching. */
  stop(): void;
  /** The Arabic as originally rendered for an element's text (or attributes, for icon buttons). */
  originalText(el: Element): string;
  /** Whether anything inside `el` was translated. */
  isTranslated(el: Element): boolean;
}

export function startDomTranslation(root: HTMLElement, translator: Translator): DomTranslation {
  const texts = new Map<Text, Applied>();
  const attrs = new Map<Element, Map<string, Applied>>();
  const dirs = new Map<Element, string | null>();
  let writes = 0;

  const skipped = (el: Element | null) => !el || el.closest(SKIP_SELECTOR) !== null;

  // An English run inside a block that was marked dir="rtl" for Arabic would sit
  // right-aligned; flip that one element to LTR (and remember what it was).
  const fixDirection = (el: Element | null) => {
    if (!el || el === root || dirs.has(el)) return;
    const marked = el.closest("[dir]");
    if (!marked || marked === root || marked.getAttribute("dir") !== "rtl") return;
    dirs.set(el, el.getAttribute("dir"));
    el.setAttribute("dir", "ltr");
  };

  // Parents whose text runs were translated as one sentence.
  const grouped = new Set<Element>();

  const ungroup = (parent: Element) => {
    grouped.delete(parent);
    parent.childNodes.forEach((child) => {
      const known = texts.get(child as Text);
      if (!known) return;
      if (child.nodeValue === known.applied) child.nodeValue = known.original;
      texts.delete(child as Text);
    });
  };

  // JSX like `أنجزت {done} من {total}` renders as four text nodes. Translated
  // one by one they read "Done 3 of 5" at best and word salad at worst, so
  // first try the parent's runs as one sentence ("أنجزت {0} من {1}" in the
  // dictionary). The whole English goes in the first node and the rest are
  // emptied: values change in place, nodes are never added or removed.
  const translateGroup = (node: Text): boolean => {
    const parent = node.parentElement;
    if (!parent || parent === root || skipped(parent)) return false;
    const runs = [...parent.childNodes];
    if (runs.length < 2 || runs.some((r) => r.nodeType !== Node.TEXT_NODE)) {
      if (grouped.has(parent)) ungroup(parent);
      return false;
    }
    const originals = runs.map((r) => {
      const known = texts.get(r as Text);
      return known && r.nodeValue === known.applied ? known.original : (r.nodeValue ?? "");
    });
    const joined = originals.join("");
    const en = hasArabic(joined) ? translator.translate(joined) : null;
    if (en === null) {
      if (grouped.has(parent)) ungroup(parent);
      return false;
    }
    runs.forEach((r, i) => {
      const applied = i === 0 ? en : "";
      texts.set(r as Text, { original: originals[i], applied });
      if (r.nodeValue !== applied) r.nodeValue = applied;
    });
    grouped.add(parent);
    writes++;
    fixDirection(parent);
    return true;
  };

  const translateText = (node: Text) => {
    const current = node.nodeValue ?? "";
    const known = texts.get(node);
    if (known && current === known.applied) return;
    if (translateGroup(node)) return;
    if (!hasArabic(current) || skipped(node.parentElement)) {
      if (known) texts.delete(node);
      return;
    }
    const en = translator.translate(current);
    if (en === null) {
      if (known) texts.delete(node);
      return;
    }
    texts.set(node, { original: current, applied: en });
    node.nodeValue = en;
    writes++;
    fixDirection(node.parentElement);
  };

  const translateAttr = (el: Element, name: string) => {
    const current = el.getAttribute(name);
    if (current === null) return;
    const map = attrs.get(el);
    const known = map?.get(name);
    if (known && current === known.applied) return;
    if (!hasArabic(current) || el.closest(OPTED_OUT)) return;
    const en = translator.translate(current);
    if (en === null) return;
    const next = map ?? new Map<string, Applied>();
    next.set(name, { original: current, applied: en });
    attrs.set(el, next);
    el.setAttribute(name, en);
  };

  const translateElementAttrs = (el: Element) => {
    for (const name of ATTRIBUTES) if (el.hasAttribute(name)) translateAttr(el, name);
  };

  const walk = (start: Node) => {
    if (start.nodeType === Node.TEXT_NODE) {
      translateText(start as Text);
      return;
    }
    if (start.nodeType !== Node.ELEMENT_NODE) return;
    const el = start as Element;
    translateElementAttrs(el);
    if (skipped(el)) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          if (!(node as Element).matches(SKIP_SELECTOR)) return NodeFilter.FILTER_ACCEPT;
          translateElementAttrs(node as Element);
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) translateText(node as Text);
      else translateElementAttrs(node as Element);
      node = walker.nextNode();
    }
  };

  // Detached nodes would otherwise pile up in the maps on a long session.
  const prune = () => {
    for (const node of texts.keys()) if (!node.isConnected) texts.delete(node);
    for (const el of attrs.keys()) if (!el.isConnected) attrs.delete(el);
    for (const el of dirs.keys()) if (!el.isConnected) dirs.delete(el);
    for (const el of grouped) if (!el.isConnected) grouped.delete(el);
  };

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") translateText(r.target as Text);
      else if (r.type === "attributes" && r.attributeName) translateAttr(r.target as Element, r.attributeName);
      else r.addedNodes.forEach(walk);
    }
    if (writes > 2000) {
      writes = 0;
      prune();
    }
  });

  walk(root);
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRIBUTES],
  });

  const originalOf = (node: Text) => texts.get(node)?.original ?? node.nodeValue ?? "";

  return {
    stop() {
      observer.disconnect();
      for (const [node, a] of texts) if (node.nodeValue === a.applied) node.nodeValue = a.original;
      for (const [el, map] of attrs) {
        for (const [name, a] of map) if (el.getAttribute(name) === a.applied) el.setAttribute(name, a.original);
      }
      for (const [el, dir] of dirs) {
        if (dir === null) el.removeAttribute("dir");
        else el.setAttribute("dir", dir);
      }
      texts.clear();
      grouped.clear();
      attrs.clear();
      dirs.clear();
    },
    originalText(el: Element) {
      const parts: string[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        parts.push(originalOf(node as Text));
        node = walker.nextNode();
      }
      // Separate runs are often separate lines (<br/>, nested spans): keep a space between them.
      const text = parts.join(" ").replace(/\s+/g, " ").trim();
      if (text) return text;
      // Icon-only buttons: their words live in aria-label / title.
      for (const name of ATTRIBUTES) {
        const a = attrs.get(el)?.get(name);
        if (a) return a.original;
      }
      return "";
    },
    isTranslated(el: Element) {
      if (attrs.has(el)) return true;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        if (texts.has(node as Text)) return true;
        node = walker.nextNode();
      }
      return false;
    },
  };
}
