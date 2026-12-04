import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDialect } from "@/contexts/DialectContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Send,
  Loader2,
  LogIn,
  UserCheck,
  Bot,
  User as UserIcon,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { InfoHint } from "@/components/InfoHint";
import { PAGE_HINTS } from "@/lib/pageHints";

type Msg = { role: "user" | "assistant"; content: string };

// Situations an Arabic speaker hits in an English-speaking country, phrased
// the way each dialect's speaker would actually ask them.
const GULF_SUGGESTIONS = [
  "زميلي الأمريكي عزمني على عشاء في بيته، وش المفروض أجيب معي؟",
  "كيف أعتذر بأدب عن دعوة بالإنجليزية بدون ما أجرح أحد؟",
  "وش السالفة مع البقشيش في أمريكا؟ متى وكم أدفع؟",
  "أول يوم لي في شركة بريطانية — كيف أسلم على الزملاء؟",
  "جاري قال لي How are you ومشى! وش المفروض أرد؟",
];

const EGYPTIAN_SUGGESTIONS = [
  "زميلي الأمريكي عزمني على عشا في بيته، أجيب إيه معايا؟",
  "أعتذر إزاي بذوق عن عزومة بالإنجليزي من غير ما أزعّل حد؟",
  "إيه حكاية البقشيش في أمريكا؟ أدفع إمتى وقد إيه؟",
  "أول يوم ليا في شركة بريطانية — أسلّم على الزمايل إزاي؟",
  "جاري قال لي How are you ومشي! أرد إيه؟",
];

const YEMENI_SUGGESTIONS = [
  "زميلي الأمريكي عزمني على عشاء في بيته، ماذا آخذ معي؟",
  "كيف أعتذر بأدب عن دعوة بالإنجليزية بدون ما أجرح أحد؟",
  "ما قصة البقشيش في أمريكا؟ متى وكم أدفع؟",
  "أول يوم لي في شركة بريطانية — كيف أسلم على الزملاء؟",
  "جاري قال لي How are you ومشى! بماذا أرد؟",
];

const MAX_HUMAN_REVIEWS_PER_MONTH = 5;

interface CultureGuideModeProps {
  /** A question handed over by the Ask page: sent as the first message, once. */
  initialQuery?: string;
}

/**
 * Culture Guide, as a mode of the Ask page: the old page's chat without the
 * page around it. It still asks a signed-out learner to sign in, since the
 * chat and the human-review quota are per learner.
 */
const CultureGuideMode = ({ initialQuery }: CultureGuideModeProps) => {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { activeDialect } = useDialect();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Count human review requests this month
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

  const canRequestHumanReview = reviewCount < MAX_HUMAN_REVIEWS_PER_MONTH;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const streamChat = useCallback(
    async (allMessages: Msg[]) => {
      setIsStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;

      let assistantSoFar = "";

      try {
        const resp = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/culture-guide`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            },
            body: JSON.stringify({ messages: allMessages, dialect: activeDialect }),
            signal: controller.signal,
          }
        );

        if (!resp.ok) {
          const errData = await resp.json().catch(() => ({}));
          throw new Error(errData.error || `Error ${resp.status}`);
        }

        if (!resp.body) throw new Error("No stream body");

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let textBuffer = "";

        const upsert = (chunk: string) => {
          assistantSoFar += chunk;
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last?.role === "assistant") {
              return prev.map((m, i) =>
                i === prev.length - 1 ? { ...m, content: assistantSoFar } : m
              );
            }
            return [...prev, { role: "assistant", content: assistantSoFar }];
          });
        };

        let streamDone = false;
        while (!streamDone) {
          const { done, value } = await reader.read();
          if (done) break;
          textBuffer += decoder.decode(value, { stream: true });

          let newlineIndex: number;
          while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
            let line = textBuffer.slice(0, newlineIndex);
            textBuffer = textBuffer.slice(newlineIndex + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (line.startsWith(":") || line.trim() === "") continue;
            if (!line.startsWith("data: ")) continue;
            const jsonStr = line.slice(6).trim();
            if (jsonStr === "[DONE]") {
              streamDone = true;
              break;
            }
            try {
              const parsed = JSON.parse(jsonStr);
              const content = parsed.choices?.[0]?.delta?.content as string | undefined;
              if (content) upsert(content);
            } catch {
              textBuffer = line + "\n" + textBuffer;
              break;
            }
          }
        }
      } catch (err: unknown) {
        if ((err as Error).name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "حدث خطأ ما";
        toast.error(msg);
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [activeDialect]
  );

  const handleSend = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || isStreaming) return;
    if (content.length > 2000) {
      toast.error("الرسالة طويلة جداً (الحد 2000 حرف)");
      return;
    }

    const userMsg: Msg = { role: "user", content };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    await streamChat(updated);
  };

  // Send the Ask page's question once, as soon as the learner is known.
  const askedInitial = useRef(false);
  useEffect(() => {
    if (!initialQuery?.trim() || askedInitial.current || !isAuthenticated) return;
    askedInitial.current = true;
    void handleSend(initialQuery.trim().slice(0, 2000));
    // handleSend reads state through closures that are fresh here; once is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, isAuthenticated]);

  const handleHumanReview = async () => {
    if (!user || !canRequestHumanReview) return;
    if (messages.length < 2) {
      toast.error("أجرِ محادثة أولاً ثم اطلب المراجعة");
      return;
    }

    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
    const conversationText = messages.map((m) => `${m.role}: ${m.content}`).join("\n\n");

    const { error } = await supabase.from("human_review_requests").insert({
      user_id: user.id,
      conversation_context: conversationText.slice(0, 5000),
      ai_response: lastAssistant?.content?.slice(0, 3000) ?? "",
    });

    if (error) {
      toast.error("تعذّر إرسال طلب المراجعة");
    } else {
      toast.success("طُلبت المراجعة! سيتابعها خبير.");
      refetchCount();
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="text-center max-w-sm mx-auto py-12">
        <LogIn className="h-7 w-7 text-muted-foreground mx-auto mb-6" />
        <h2 className="text-xl font-bold text-foreground mb-3">تسجيل الدخول مطلوب</h2>
        <p className="text-muted-foreground mb-8">
          سجّل الدخول لتحصل على نصائح ثقافية لمواقفك في البلدان الناطقة بالإنجليزية.
        </p>
        <Button onClick={() => navigate("/auth")}>
          <LogIn className="h-4 w-4 me-2" />
          تسجيل الدخول
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-xl font-bold text-foreground inline-flex items-center gap-2">
            ماذا أفعل؟ <InfoHint {...PAGE_HINTS["culture-guide"]} />
          </h2>
          <p className="text-sm text-muted-foreground">
            صف موقفاً في بلد ناطق بالإنجليزية — واحصل على النصيحة الثقافية وماذا تقول بالإنجليزية
          </p>
        </div>
        {canRequestHumanReview && messages.length >= 2 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleHumanReview}
            className="gap-1.5 text-xs"
          >
            <UserCheck className="h-3.5 w-3.5" />
            اسأل خبيراً بشرياً (متبقٍّ {MAX_HUMAN_REVIEWS_PER_MONTH - reviewCount})
          </Button>
        )}
      </div>

      {/* Chat area */}
      <div className="flex-1 space-y-4 mb-4 min-h-[200px] max-h-[60vh] overflow-y-auto">
        {messages.length === 0 && (
          <div className="space-y-2 pt-4">
            <p className="text-xs text-muted-foreground font-medium mb-3">
              جرّب أن تسأل عن…
            </p>
            {(activeDialect === 'Egyptian' ? EGYPTIAN_SUGGESTIONS : activeDialect === 'Yemeni' ? YEMENI_SUGGESTIONS : GULF_SUGGESTIONS).map((s, i) => (
              <button
                key={i}
                onClick={() => handleSend(s)}
                className="w-full text-start p-3 rounded-2xl bg-card shadow-soft text-sm text-foreground hover:bg-muted transition-colors"
                dir="auto"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={cn(
              "flex gap-2.5",
              msg.role === "user" ? "justify-end" : "justify-start"
            )}
          >
            {msg.role === "assistant" && (
              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-1">
                <Bot className="h-4 w-4 text-primary" />
              </div>
            )}
            <div
              className={cn(
                "max-w-[85%] rounded-[22px] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap",
                msg.role === "user"
                  ? "bg-primary text-primary-foreground rounded-br-md"
                  : "bg-card shadow-soft text-foreground rounded-bl-md"
              )}
              dir="auto"
            >
              {msg.content}
            </div>
            {msg.role === "user" && (
              <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center shrink-0 mt-1">
                <UserIcon className="h-4 w-4 text-muted-foreground" />
              </div>
            )}
          </div>
        ))}

        {isStreaming && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="flex gap-2.5">
            <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <div className="bg-card shadow-soft rounded-[22px] rounded-bl-md px-4 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          </div>
        )}

        {!canRequestHumanReview && messages.length >= 2 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 rounded-lg p-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            استنفدت طلبات المراجعة البشرية لهذا الشهر ({MAX_HUMAN_REVIEWS_PER_MONTH})
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="sticky bottom-0 bg-background pt-2 pb-1">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="صف موقفك…"
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            disabled={isStreaming}
            maxLength={2000}
            dir="auto"
          />
          <Button
            size="icon"
            onClick={() => handleSend()}
            disabled={!input.trim() || isStreaming}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CultureGuideMode;
