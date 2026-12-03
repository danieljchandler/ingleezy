// Reads the alef mark's outlines from src/components/brand/alefMark.ts (written
// by scripts/build-alef-mark.py), so the icon and the share card are built from
// the same paths as the in-app wordmark instead of hand copies.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function readAlefMark(root) {
  const ts = readFileSync(resolve(root, "src/components/brand/alefMark.ts"), "utf8");
  const str = (key) => ts.match(new RegExp(`${key}: "([^"]+)"`))?.[1];
  const num = (key) => Number(ts.match(new RegExp(`${key}: (-?[0-9]+)`))?.[1]);
  const mark = {
    alef: str("alef"),
    hamza: str("hamza"),
    advance: num("advance"),
    ascender: num("ascender"),
    hamzaBottom: num("hamzaBottom"),
    hamzaStroke: num("hamzaStroke"),
    unitsPerEm: num("unitsPerEm"),
  };
  for (const [k, v] of Object.entries(mark)) {
    if (v === undefined || Number.isNaN(v)) throw new Error(`alefMark.ts: could not read ${k}`);
  }
  return mark;
}
