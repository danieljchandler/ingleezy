import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Composer } from "@/components/assistant/Composer";
import { FailureCard } from "@/components/assistant/FailureCard";
import { ThinkingBubble } from "@/components/assistant/ThinkingBubble";
import { EmptyState } from "@/components/layout/EmptyState";
import { TappableEnglishText } from "@/components/shared/TappableEnglishText";
import { TinyMarkdown } from "@/components/shared/TinyMarkdown";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useSaveTappedWord } from "@/hooks/useSaveTappedWord";
import { supabase } from "@/integrations/supabase/client";
import { aiFailure, type AiFailure } from "@/lib/aiFailure";
import { SseChatError, streamChat } from "@/lib/sseChat";
import { cn } from "@/lib/utils";
import { CHIP } from "./chip";

type Msg = { role: "user" | "assistant"; content: string };

// Situations an Arabic speaker hits in an English-speaking country. Written
// in simple MSA like the rest of the chrome (D2): the learner may still ask
// in their own dialect, and the answer explains in it.
const SUGGESTIONS = [
  "دعاني زميلي الأمريكي إلى العشاء في بيته، ماذا يجب أن أحضر معي؟",
  "كيف أعتذر بأدب عن دعوة بالإنجليزية دون أن أجرح أحداً؟",
  "ما قصة البقشيش في أمريكا؟ متى أدفعه وكم؟",
  "أول يوم لي في شركة بريطانية، كيف أسلّم على الزملاء؟",
  "قال لي جاري How are you ومضى! بماذا كان يجب أن أرد؟",
];

const MAX_HUMAN_REVIEWS_PER_MONTH = 5;

/** The longest message culture-guide takes. */
const MAX_MESSAGE = 2000;

interface CultureGuideModeProps {
  /** A question handed over by the Ask page: sent as the first message, once. */
  initialQuery?: string;
}

/**
 * The culture guide, as a mode of the Ask page: a streamed chat about what is
 * polite where. It asks a signed-out learner to sign in, since the chat and
 * the human-review allowance are per learner.
 */
const CultureGuideMode = ({ initialQuery }: CultureGuideModeProps) => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  const saveWord = useSaveTappedWord("culture-guide");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [failure, setFailure] = useState<AiFailure | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Human reviews asked for this month.
  const { data: reviewCount = 0, refetch: refetchCount } = useQuery({
    queryKey: ["human-review-count", user?.id],
    queryFn: async () => {
      if (!user) return 0;
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from("human_review_requests")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", startOfMonth.toISOString());
      if (error) return 0;
      return count ?? 0;
    },
    enabled: !!user,
  });
  const reviewsLeft = MAX_HUMAN_REVIEWS_PER_MONTH - reviewCount;

  // Leaving the page ends the request rather than paying for an answer nobody reads.
  useEffect(() => () => abortRef.current?.abort(), []);

  // Follow the thread when the learner speaks, not on every word of the reply:
  // that would undo scrolling up to read its start.
  useEffect(() => {
    if (messages.length > 0) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, failure]);

  const send = useCallback(
    async (turns: Msg[]) => {
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;
      setFailure(null);
      setStreaming(true);
      setMessages(turns);
      const show = (content: string) => setMessages([...turns, { role: "assistant", content }]);
      try {
        const reply = await streamChat({
          functionName: "culture-guide",
          body: { messages: turns, dialect: activeDialect },
          signal: controller.signal,
          onDelta: (_delta, soFar) => show(soFar),
        });
        if (!reply.trim()) setFailure(aiFailure(0));
      } catch (err) {
        // Stopped by the learner: what arrived so far stays.
        if (!controller.signal.aborted) {
          console.warn("culture-guide failed", err);
          setFailure(err instanceof SseChatError ? aiFailure(err.status, err.body) : aiFailure(0));
        }
      }
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false);
      }
    },
    [activeDialect],
  );

  const ask = (text: string) => {
    const content = text.trim();
    if (!content || streaming) return;
    setInput("");
    // A question left without an answer is replaced: two in a row would be sent
    // to the model as one turn.
    const answered = messages[messages.length - 1]?.role === "user" ? messages.slice(0, -1) : messages;
    void send([...answered, { role: "user", content }]);
  };

  // Asked again in place, dropping the half answer that failed.
  const retry = () => {
    const lastQuestion = messages.map((m) => m.role).lastIndexOf("user");
    if (lastQuestion >= 0) void send(messages.slice(0, lastQuestion + 1));
  };

  // Send the Ask page's question once, as soon as the learner is known.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (!initialQuery?.trim() || askedInitial.current || !isAuthenticated) return;
    askedInitial.current = true;
    ask(initialQuery.trim().slice(0, MAX_MESSAGE));
    // ask reads state through closures that are fresh here; once is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, isAuthenticated]);

  const requestReview = async () => {
    if (!user) return;
    const lastAnswer = [...messages].reverse().find((m) => m.role === "assistant");
    const { error } = await supabase.from("human_review_requests").insert({
      user_id: user.id,
      conversation_context: messages
        .map((m) => `${m.role}: ${m.content}`)
        .join("\n\n")
        .slice(0, 5000),
      ai_response: lastAnswer?.content.slice(0, 3000) ?? "",
    });
    if (error) {
      toast.error("تعذّر إرسال طلب المراجعة");
      return;
    }
    toast.success("طُلبت المراجعة! سيتابعها خبير.");
    void refetchCount();
  };

  if (authLoading) {
    return (
      <div role="status" aria-label="جارٍ التحميل" className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <EmptyState
        variant="inline"
        title="تسجيل الدخول مطلوب"
        body="سجّل الدخول لتحصل على نصائح ثقافية لمواقفك في البلدان الناطقة بالإنجليزية."
        action={
          <Button asChild>
            <Link to="/auth">تسجيل الدخول</Link>
          </Button>
        }
      />
    );
  }

  const started = messages.length > 0;
  const answered = !streaming && messages.some((m) => m.role === "assistant");

  return (
    <div className="space-y-5">
      {started && (
        <div className="space-y-4">
          {messages.map((m, i) =>
            m.role === "user" ? (
              <p
                key={i}
                data-no-translate
                dir="auto"
                className="ms-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-ee-md bg-primary px-4 py-2.5 text-start text-sm leading-6 text-primary-foreground"
              >
                {m.content}
              </p>
            ) : (
              <div key={i} data-no-translate className="text-[15px] leading-8">
                <TinyMarkdown
                  source={m.content}
                  renderEnglishRun={(text) => (
                    <TappableEnglishText text={text} source="culture-guide" onSaveWord={saveWord} className="font-medium" />
                  )}
                />
              </div>
            ),
          )}
          {streaming && messages[messages.length - 1].role === "user" && <ThinkingBubble />}
          {failure && <FailureCard failure={failure} onRetry={retry} />}
          {answered &&
            (reviewsLeft > 0 ? (
              <Button variant="outline" size="sm" className="coarse:min-h-11" onClick={() => void requestReview()}>
                <UserCheck />
                {`اسأل خبيراً بشرياً (متبقٍّ ${reviewsLeft})`}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                {`استنفدت طلبات المراجعة البشرية لهذا الشهر (${MAX_HUMAN_REVIEWS_PER_MONTH})`}
              </p>
            ))}
          <div ref={endRef} className="scroll-mb-64" />
        </div>
      )}

      {/* Under the thread once there is one, and within reach of the thumb: above the dock. */}
      <div className={cn(started && "sticky bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] z-20 lg:bottom-6")}>
        <Composer
          size={started ? "bar" : "page"}
          value={input}
          onValueChange={setInput}
          onSubmit={() => ask(input)}
          placeholder="صف موقفك…"
          label="موقفك"
          busy={streaming}
          onStop={() => abortRef.current?.abort()}
          maxLength={MAX_MESSAGE}
        />
      </div>

      {!started && (
        <section>
          <h2 className="border-t border-foreground/70 pt-2 text-[13px] leading-5 text-muted-foreground">جرّب أن تسأل عن…</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className={cn(CHIP, "rounded-3xl")}>
                {s}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default CultureGuideMode;
