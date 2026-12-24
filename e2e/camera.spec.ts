import { expect, test, type Page } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";

/**
 * Photo to words, staff only for now.
 *
 * The model's answer is stubbed and the photo is a 1x1 PNG made for the test.
 * What runs for real is the browser's half: the canvas re-encode, the boxes
 * over the picture, the tap, the voice and the save.
 */

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const CUP = { english: "cup", arabic: "كوب", box: { x: 0, y: 0, w: 0.5, h: 0.4 } };
const KETTLE = { english: "kettle", arabic: "غلاية", box: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } };

const choosePhoto = (page: Page) =>
  page
    .locator('input[type="file"]:not([capture])')
    .setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG });

test("names what is in the photo, says it, and saves the word without the photo @phone", async ({ page, signInAs, backend, db }) => {
  await signInAs("admin");
  backend.stubFunction("learner-tools", { items: [CUP, KETTLE] });
  await page.goto("/camera");
  await expect(page.getByText(/ولا نحتفظ بها/)).toBeVisible();
  await expectPhoneSafe(page);

  await choosePhoto(page);
  const cup = page.getByRole("button", { name: "cup", exact: true });
  await expect(cup).toBeVisible();

  // What left the browser is the page's own JPEG, and the dialect.
  expect(backend.callsTo("learner-tools")).toHaveLength(1);
  const sent = backend.lastCallTo("learner-tools")!.body as { action: string; image: string; dialect: string };
  expect(sent).toMatchObject({ action: "camera_words", dialect: "Gulf" });
  expect(Buffer.from(sent.image, "base64").subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));

  // The biggest thing opens by itself; a tap changes it.
  await expect(page.getByText("غلاية")).toBeVisible();
  await cup.click();
  await expect(page.getByText("كوب")).toBeVisible();
  await expect(cup).toHaveAttribute("aria-pressed", "true");
  await expectPhoneSafe(page);

  // A position on a picture does not mirror with the page.
  const stage = (await page.getByRole("group", { name: "صورتك وما فيها" }).boundingBox())!;
  const box = (await cup.boundingBox())!;
  expect((box.x - stage.x) / stage.width).toBeCloseTo(0, 1);
  expect(box.width / stage.width).toBeCloseTo(0.5, 1);

  await page.getByRole("button", { name: "استمع" }).click();
  await expect.poll(() => backend.lastCallTo("azure-tts")?.body).toMatchObject({ text: "cup", voice: "en-US-JennyNeural" });

  await page.getByRole("button", { name: "احفظ الكلمة" }).click();
  await expect(page.getByText("حُفظت في كلماتي")).toBeVisible();
  const saved = db.rows("user_vocabulary").find((row) => row.word_english === "cup");
  expect(saved).toMatchObject({ word_arabic: "كوب", source: "camera", dialect: "Gulf" });
  expect(JSON.stringify(saved)).not.toMatch(/blob:|data:image/);
});

test("a small thing in front of a big one can still be tapped", async ({ page, signInAs, backend }) => {
  await signInAs("admin");
  backend.stubFunction("learner-tools", {
    items: [
      { ...CUP, box: { x: 0.49, y: 0.49, w: 0.02, h: 0.02 } },
      { english: "table", arabic: "طاولة", box: { x: 0, y: 0, w: 1, h: 1 } },
    ],
  });
  await page.goto("/camera");
  await choosePhoto(page);
  await expect(page.getByText("طاولة")).toBeVisible();
  const cup = page.getByRole("button", { name: "cup", exact: true });
  const target = (await cup.boundingBox())!;
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(43.5);
  await cup.click();
  await expect(page.getByText("كوب")).toBeVisible();
});

test("an empty photo and a failed one say different things", async ({ page, signInAs, backend, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  await signInAs("admin");
  let answer: unknown = { items: [] };
  backend.stubFunction("learner-tools", () => answer);
  await page.goto("/camera");
  await choosePhoto(page);
  await expect(page.getByText(/لم نجد شيئاً نسمّيه/)).toBeVisible();

  answer = { status: 502, body: { error: "tool_failed", message: "تعذّر التعرّف على ما في الصورة." } };
  await choosePhoto(page);
  await expect(page.getByRole("alert").getByText("تعذّر التعرّف على ما في الصورة.")).toBeVisible();

  // The same photo again, without choosing it again.
  answer = { items: [CUP] };
  await page.getByRole("button", { name: "حاول مرة أخرى" }).click();
  await expect(page.getByText("كوب")).toBeVisible();
});

test("a learner is told it is not ready, and nothing can be sent", async ({ page, signInAs }) => {
  await signInAs("free");
  await page.goto("/camera");
  await expect(page.getByText("هذه الصفحة غير متاحة بعد")).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});
