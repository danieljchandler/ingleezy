export type ShareResult = "shared" | "copied" | "dismissed" | "failed";

/** The phone's share sheet where there is one, the clipboard where there is not. */
export async function shareLink(link: { title: string; url: string }): Promise<ShareResult> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(link);
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "dismissed";
      // The sheet could not open; the clipboard still can.
    }
  }
  try {
    await navigator.clipboard.writeText(link.url);
    return "copied";
  } catch {
    return "failed";
  }
}
