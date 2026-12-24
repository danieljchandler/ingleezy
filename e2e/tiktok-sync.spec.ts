import { expect, test, type Page } from "./support/fixtures";
import { serveClipAudio } from "./support/clipAudio";
import { installFakeTikTokPlayer, readFakePlayer, reportedStates, stallFakePlayer, tapFakePlayer } from "./support/fakeTikTokPlayer";
import { aDiscoverVideo, videoId } from "../src/test/support/factories";

/**
 * Keeping TikTok's picture on the clock of our own copy of the sound.
 *
 * The page plays the stored audio and drives TikTok's muted frame to follow it.
 * The real frame is cross-origin and blocked here, so these run against a
 * stand-in that speaks the documented embed protocol.
 */

const LINES = [
  { id: "l0", english: "Hello there.", arabic: "هلا.", startMs: 0, endMs: 3000, tokens: [] },
  { id: "l1", english: "How are you?", arabic: "شلونك؟", startMs: 3000, endMs: 9000, tokens: [] },
];

const audioSeconds = (page: Page) => page.evaluate(() => document.querySelector("audio")?.currentTime ?? -1);

/** Frame minus audio, in seconds: negative when the picture is behind. */
async function drift(page: Page): Promise<number> {
  const frame = await readFakePlayer(page);
  if (!frame) throw new Error("fake player frame not mounted");
  return frame.time - (await audioSeconds(page));
}

const play = (page: Page) => page.getByRole("button", { name: "تشغيل", exact: true });

test.beforeEach(async ({ page, db, signInAs, allowExternalHosts }) => {
  allowExternalHosts(["tiktok.com"]);
  await signInAs("free");
  await serveClipAudio(page);
  db.seed("discover_videos", [
    aDiscoverVideo({
      id: videoId(0),
      platform: "tiktok",
      source_url: "https://www.tiktok.com/@someone/video/7300000000000000000",
      embed_url: "https://www.tiktok.com/embed/v2/7300000000000000000",
      transcript_lines: LINES,
    }),
  ]);
  db.seed("video_likes", []);
  db.seed("video_ratings", []);
  db.seed("user_vocabulary", []);
});

test("catches a frame that stalled to buffer and fell behind the audio", async ({ page }) => {
  await installFakeTikTokPlayer(page);
  await page.goto(`/discover/${videoId(0)}`);
  await expect(play(page)).toBeEnabled();
  await expect.poll(async () => (await readFakePlayer(page))?.state).toBe(2);

  await play(page).click();
  await expect.poll(async () => (await readFakePlayer(page))?.state).toBe(1);
  await page.waitForTimeout(800);
  expect(Math.abs(await drift(page))).toBeLessThan(0.4);
  const seeks = async () => (await readFakePlayer(page))!.cmds.filter((c) => c.type === "seekTo");
  const before = (await seeks()).length;

  await stallFakePlayer(page, 1000);
  await expect
    .poll(async () => reportedStates((await readFakePlayer(page))!).slice(-2).join(","), { timeout: 4000 })
    .toBe("3,1");

  // One corrective seek, not one per tick: seeking a frame makes it buffer,
  // which would call for another.
  await expect.poll(async () => (await seeks()).length, { timeout: 5000 }).toBe(before + 1);
  const correction = (await seeks()).at(-1)!;
  expect(Number(correction.value) - correction.frameTime).toBeGreaterThan(0.8);
  await page.waitForTimeout(1500);
  expect((await seeks()).length).toBe(before + 1);
  expect(Math.abs(await drift(page))).toBeLessThan(0.4);
});

test("asks for a tap at once when the player refuses to start by itself", async ({ page }) => {
  await installFakeTikTokPlayer(page, { autoplayRefused: true });
  await page.goto(`/discover/${videoId(0)}`);
  await expect(play(page)).toBeEnabled();
  await expect
    .poll(async () => (await readFakePlayer(page))?.sent.some((m) => m.type === "onPlayerError") ?? false)
    .toBe(true);

  await play(page).click();
  await expect(page.getByText("المس الفيديو لتشغيله")).toBeVisible({ timeout: 1500 });

  await tapFakePlayer(page);
  await expect.poll(async () => (await readFakePlayer(page))?.state).toBe(1);
  await expect(page.getByText("المس الفيديو لتشغيله")).toHaveCount(0);
  expect(Math.abs(await drift(page))).toBeLessThan(0.4);
});

test("opens on the line ?t= names, clear of the picture held above it @phone", async ({ page }) => {
  await installFakeTikTokPlayer(page);
  await page.goto(`/discover/${videoId(0)}?t=4`);

  const save = page.getByRole("button", { name: "احفظ السطر" });
  const line = page.getByRole("listitem").filter({ has: save });
  await expect(line).toContainText("How are you?");
  await expect
    .poll(async () => {
      const picture = await page.locator("iframe").first().boundingBox();
      const box = await line.boundingBox();
      return !!picture && !!box && (box.y >= picture.y + picture.height || box.x >= picture.x + picture.width || box.x + box.width <= picture.x);
    })
    .toBe(true);
});
