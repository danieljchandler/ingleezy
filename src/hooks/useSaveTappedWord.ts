import { useCallback } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import type { VocabItem } from "@/types/transcript";

/** "Save to My Words" from a tapped word, with the sentence it was met in. */
export function useSaveTappedWord(source: string) {
  const { isAuthenticated } = useAuth();
  const { mutate } = useAddUserVocabulary();

  return useCallback(
    (word: VocabItem) => {
      if (!isAuthenticated) {
        toast.error("سجّل دخولك لتحفظ الكلمات");
        return;
      }
      mutate(
        {
          word_english: word.english,
          word_arabic: word.arabic,
          source,
          sentence_text: word.sentenceText || undefined,
          sentence_english: word.sentenceEnglish || undefined,
        },
        {
          onSuccess: () => toast.success("حُفظت في كلماتي!"),
          onError: () => toast.error("تعذّر الحفظ"),
        },
      );
    },
    [isAuthenticated, mutate, source],
  );
}
