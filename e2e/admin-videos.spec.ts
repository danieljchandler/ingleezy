import { expect, test } from "./support/fixtures";
import { aDiscoverVideo, videoId } from "../src/test/support/factories";

/** `/admin/videos`: finding the clip that needs a person, and being told why one failed. */
test.describe("the video list", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("admin");
    db.seed("discover_videos", [
      aDiscoverVideo({ id: videoId(0), title: "Cafe chat", published: false, transcription_status: "completed" }),
      aDiscoverVideo({
        id: videoId(1),
        title: "Street food",
        published: false,
        transcription_status: "failed",
        transcription_error: "The audio could not be downloaded",
      }),
      aDiscoverVideo({ id: videoId(2), title: "Night market", published: true, transcription_status: "completed" }),
    ]);
  });

  test("filters by what each clip needs, and by search", async ({ page }) => {
    await page.goto("/admin/videos");
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(3);

    await page.getByRole("button", { name: "To review 1" }).click();
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Cafe chat"]);

    await page.getByRole("button", { name: "With errors 1" }).click();
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Street food"]);
    await expect(page.getByText("The audio could not be downloaded")).toBeVisible();

    await page.getByRole("button", { name: "All 3" }).click();
    await page.getByLabel("Search videos").fill("market");
    await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Night market"]);

    await page.getByLabel("Search videos").fill("nowhere");
    await expect(page.getByText(/Nothing matches/)).toBeVisible();
  });

  test("says so when a publish is refused", async ({ page, db }) => {
    await page.goto("/admin/videos");
    db.failWrites("discover_videos", 403);
    await page.getByRole("button", { name: "Publish Cafe chat" }).click();

    await expect(page.getByText("Could not publish", { exact: true })).toBeVisible();
    expect(db.rows("discover_videos").find((v) => v.title === "Cafe chat")?.published).toBe(false);
  });

  test("a failed load is not an empty list", async ({ page, db }) => {
    db.failAlways("discover_videos", 500);
    await page.goto("/admin/videos");

    await expect(page.getByText("Failed to load the videos")).toBeVisible();
    await expect(page.getByText(/no videos yet/i)).toHaveCount(0);
  });
});
