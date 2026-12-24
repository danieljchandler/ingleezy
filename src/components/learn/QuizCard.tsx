import { useState, useMemo, useRef, useEffect } from "react";
import { Check, Loader2, Volume2, X } from "lucide-react";
import { quizOptionClass } from "@/components/review/quizOption";
import { QuizVerdict } from "@/components/review/QuizVerdict";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAzureTTS } from "@/hooks/useAzureTTS";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";

interface QuizCardWord {
  id: string;
  word_arabic: string;
  word_english: string;
  image_url: string | null;
  audio_url: string | null;
  transliteration?: string | null;
}

interface QuizCardProps {
  word: QuizCardWord;
  otherWords: QuizCardWord[];
  gradient?: string;
  onAnswer: (isCorrect: boolean) => void;
  /** Topic label to display as a tag */
  topicLabel?: string;
}

const shuffleArray = <T,>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

/**
 * QuizCard - Learning quiz with multiple choice
 *
 * Shows the Arabic prompt with English audio playback and asks the learner to
 * pick the correct English translation from four options.
 */
export const QuizCard = ({ word, otherWords, onAnswer, topicLabel }: QuizCardProps) => {
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);

  // Prevent double-click / race-condition from advancing the quiz twice
  const answeredRef = useRef(false);

  // Audio: speak the target English word in an English Azure voice
  const { ttsUrl, isLoading: isGeneratingAudio } = useAzureTTS({
    text: word.word_english,
    dialect: "English",
    voice: "en-US-JennyNeural",
    skip: Boolean(word.audio_url),
  });
  const { isPlaying, play: playAudio } = useAudioPlayer();

  const effectiveAudioUrl = word.audio_url ?? ttsUrl;

  // Generate options only once per word (word.id and word.word_english always
  // change together so listing word.id alone is intentional)
  const options = useMemo(
    () => {
      const wrongAnswers = shuffleArray(otherWords)
        .filter(w => w.id !== word.id)
        .slice(0, 3)
        .map(w => w.word_english);
      return shuffleArray([word.word_english, ...wrongAnswers]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [word.id],
  );

  // Auto-play when the card first appears (after a short delay)
  useEffect(() => {
    answeredRef.current = false;
    const url = word.audio_url; // only auto-play if we already have the URL on mount
    if (!url) return;
    const timer = setTimeout(() => playAudio(url), 300);
    return () => clearTimeout(timer);
  }, [word.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Also auto-play once on-demand generation finishes
  useEffect(() => {
    if (ttsUrl && !answeredRef.current) {
      playAudio(ttsUrl);
    }
  }, [ttsUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelect = (answer: string) => {
    if (showResult || answeredRef.current) return;
    answeredRef.current = true;

    setSelectedAnswer(answer);
    const correct = answer === word.word_english;
    setIsCorrect(correct);
    setShowResult(true);

    // Correct answers auto-advance quickly (positive reinforcement). Wrong
    // answers wait for the learner to tap Continue so they actually read
    // which option was right instead of it flashing past in 1.5s.
    if (correct) {
      setTimeout(() => {
        onAnswer(correct);
      }, 1500);
    }
  };

  const handleContinue = () => {
    onAnswer(isCorrect);
  };

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="text-center text-[13px] leading-5 text-muted-foreground">
        {topicLabel && <><span data-no-translate>{topicLabel}</span> · </>}
        <span>ما معناها بالإنجليزية؟</span>
      </p>

      {/* Arabic word + audio button. Named, so the word being asked about can
          be found by what it is rather than by how it is styled. */}
      <div role="group" aria-label="الكلمة" className="mt-1 flex flex-col items-center">
        <p dir="rtl" lang="ar" data-no-translate className="text-center font-arabic text-[38px] font-semibold leading-[60px]">
          {word.word_arabic}
        </p>
        {word.transliteration && (
          <p data-no-translate className="text-sm leading-6 text-muted-foreground">{word.transliteration}</p>
        )}
        <button
          type="button"
          onClick={() => effectiveAudioUrl && playAudio(effectiveAudioUrl)}
          aria-label="شغّل النطق"
          aria-disabled={!effectiveAudioUrl}
          aria-busy={isGeneratingAudio}
          className={cn(
            "mt-2 grid h-12 w-12 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isPlaying ? "bg-primary text-primary-foreground" : "bg-card",
            effectiveAudioUrl ? "hover:bg-muted hover:text-foreground" : "cursor-not-allowed opacity-50",
          )}
          disabled={!effectiveAudioUrl && !isGeneratingAudio}
        >
          {isGeneratingAudio ? <Loader2 className="h-5 w-5 animate-spin" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Multiple Choice Options */}
      <div className="mt-6 space-y-2" role="radiogroup" aria-label="اختر الترجمة الإنجليزية الصحيحة">
        {options.map((option, index) => {
          const isSelected = selectedAnswer === option;
          const isCorrectAnswer = option === word.word_english;
          const Mark = showResult && isCorrectAnswer ? Check : showResult && isSelected ? X : null;
          return (
            <button
              key={index}
              type="button"
              onClick={() => handleSelect(option)}
              disabled={showResult}
              role="radio"
              aria-checked={isSelected ?? false}
              aria-label={option}
              data-no-translate
              className={cn(
                "flex min-h-14 w-full items-center gap-3 px-4 py-3",
                quizOptionClass({ answered: showResult, isAnswer: isCorrectAnswer, isPicked: isSelected }),
              )}
            >
              <span dir="ltr" lang="en" className="min-w-0 flex-1 text-start font-english text-[17px] font-semibold leading-7">{option}</span>
              {Mark && <Mark className="h-5 w-5 shrink-0" aria-hidden />}
            </button>
          );
        })}
      </div>

      {/* Wrong answers wait for the learner to acknowledge before advancing */}
      {showResult && (
        <div className="mt-5 space-y-3">
          <QuizVerdict correct={isCorrect}>
            {isCorrect
              ? "إجابة صحيحة! أحسنت"
              : `ليس تماماً — "${word.word_arabic}" تعني "${word.word_english}"، وليس "${selectedAnswer}"`}
          </QuizVerdict>
          {!isCorrect && <Button size="lg" onClick={handleContinue} className="w-full">متابعة</Button>}
        </div>
      )}
    </div>
  );
};
