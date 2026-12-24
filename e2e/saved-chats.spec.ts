import { TEST_USER_ID } from "../src/test/support/factories";
import { expect, test } from "./support/fixtures";

/** Past chats as a page: the same list the panel's history shows, with room to tidy it. */

const chat = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id: `dddddddd-0000-4000-8000-00000000000${id}`,
  user_id: TEST_USER_ID,
  dialect: "Gulf",
  title,
  seed: null,
  page_context: { route: "/reading", title: "تدريب القراءة" },
  messages: [
    { role: "user", content: title },
    { role: "assistant", content: "To walk with no plan." },
  ],
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-20T10:00:00Z",
  ...over,
});

test.beforeEach(async ({ signInAs }) => {
  await signInAs("free");
});

test("@phone opens a chat back up in the panel, ready to go on", async ({ page, db }) => {
  db.seed("saved_chat_conversations", [
    chat("1", "ما معنى wander؟"),
    chat("2", "لغيري", { user_id: "00000000-0000-4000-8000-000000000009" }),
  ]);
  await page.goto("/saved-chats");

  await expect(page.getByRole("heading", { level: 1, name: "المحادثات السابقة" })).toBeVisible();
  await expect(page.getByText("لغيري")).toHaveCount(0);
  await page.getByText("ما معنى wander؟").click();

  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("To walk with no plan.");
  await expect(panel.getByRole("textbox", { name: "سؤالك للمعلّم" })).toBeVisible();
});

test("renames a chat, and deletes one only once confirmed", async ({ page, db }) => {
  db.seed("saved_chat_conversations", [chat("1", "الأولى"), chat("2", "الثانية")]);
  await page.goto("/saved-chats");

  await page.getByRole("button", { name: "أعد تسمية المحادثة: الأولى" }).click();
  await page.getByRole("textbox", { name: "اسم المحادثة" }).fill("كلمة wander");
  await page.getByRole("button", { name: "أكّد التسمية" }).click();
  await expect(page.getByText("كلمة wander")).toBeVisible();

  await page.getByRole("button", { name: "احذف المحادثة: الثانية" }).click();
  expect(db.rows("saved_chat_conversations")).toHaveLength(2);
  await page.getByRole("button", { name: "احذف", exact: true }).click();
  await expect(page.getByText("الثانية")).toHaveCount(0);
  await expect.poll(() => db.rows("saved_chat_conversations").map((r) => r.title)).toEqual(["كلمة wander"]);
});

test("tells an empty history from one that did not load", async ({ page, db, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  db.seed("saved_chat_conversations", []);
  await page.goto("/saved-chats");
  await expect(page.getByText("لا محادثات بعد")).toBeVisible();

  db.failAlways("saved_chat_conversations", 500);
  await page.reload();
  await expect(page.getByText("تعذّر تحميل محادثاتك")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("لا محادثات بعد")).toHaveCount(0);
});
