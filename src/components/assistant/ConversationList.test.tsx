import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiAssistantProvider, useAiAssistant } from "@/contexts/AiAssistantContext";
import { TEST_USER_ID } from "@/test/support/factories";
import { renderWithProviders } from "@/test/support/react/harness";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { ConversationList } from "./ConversationList";

/** Past chats, in the panel's history and on /saved-chats. */

let cleanup: (() => void) | undefined;
let assistant: ReturnType<typeof useAiAssistant>;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

const chat = (id: string, title: string) => ({
  id,
  user_id: TEST_USER_ID,
  dialect: "Gulf",
  title,
  seed: null,
  page_context: { route: "/reading", title: "تدريب القراءة" },
  messages: [{ role: "user", content: title }],
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-20T10:00:00Z",
});

function Probe() {
  assistant = useAiAssistant();
  return null;
}

function open(rows: Record<string, unknown>[], also?: (backend: SupabaseBackend) => void) {
  const onOpened = vi.fn();
  const harness = renderWithProviders(
    <AiAssistantProvider>
      <Probe />
      <ConversationList onOpened={onOpened} />
    </AiAssistantProvider>,
    {
      persona: "free",
      seed: (backend) => {
        backend.db.seed("saved_chat_conversations", rows);
        also?.(backend);
      },
    },
  );
  cleanup = harness.cleanup;
  return { ...harness, onOpened };
}

describe("ConversationList", () => {
  it("opens a chat where it was left", async () => {
    const { onOpened } = open([chat("chat-1", "ما معنى wander؟")]);

    const title = await screen.findByText("ما معنى wander؟");
    expect(title.closest("button")).toHaveTextContent("20 ديسمبر");
    fireEvent.click(title);

    expect(assistant.conversationId).toBe("chat-1");
    expect(assistant.messages).toEqual([{ role: "user", content: "ما معنى wander؟" }]);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("renames in place", async () => {
    const { backend } = open([chat("chat-1", "قديم")]);
    fireEvent.click(await screen.findByRole("button", { name: "أعد تسمية المحادثة: قديم" }));
    const box = screen.getByRole("textbox", { name: "اسم المحادثة" });
    fireEvent.change(box, { target: { value: "  جديد  " } });
    fireEvent.keyDown(box, { key: "Enter" });

    expect(await screen.findByText("جديد")).toBeInTheDocument();
    expect(backend.db.rows("saved_chat_conversations")[0].title).toBe("جديد");
  });

  it("deletes only once confirmed, and lets go of the row if that chat is open", async () => {
    const { backend } = open([chat("chat-1", "الأولى"), chat("chat-2", "الثانية")]);
    fireEvent.click(await screen.findByText("الأولى"));
    const row = screen.getByText("الأولى").closest("li")!;

    fireEvent.click(within(row).getByRole("button", { name: "احذف المحادثة: الأولى" }));
    expect(backend.db.rows("saved_chat_conversations")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "احذف" }));

    await waitFor(() => expect(screen.queryByText("الأولى")).not.toBeInTheDocument());
    expect(backend.db.rows("saved_chat_conversations").map((r) => r.id)).toEqual(["chat-2"]);
    // Its next turn starts a new row instead of updating one that is gone.
    expect(assistant.conversationId).toBeNull();
    expect(assistant.messages).toHaveLength(1);
  });

  it("says when there are none yet", async () => {
    open([]);
    expect(await screen.findByText("لا محادثات بعد")).toBeInTheDocument();
  });

  it("says when they did not load, and loads them on asking", async () => {
    const { backend } = open([chat("chat-1", "الأولى")], (b) => b.db.failAlways("saved_chat_conversations", 500));
    expect(await screen.findByText("تعذّر تحميل محادثاتك")).toBeInTheDocument();
    backend.db.clearFailure("saved_chat_conversations");
    fireEvent.click(screen.getByRole("button", { name: "أعد المحاولة" }));
    expect(await screen.findByText("الأولى")).toBeInTheDocument();
  });
});
