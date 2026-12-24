import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAiAssistant, type AssistantMsg } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useSaveConversation } from "@/hooks/useSavedConversations";
import { useUserLevel } from "@/hooks/useUserLevel";
import { supabase } from "@/integrations/supabase/client";
import { showCapToastIfLimited } from "@/lib/handleCapResponse";
import { buildPagePayload } from "@/lib/pageAiContext";
import { learnerTurns, sceneKickoff, type DebriefState, type RoleplayScene, type SceneRun } from "@/lib/roleplayScenes";
import { SseChatError, streamChat } from "@/lib/sseChat";
import { readActionsFrame } from "../../../supabase/functions/_shared/assistantActionsCore";
import { checkDebrief, parseTutorReply } from "../../../supabase/functions/_shared/roleplaySceneCore";

/**
 * Why the last question went unanswered. Shown in the thread, where the answer
 * would have been, and kept out of `messages`: those are saved and replayed to
 * the model, and a failure is neither.
 */
export type ChatFailure = { kind: "cap" } | { kind: "error" | "stopped"; text: string; question: string };

const NO_REPLY = "لم يصل الرد. تحقّق من اتصالك ثم أعد المحاولة.";

let nextSceneId = 1;

/** History writes run one at a time, so the second turn sees the row the first one made. */
let historyQueue: Promise<unknown> = Promise.resolve();

/** A 429 from our own daily cap, as opposed to a provider that is briefly busy. */
const isDailyCap = (body: unknown): boolean => {
  const b = body as { error?: string; limit?: number } | null;
  return b?.error === "daily_limit_reached" || typeof b?.limit === "number";
};

function describeFailure(err: unknown, question: string): ChatFailure {
  const status = err instanceof SseChatError ? err.status : 0;
  if (status === 429 && isDailyCap((err as SseChatError).body)) return { kind: "cap" };
  const text =
    status === 429
      ? "المعلّم مشغول الآن. حاول بعد لحظات."
      : status === 402
        ? "المعلّم غير متاح الآن. حاول لاحقاً."
        : status === 401
          ? "انتهت جلستك. سجّل دخولك من جديد لتكمل."
          : NO_REPLY;
  return { kind: "error", text, question };
}

/** One conversation with the tutor: sending, stopping, retrying, scenes, and keeping it in history. */
export function useAssistantChat() {
  const { seed, messages, setMessages, setActions, scenes, setScenes, historyRef, setConversationId, pageContext } =
    useAiAssistant();
  const { activeDialect } = useDialect();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { placementLevel } = useUserLevel();
  const level = (placementLevel || "A2").toUpperCase();
  const { mutateAsync: saveConversation } = useSaveConversation();
  const [loading, setLoading] = useState(false);
  const [failed, setFailure] = useState<ChatFailure | null>(null);
  const requestRef = useRef<{ ctrl: AbortController; stopped: boolean } | null>(null);
  // A question whose panel was closed before the answer came is unanswered too.
  const last = messages[messages.length - 1];
  const failure: ChatFailure | null =
    failed ?? (!loading && last?.role === "user" ? { kind: "error", text: NO_REPLY, question: last.content } : null);
  const epochNow = historyRef.current.epoch;

  // Leaving this conversation (or closing the panel) ends its request: left
  // running it would keep spending, and write its words into the next chat.
  useEffect(
    () => () => {
      requestRef.current?.ctrl.abort();
      requestRef.current = null;
      setLoading(false);
      setFailure(null);
    },
    [epochNow],
  );

  const debriefScene = useCallback(
    async (run: SceneRun, lines: AssistantMsg[]) => {
      // By id: a scene closed with its chat is simply no longer in the list.
      const update = (debrief: DebriefState) =>
        setScenes((prev) => prev.map((s) => (s.id === run.id ? { ...s, debrief } : s)));
      update({ kind: "loading" });
      try {
        const { data, error } = await supabase.functions.invoke("assistant-chat", {
          body: { dialect: activeDialect, messages: lines, roleplay: { scene: run.scene, phase: "debrief", level } },
        });
        if (!showCapToastIfLimited(error, data) && error) throw error;
        // Checked here as well: this is the side that offers to save the words.
        const debrief = checkDebrief((data as { debrief?: unknown } | null)?.debrief, lines);
        update(debrief ? { kind: "ready", debrief } : { kind: "failed" });
      } catch (err) {
        console.warn("Couldn't assess the scene", err);
        update({ kind: "failed" });
      }
    },
    [activeDialect, level, setScenes],
  );

  const closeScene = useCallback(
    (run: SceneRun, transcript: AssistantMsg[]) => {
      const end = transcript.length;
      const lines = transcript.slice(run.start, end);
      const empty = learnerTurns(lines) === 0;
      setScenes((prev) =>
        prev.map((s) => (s.id === run.id ? { ...s, end, debrief: { kind: empty ? "empty" : "loading" } } : s)),
      );
      if (!empty) void debriefScene(run, lines);
    },
    [debriefScene, setScenes],
  );

  const activeScene = scenes.find((run) => run.end === undefined) ?? null;

  const send = useCallback(
    async (text: string, opts: { history?: AssistantMsg[]; scene?: SceneRun | null } = {}) => {
      const question = text.trim();
      if (!question || loading) return;
      const { history = messages, scene = activeScene } = opts;
      const turns: AssistantMsg[] = [...history, { role: "user", content: question }];
      const replyIndex = turns.length;
      const { epoch, id: rowAtSend } = historyRef.current;
      const here = () => historyRef.current.epoch === epoch;
      const request = { ctrl: new AbortController(), stopped: false };
      requestRef.current?.ctrl.abort();
      requestRef.current = request;

      setFailure(null);
      setLoading(true);
      setMessages([...turns, { role: "assistant", content: "" }]);
      setActions((prev) => {
        const { [replyIndex]: _stale, ...rest } = prev;
        return rest;
      });

      let reply = "";
      let finished = false;
      let problem: ChatFailure | null = null;
      try {
        reply = await streamChat({
          functionName: "assistant-chat",
          signal: request.ctrl.signal,
          body: scene
            ? { dialect: activeDialect, messages: turns.slice(scene.start), roleplay: { scene: scene.scene, phase: "turn", level } }
            : {
                dialect: activeDialect,
                messages: turns,
                seed: seed ?? undefined,
                pageContext: buildPagePayload(pathname, pageContext),
              },
          onDelta: (_delta, accumulated) => {
            reply = accumulated;
            if (here()) setMessages([...turns, { role: "assistant", content: accumulated }]);
          },
          onFrame: (frame) => {
            const offered = readActionsFrame(frame);
            if (offered && here()) setActions((prev) => ({ ...prev, [replyIndex]: offered }));
          },
        });
        finished = true;
        if (!reply.trim()) problem = { kind: "error", text: NO_REPLY, question };
      } catch (err) {
        if (request.ctrl.signal.aborted) {
          if (request.stopped && !reply) problem = { kind: "stopped", text: "أوقفتَ الرد.", question };
        } else {
          console.warn("assistant-chat failed", err);
          problem = describeFailure(err, question);
        }
      }

      // An empty placeholder left behind would spin forever, and would be sent
      // back to the model with the next turn, which refuses empty messages.
      if (!reply.trim() && here()) setMessages(turns);
      if (requestRef.current === request) {
        requestRef.current = null;
        setLoading(false);
        setFailure(problem);
      }

      const transcript: AssistantMsg[] = [...turns, { role: "assistant", content: reply }];
      if (finished && scene && here() && parseTutorReply(reply).goalMet) closeScene(scene, transcript);

      // Keep the turn. Written as it ends and not on a timer, so leaving the
      // page loses nothing. A turn cut short because the learner moved to
      // another chat is not worth keeping.
      if (!user || !reply.trim() || !(finished || here())) return;
      historyQueue = historyQueue
        .then(async () => {
          const row = await saveConversation({
            id: here() ? historyRef.current.id : rowAtSend,
            dialect: activeDialect,
            seed,
            pageContext: { route: pathname, title: buildPagePayload(pathname, pageContext).title },
            messages: transcript,
          });
          if (here()) setConversationId(row.id);
        })
        // The chat goes on without its history; not worth interrupting for.
        .catch((err) => console.warn("Couldn't save the conversation", err));
    },
    [
      loading,
      messages,
      activeScene,
      historyRef,
      setMessages,
      setActions,
      activeDialect,
      level,
      seed,
      pathname,
      pageContext,
      closeScene,
      user,
      saveConversation,
      setConversationId,
    ],
  );

  const stop = useCallback(() => {
    if (!requestRef.current) return;
    requestRef.current.stopped = true;
    requestRef.current.ctrl.abort();
  }, []);

  /** Ask the unanswered question again in its place, not as a second copy. */
  const retry = () => {
    if (!failure || failure.kind === "cap") return;
    const asked = last?.role === "user" && last.content === failure.question;
    void send(failure.question, { history: asked ? messages.slice(0, -1) : messages });
  };

  const startScene = useCallback(
    (scene: RoleplayScene) => {
      if (loading) return;
      // One scene at a time: a new one closes the last.
      if (activeScene) closeScene(activeScene, messages);
      const run: SceneRun = { id: nextSceneId++, scene, start: messages.length };
      setScenes((prev) => [...prev, run]);
      void send(sceneKickoff(scene), { scene: run });
    },
    [loading, activeScene, closeScene, messages, setScenes, send],
  );

  const endScene = useCallback(() => {
    if (activeScene && !loading) closeScene(activeScene, messages);
  }, [activeScene, loading, closeScene, messages]);

  const retryDebrief = useCallback(
    (run: SceneRun) => void debriefScene(run, messages.slice(run.start, run.end)),
    [debriefScene, messages],
  );

  return { loading, failure, level, activeScene, send, stop, retry, startScene, endScene, retryDebrief };
}
