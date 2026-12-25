import { useSyncExternalStore } from "react";

/**
 * How big English is set in the readers: one device-wide choice, so a learner
 * who enlarges a story finds the news the same size.
 */
const KEY = "ingleezy:reader-size";
const EVENT = "ingleezy:reader-size-changed";

const SIZES = [
  { id: "normal", className: "text-lg leading-8", name: "عادي" },
  { id: "large", className: "text-xl leading-9", name: "كبير" },
  { id: "larger", className: "text-2xl leading-[2.6rem]", name: "أكبر" },
] as const;

export type ReaderSize = (typeof SIZES)[number]["id"];

export function loadReaderSize(): ReaderSize {
  try {
    const raw = localStorage.getItem(KEY);
    return SIZES.find((s) => s.id === raw)?.id ?? "normal";
  } catch {
    return "normal";
  }
}

export function saveReaderSize(size: ReaderSize) {
  try {
    localStorage.setItem(KEY, size);
  } catch {
    /* private mode: the size holds for nobody, but nothing breaks */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** The next size up, back to normal after the largest. */
export function nextReaderSize(size: ReaderSize): ReaderSize {
  const i = SIZES.findIndex((s) => s.id === size);
  return SIZES[(i + 1) % SIZES.length].id;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The chosen size, its classes for a line of English, and its Arabic name. */
export function useReaderSize() {
  const size = useSyncExternalStore(subscribe, loadReaderSize, () => "normal" as ReaderSize);
  const { className, name } = SIZES.find((s) => s.id === size) ?? SIZES[0];
  return { size, className, name };
}
