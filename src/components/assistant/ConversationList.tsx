import { useState } from "react";
import { Check, Loader2, MessageSquare, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DIALECT_LABELS, dialectModuleOf } from "@/config";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import {
  useDeleteConversation,
  useRenameConversation,
  useSavedConversations,
  type SavedConversation,
} from "@/hooks/useSavedConversations";
import { isEnglishChrome, loadInterfaceLanguage } from "@/lib/interfaceLanguage";
import { cn } from "@/lib/utils";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(isEnglishChrome(loadInterfaceLanguage()) ? "en" : "ar-u-nu-latn", {
    day: "numeric",
    month: "long",
  });

/**
 * The learner's past chats: open one in the panel, rename it or delete it.
 * The panel's history and the /saved-chats page are both this list.
 */
export function ConversationList({ onOpened }: { onOpened?: () => void }) {
  const { data: rows, isLoading, isError, refetch } = useSavedConversations();
  const { loadConversation } = useAiAssistant();

  if (isLoading) {
    return (
      <div role="status" aria-label="جارٍ التحميل" className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }
  if (isError) {
    return (
      <EmptyState
        variant="inline"
        title="تعذّر تحميل محادثاتك"
        body="تحقّق من اتصالك ثم أعد المحاولة."
        action={
          <Button variant="outline" onClick={() => void refetch()}>
            أعد المحاولة
          </Button>
        }
      />
    );
  }
  if (!rows?.length) {
    return (
      <EmptyState
        variant="inline"
        icon={MessageSquare}
        title="لا محادثات بعد"
        body="كل ما تسأل المعلّم عنه يُحفظ هنا، فتكمله متى شئت."
      />
    );
  }
  return (
    <ul>
      {rows.map((row) => (
        <ConversationRow
          key={row.id}
          row={row}
          onOpen={() => {
            loadConversation({ id: row.id, seed: row.seed, messages: Array.isArray(row.messages) ? row.messages : [] });
            onOpened?.();
          }}
        />
      ))}
    </ul>
  );
}

function ConversationRow({ row, onOpen }: { row: SavedConversation; onOpen: () => void }) {
  const { conversationId, setConversationId } = useAiAssistant();
  const remove = useDeleteConversation();
  const rename = useRenameConversation();
  const [mode, setMode] = useState<"view" | "rename" | "delete">("view");
  const [title, setTitle] = useState(row.title);
  const view = () => setMode("view");

  const submitRename = () => {
    view();
    const next = title.trim();
    if (!next || next === row.title) return;
    rename.mutate({ id: row.id, title: next }, { onError: () => toast.error("تعذّرت إعادة التسمية") });
  };

  const confirmDelete = () =>
    remove.mutate(row.id, {
      onSuccess: () => {
        // The open chat has no row any more, so its next turn starts a new one
        // instead of updating one that is gone.
        if (row.id === conversationId) setConversationId(null);
        toast.success("حُذفت المحادثة");
      },
      onError: () => toast.error("تعذّر الحذف"),
    });

  const iconKey = "h-11 w-11 shrink-0 text-muted-foreground";

  if (mode === "rename") {
    return (
      <li className="flex items-center gap-1 border-b border-border py-2">
        <Input
          autoFocus
          dir="auto"
          value={title}
          maxLength={120}
          aria-label="اسم المحادثة"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitRename();
            if (e.key === "Escape") {
              // Only the edit is cancelled; the panel stays open.
              e.stopPropagation();
              view();
            }
          }}
          className="h-11 min-w-0 flex-1"
        />
        <Button variant="ghost" size="icon" className={iconKey} onClick={submitRename} aria-label="أكّد التسمية">
          <Check />
        </Button>
        <Button variant="ghost" size="icon" className={iconKey} onClick={view} aria-label="ألغِ التسمية">
          <X />
        </Button>
      </li>
    );
  }

  if (mode === "delete") {
    return (
      <li className="flex flex-wrap items-center gap-2 border-b border-border py-3">
        <p className="min-w-40 flex-1 text-sm">هل تحذف هذه المحادثة نهائياً؟</p>
        <Button variant="destructive" size="sm" className="coarse:min-h-11" disabled={remove.isPending} onClick={confirmDelete}>
          {remove.isPending && <Loader2 className="animate-spin" />}
          احذف
        </Button>
        <Button variant="ghost" size="sm" className="coarse:min-h-11" onClick={view}>
          إلغاء
        </Button>
      </li>
    );
  }

  return (
    <li className={cn("flex items-center border-b border-border", row.id === conversationId && "bg-muted/60")}>
      <button
        type="button"
        onClick={onOpen}
        className="min-h-[60px] min-w-0 flex-1 rounded-lg px-1 py-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span data-no-translate dir="auto" className="block truncate text-start text-[15px] font-semibold leading-6">
          {row.title}
        </span>
        <span className="flex gap-2 text-xs leading-5 text-muted-foreground">
          <span>{day(row.updated_at ?? row.created_at)}</span>
          <span>{DIALECT_LABELS[dialectModuleOf(row.dialect)]}</span>
          {row.page_context?.title && <span className="truncate">{row.page_context.title}</span>}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className={iconKey}
        aria-label={`أعد تسمية المحادثة: ${row.title}`}
        onClick={() => {
          setTitle(row.title);
          setMode("rename");
        }}
      >
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon" className={iconKey} aria-label={`احذف المحادثة: ${row.title}`} onClick={() => setMode("delete")}>
        <Trash2 />
      </Button>
    </li>
  );
}
