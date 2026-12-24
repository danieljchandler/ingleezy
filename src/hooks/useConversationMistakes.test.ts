import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useConversationMistakes } from "./useConversationMistakes";

/** A finished conversation is read once, quietly, and only when there is something in it. */

const tutor = (content: string) => ({ role: "assistant" as const, content });
const learner = (content: string) => ({ role: "user" as const, content });

const talk = [tutor("What did you do?"), learner("Yesterday I go to beach with my friend")];

let cleanup: Array<() => void> = [];
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup.forEach((fn) => fn());
  cleanup = [];
});

type Props = Partial<Parameters<typeof useConversationMistakes>[0]>;

function render(props: Props = {}, answer: unknown = { errors: [] }) {
  const requests: Array<Record<string, unknown>> = [];
  const harness = renderHookWithProviders(
    (over: Props) =>
      useConversationMistakes({
        messages: talk, dialect: "Gulf", cefr: "A2", source: "conversation", enabled: true, storageKey: "chat:1", ...props, ...over,
      }),
    {
      persona: "free",
      initialProps: {} as Props,
      seed: (backend) => {
        backend.stubFunction("learner-tools", ({ body }: { body: unknown }) => {
          requests.push(body as Record<string, unknown>);
          return answer;
        });
      },
    },
  );
  cleanup.push(harness.cleanup);
  return { ...harness, requests };
}

describe("useConversationMistakes", () => {
  it("sends the finished lines once, with how they were said", async () => {
    const { result, rerender, requests } = render({ source: "voice" });
    act(() => result.current.flush());
    act(() => result.current.flush());
    await waitFor(() =>
      expect(requests).toEqual([{ action: "extract_errors", dialect: "Gulf", cefr: "A2", source: "voice", turns: talk }]),
    );

    const more = [tutor("Nice!"), learner("I am agree with you about this")];
    rerender({ messages: [...talk, ...more], source: "conversation" });
    act(() => result.current.flush());
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]).toMatchObject({ source: "conversation", turns: more });
  });

  it("reads what is left when the learner leaves the page", async () => {
    const { unmount, requests } = render();
    expect(requests).toHaveLength(0);
    unmount();
    await waitFor(() => expect(requests).toHaveLength(1));
  });

  it("does not send a reopened thread again, and knows it from a new one", async () => {
    const first = render();
    first.unmount();
    await waitFor(() => expect(first.requests).toHaveLength(1));

    const again = render();
    act(() => again.result.current.resume(talk));
    act(() => again.result.current.flush());
    const other = [tutor("Coffee?"), learner("I want drink a coffee with milk please")];
    again.rerender({ messages: other });
    act(() => again.result.current.resume(other));
    act(() => again.result.current.flush());
    await waitFor(() => expect(again.requests).toHaveLength(1));
    expect(again.requests[0].turns).toEqual(other);
  });

  it("leaves out a reply still being written, a chat with nothing in it, and visitors", async () => {
    const half = render({ messages: [...talk, { ...tutor("And th"), streaming: true }] });
    act(() => half.result.current.flush());
    await waitFor(() => expect(half.requests).toHaveLength(1));
    expect(half.requests[0].turns).toEqual(talk);

    const short = render({ messages: [learner("Yes, fine")], storageKey: "chat:2" });
    act(() => short.result.current.flush());
    const visitor = render({ enabled: false, storageKey: null });
    act(() => visitor.result.current.flush());
    expect(short.requests).toHaveLength(0);
    expect(visitor.requests).toHaveLength(0);
  });

  it("says nothing to the learner when the reading fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result, requests } = render({}, { status: 429, body: { error: "daily_limit_reached" } });
    act(() => result.current.flush());
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(requests).toHaveLength(1);
    expect(document.body.textContent).not.toContain("حد");
    warn.mockRestore();
  });

  it("starts from zero after the thread is cleared", async () => {
    const { result, requests } = render();
    act(() => result.current.finish());
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(localStorage.getItem("chat:1:read")).toBeNull();
  });
});
