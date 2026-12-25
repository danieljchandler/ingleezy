import type { Dialect } from "@/config";

/**
 * Dialects the app has no explanations in yet. Someone who speaks one is
 * taught in simple Fusha, and the tools that need one of the three use the
 * closest, which they can change. What they picked is kept on the profile, so
 * we know which dialect to write next.
 */
export interface OtherDialect {
  id: string;
  labelAr: string;
  /** The one of the three to use where a tool needs one. */
  closest: Dialect;
}

export const OTHER_DIALECTS: readonly OtherDialect[] = [
  { id: "Levantine", labelAr: "شامي", closest: "Egyptian" },
  { id: "Iraqi", labelAr: "عراقي", closest: "Gulf" },
  { id: "Sudanese", labelAr: "سوداني", closest: "Egyptian" },
  { id: "Maghrebi", labelAr: "مغاربي", closest: "Egyptian" },
  { id: "Other", labelAr: "لهجة أخرى", closest: "Gulf" },
];
