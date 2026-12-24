import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AssistantAction } from "@/lib/assistantActions";
import type { PageAiContext } from "@/lib/pageAiContext";
import type { SceneRun } from "@/lib/roleplayScenes";

/**
 * Global state for the Ask AI assistant: one conversation at a time. It
 * survives closing the panel and navigating; ChatTab writes each finished turn
 * to the learner's history, so after a reload it is picked up from there.
 * Pages publish what they're showing via usePageAiContext, and
 * anything (the FAB, the Ask AI chips) can open the panel via useAiAssistant.
 */

export interface AssistantSeed {
  arabic: string;
  english?: string;
}

export interface AssistantMsg {
  role: "user" | "assistant";
  content: string;
}

export type AssistantTab = "chat" | "voice";

/** Which history row the open conversation is written to. */
export interface HistoryTarget {
  /** Bumped whenever the panel moves to another conversation. */
  epoch: number;
  id: string | null;
}

interface AiAssistantValue {
  isOpen: boolean;
  activeTab: AssistantTab;
  setActiveTab: (tab: AssistantTab) => void;
  seed: AssistantSeed | null;
  clearSeed: () => void;
  messages: AssistantMsg[];
  setMessages: React.Dispatch<React.SetStateAction<AssistantMsg[]>>;
  /** Action cards, by the index of the reply they sit under. Not kept in history. */
  actions: Readonly<Record<number, readonly AssistantAction[]>>;
  setActions: React.Dispatch<React.SetStateAction<Readonly<Record<number, readonly AssistantAction[]>>>>;
  /** Role-play scenes in this conversation, oldest first. Not kept in history. */
  scenes: readonly SceneRun[];
  setScenes: React.Dispatch<React.SetStateAction<readonly SceneRun[]>>;
  /** Set when the current conversation has been saved (row id). */
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  /**
   * The same id, readable by a write already in flight. A slow save must not
   * hand its row to whatever conversation is in the panel by then: that would
   * overwrite one chat with the next, so it compares epochs first.
   */
  historyRef: React.MutableRefObject<HistoryTarget>;
  pageContext: PageAiContext | null;
  openChat: (seed?: AssistantSeed) => void;
  openVoice: () => void;
  close: () => void;
  newChat: () => void;
  loadConversation: (args: {
    id: string;
    seed: AssistantSeed | null;
    messages: AssistantMsg[];
  }) => void;
}

const AiAssistantContext = createContext<AiAssistantValue | null>(null);

// Internal registration channel for usePageAiContext, separated so pages that
// only publish context don't re-render when the conversation streams.
interface PageRegistryValue {
  register: (id: number, ctx: PageAiContext) => void;
  unregister: (id: number) => void;
}

const PageRegistryContext = createContext<PageRegistryValue | null>(null);

let nextRegistrationId = 1;

export function AiAssistantProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AssistantTab>("chat");
  const [seed, setSeed] = useState<AssistantSeed | null>(null);
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [actions, setActions] = useState<Readonly<Record<number, readonly AssistantAction[]>>>({});
  const [scenes, setScenes] = useState<readonly SceneRun[]>([]);
  const [conversationId, setConversationIdState] = useState<string | null>(null);
  const historyRef = useRef<HistoryTarget>({ epoch: 0, id: null });
  const seedRef = useRef<AssistantSeed | null>(null);
  const [pageContext, setPageContext] = useState<PageAiContext | null>(null);
  const registrationRef = useRef<number | null>(null);

  const register = useCallback((id: number, ctx: PageAiContext) => {
    registrationRef.current = id;
    setPageContext(ctx);
  }, []);

  const unregister = useCallback((id: number) => {
    // Only the most recent registrant may clear — pages unmount after their
    // successor mounts under StrictMode/transitions.
    if (registrationRef.current === id) {
      registrationRef.current = null;
      setPageContext(null);
    }
  }, []);

  const setConversationId = useCallback((id: string | null) => {
    historyRef.current = { ...historyRef.current, id };
    setConversationIdState(id);
  }, []);

  /** Put another conversation in the panel, leaving nothing of the last one. */
  const switchTo = useCallback((next: { id: string | null; seed: AssistantSeed | null; messages: AssistantMsg[] }) => {
    historyRef.current = { epoch: historyRef.current.epoch + 1, id: next.id };
    seedRef.current = next.seed;
    setConversationIdState(next.id);
    setSeed(next.seed);
    setMessages(next.messages);
    setActions({});
    setScenes([]);
  }, []);

  const openChat = useCallback((newSeed?: AssistantSeed) => {
    if (newSeed) {
      const prev = seedRef.current;
      // A different sentence starts a fresh conversation about it; the same
      // sentence resumes what's there. Compared on both halves: two English
      // lines can share a gloss, and a seed may have no gloss at all.
      if (prev?.arabic !== newSeed.arabic || prev?.english !== newSeed.english) {
        switchTo({ id: null, seed: newSeed, messages: [] });
      }
    }
    setActiveTab("chat");
    setIsOpen(true);
  }, [switchTo]);

  const openVoice = useCallback(() => {
    setActiveTab("voice");
    setIsOpen(true);
  }, []);

  const close = useCallback(() => setIsOpen(false), []);

  const newChat = useCallback(() => switchTo({ id: null, seed: null, messages: [] }), [switchTo]);

  const clearSeed = useCallback(() => {
    seedRef.current = null;
    setSeed(null);
  }, []);

  const loadConversation = useCallback(
    (args: { id: string; seed: AssistantSeed | null; messages: AssistantMsg[] }) => {
      switchTo(args);
      setActiveTab("chat");
      setIsOpen(true);
    },
    [switchTo],
  );

  const value = useMemo<AiAssistantValue>(
    () => ({
      isOpen,
      activeTab,
      setActiveTab,
      seed,
      clearSeed,
      messages,
      setMessages,
      actions,
      setActions,
      scenes,
      setScenes,
      conversationId,
      setConversationId,
      historyRef,
      pageContext,
      openChat,
      openVoice,
      close,
      newChat,
      loadConversation,
    }),
    [
      isOpen,
      activeTab,
      seed,
      clearSeed,
      messages,
      actions,
      scenes,
      conversationId,
      setConversationId,
      pageContext,
      openChat,
      openVoice,
      close,
      newChat,
      loadConversation,
    ],
  );

  const registry = useMemo<PageRegistryValue>(
    () => ({ register, unregister }),
    [register, unregister],
  );

  return (
    <PageRegistryContext.Provider value={registry}>
      <AiAssistantContext.Provider value={value}>{children}</AiAssistantContext.Provider>
    </PageRegistryContext.Provider>
  );
}

export function useAiAssistant(): AiAssistantValue {
  const ctx = useContext(AiAssistantContext);
  if (!ctx) {
    throw new Error("useAiAssistant must be used within <AiAssistantProvider>");
  }
  return ctx;
}

/**
 * Publish what this page is showing to the AI assistant. Pass `null` to
 * publish nothing (the route-based fallback applies). Re-registers whenever
 * the context object identity changes — memoize the argument in the page.
 */
export function usePageAiContext(ctx: PageAiContext | null) {
  const registry = useContext(PageRegistryContext);
  const idRef = useRef<number>(0);
  if (idRef.current === 0) idRef.current = nextRegistrationId++;

  useEffect(() => {
    if (!registry || !ctx) return;
    const id = idRef.current;
    registry.register(id, ctx);
    return () => registry.unregister(id);
  }, [registry, ctx]);
}
