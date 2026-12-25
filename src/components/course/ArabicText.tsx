import { Fragment } from "react";

/** A run of English, with the question or exclamation mark that belongs to it. A list with slashes is one run, or it reads backwards. A full stop is left to the Arabic. */
const ENGLISH = /([A-Za-z][A-Za-z0-9'’…]*(?:(?:[ ,]+| \/ )[A-Za-z0-9'’…]+)*[?!]?)/;

/**
 * Arabic that quotes English. Each English run is set apart left to right:
 * without that the browser moves its question mark to the wrong end.
 */
export const ArabicText = ({ children }: { children: string }) => (
  <>
    {children.split(ENGLISH).map((part, i) =>
      i % 2 === 1 ? <bdi key={i} dir="ltr" lang="en">{part}</bdi> : <Fragment key={i}>{part}</Fragment>,
    )}
  </>
);
