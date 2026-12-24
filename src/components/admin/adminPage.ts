/**
 * The widths an admin page comes in. The header and the <main> take the same
 * one, so the title and the content under it start on the same line.
 */
export const ADMIN_WIDTHS = {
  /** Tables, grids, the dashboard. */
  wide: "mx-auto w-full max-w-6xl px-4 sm:px-6",
  /** Lists and queues. */
  default: "mx-auto w-full max-w-5xl px-4 sm:px-6",
  /** Forms and single-column reading. */
  form: "mx-auto w-full max-w-3xl px-4 sm:px-6",
} as const;

export type AdminWidth = keyof typeof ADMIN_WIDTHS;

/** The <main> under an AdminHeader of the same width. The foot clears the alerts bell. */
export const adminMain = (width: AdminWidth = "default") => `${ADMIN_WIDTHS[width]} pb-24 pt-6`;
