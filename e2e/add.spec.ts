import { expect, test } from "./support/fixtures";

/** The Add page's two boxes: a link, and a piece of English to have explained. */
test.beforeEach(async ({ signInAs }) => {
  await signInAs("free");
});

test("hands pasted English to Translate", async ({ page, backend }) => {
  backend.stubFunction("translate-text", { detected_dialect: null, sentences: [] });

  await page.goto("/add");
  const explain = page.getByRole("button", { name: "اشرحه جملةً جملة" });
  await expect(explain).toBeDisabled();

  await page.getByLabel("النص الإنجليزي").fill("Long time no see!");
  await explain.click();

  await expect(page).toHaveURL(/\/translate$/);
  await expect.poll(() => backend.callsTo("translate-text").length).toBe(1);
  expect(JSON.stringify(backend.lastCallTo("translate-text")?.body)).toContain("Long time no see!");
});

test("puts shared text in the text box and shared links in the link box", async ({ page }) => {
  await page.goto("/add?text=Break%20a%20leg%20tonight");
  await expect(page.getByLabel("النص الإنجليزي")).toHaveValue("Break a leg tonight");
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.goto(`/add?text=${encodeURIComponent("look https://x.com/a/status/12")}`);
  await expect(page.getByLabel("الرابط")).toHaveValue("https://x.com/a/status/12");
});

test("says so when what was shared holds nothing to use", async ({ page }) => {
  await page.goto("/add?title=Photo");
  await expect(page.getByRole("alert")).toContainText("لا يبدو هذا رابطاً");
});
