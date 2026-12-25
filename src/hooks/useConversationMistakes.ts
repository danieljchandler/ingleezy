import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ConversationSource,
  type ConversationTurn,
  learnerWordCount,
  MIN_LEARNER_WORDS,
} from "../../supabase/functions/_shared/learnerErrorExtractionCore";
import { LEARNER_ERRORS_KEY } from "@/hooks/useLearnerErrors";
import { supabase } from "@/integrations/supabase/client";

interface ThreadTurn extends ConversationTurn {
  streaming?: boolean;
}

interface Options {
  messages: ThreadTurn[];
  dialect: string;
  cefr: string;
  /** How the learner is talking right now; decides the source of what has not been read yet. */
  source: ConversationSource;
  /** Off for a visitor without an account: there is nowhere to keep it. */
  enabled: boolean;
  /** Where to remember how much of the thread has been read. */
  storageKey: string | null;
}

const settledTurns = (thread: readonly ThreadTurn[]) => thread.filter((m) => !m.streaming && m.content.trim());

/**
 * Reads the learner's own lines for mistakes when a conversation, or a call
 * inside one, is over: call `flush` then. It also runs on leaving the page.
 *
 * It works behind the conversation: nothing is shown, not even a daily limit,
 * because the learner did not ask for it. Each line is sent once; the count of
 * lines already read is kept beside the saved thread, so reopening the thread
 * does not send them again.
 */
export function useConversationMistakes(options: Options) {
  const queryClient = useQueryClient();
  const latest = useRef(options);
  latest.current = options;
  const read = useRef(0);

  /** Kept with the thread's opening line, so another thread's count is never taken for this one's. */
  const remember = useCallback((count: number, thread: readonly ThreadTurn[] = []) => {
    read.current = count;
    const { storageKey } = latest.current;
    if (!storageKey) return;
    try {
      if (count === 0) localStorage.removeItem(`${storageKey}:read`);
      else localStorage.setItem(`${storageKey}:read`, JSON.stringify({ count, opening: thread[0]?.content }));
    } catch {
      // Without storage the count lasts as long as the page, which is most of it.
    }
  }, []);

  /** A saved thread is back on screen: pick up its count. */
  const resume = useCallback((thread: readonly ThreadTurn[]) => {
    read.current = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(`${latest.current.storageKey}:read`) ?? "null");
      if (Number.isInteger(saved?.count) && saved.opening === settledTurns(thread)[0]?.content) read.current = saved.count;
    } catch {
      // Unreadable is the same as not read.
    }
  }, []);

  const flush = useCallback(() => {
    const { messages, dialect, cefr, source, enabled } = latest.current;
    const settled = settledTurns(messages);
    const turns = settled.slice(read.current).map(({ role, content }) => ({ role, content }));
    // Too little to judge: leave it for when there is more.
    if (!enabled || learnerWordCount(turns) < MIN_LEARNER_WORDS) return;
    remember(settled.length, settled);
    void supabase.functions
      .invoke("learner-tools", { body: { action: "extract_errors", dialect, cefr, source, turns } })
      .then(({ error }) => {
        if (error) console.warn("Reading the conversation for mistakes failed:", error);
        else void queryClient.invalidateQueries({ queryKey: [LEARNER_ERRORS_KEY] });
      });
  }, [queryClient, remember]);

  /** The thread is gone: read what is left of it, then count from zero. */
  const finish = useCallback(() => {
    flush();
    remember(0);
  }, [flush, remember]);

  useEffect(() => () => flush(), [flush]);

  return { flush, finish, resume };
}
