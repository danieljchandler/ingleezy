import { useState, useEffect, useMemo } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/layout/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { RowsLoading } from '@/components/loading/RowsLoading';
import { KeyWords, type KeyWord } from '@/components/reading/KeyWords';
import { AskAISentence } from '@/components/shared/AskAISentence';
import { ChevronBack } from '@/components/shared/DirectionalIcon';
import { LoadFailed } from '@/components/shared/LoadFailed';
import { ReaderTools } from '@/components/shared/ReaderTools';
import { SpeakButton } from '@/components/shared/SpeakButton';
import { TappableEnglishText } from '@/components/shared/TappableEnglishText';
import { PageCorner } from '@/components/shell/PageCorner';
import { Button } from '@/components/ui/button';
import { usePageAiContext } from '@/contexts/AiAssistantContext';
import { useDialect } from '@/contexts/DialectContext';
import { useAuth } from '@/hooks/useAuth';
import {
  useStoryScenes,
  useStoryProgress,
  useUpsertStoryProgress,
  type StoryScene,
} from '@/hooks/useInteractiveStories';
import { useSaveTappedWord } from '@/hooks/useSaveTappedWord';
import { useAddUserVocabulary } from '@/hooks/useUserVocabulary';
import { supabase } from '@/integrations/supabase/client';
import { recordContinue, clearContinue } from '@/lib/continueProgress';
import { useReaderSize } from '@/lib/readerSize';
import { cn } from '@/lib/utils';

/**
 * Split a paragraph into sentences by sentence terminators (. ! ? ؟ and newlines),
 * keeping the terminator with its sentence. Commas are NOT treated as terminators.
 */
function splitSentences(text: string): string[] {
  if (!text) return [];
  const parts = text
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()];
}

/**
 * Find the sentence in `english` containing `word`, and return the aligned
 * Arabic sentence by index. Falls back to the full text when not found.
 */
function extractSentenceForWord(
  english: string,
  arabic: string,
  word: string,
): { sentence_text: string; sentence_english: string } {
  const enSentences = splitSentences(english);
  const arSentences = splitSentences(arabic);
  const idx = enSentences.findIndex(s => s.toLowerCase().includes(word.toLowerCase()));
  if (idx === -1) {
    return { sentence_text: arabic, sentence_english: english };
  }
  return {
    sentence_text: arSentences[idx] ?? arabic,
    sentence_english: enSentences[idx],
  };
}


const StoryPlayer = () => {
  const { storyId } = useParams<{ storyId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeDialect } = useDialect();
  const { data: scenes, isLoading: scenesLoading, isError: scenesFailed, refetch } = useStoryScenes(storyId);
  const { data: progress } = useStoryProgress(storyId);
  const upsertProgress = useUpsertStoryProgress();
  const addVocab = useAddUserVocabulary();
  const saveTapped = useSaveTappedWord('story');
  const { className: sizeClass } = useReaderSize();

  const [currentSceneOrder, setCurrentSceneOrder] = useState(0);
  const [pathTaken, setPathTaken] = useState<number[]>([0]);
  const [showTranslation, setShowTranslation] = useState(false);
  const [lineByLine, setLineByLine] = useState(false);
  const [storyTitle, setStoryTitle] = useState('');
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());

  // Load story title
  useEffect(() => {
    if (!storyId) return;
    supabase
      .from('interactive_stories')
      .select('title, title_arabic')
      .eq('id', storyId)
      .single()
      .then(({ data }) => {
        if (data) setStoryTitle(data.title);
      });
  }, [storyId]);

  // Restore progress
  useEffect(() => {
    if (progress && !progress.completed && scenes) {
      const restoredPath = Array.isArray(progress.path_taken) ? progress.path_taken as number[] : [0];
      setPathTaken(restoredPath);
      setCurrentSceneOrder(restoredPath[restoredPath.length - 1] ?? 0);
    }
  }, [progress, scenes]);

  const sceneMap = useMemo(() => {
    if (!scenes) return new Map<number, StoryScene>();
    return new Map(scenes.map((s) => [s.scene_order, s]));
  }, [scenes]);

  const currentScene = sceneMap.get(currentSceneOrder);

  usePageAiContext(
    useMemo(
      () =>
        storyTitle && currentScene
          ? {
              kind: "story" as const,
              title: storyTitle,
              summary: "يقرأ قصة تفاعلية متفرّعة.",
              content: `Current scene: ${currentScene.narrative_english}${currentScene.narrative_arabic ? ` — ${currentScene.narrative_arabic}` : ""}`,
            }
          : null,
      [storyTitle, currentScene],
    ),
  );

  // Record "continue where you left off" entry on every scene change
  useEffect(() => {
    if (!storyId || !storyTitle || !scenes || scenes.length === 0) return;
    if (currentScene?.is_ending) {
      clearContinue();
      return;
    }
    recordContinue({
      kind: 'story',
      route: `/stories/${storyId}`,
      title: storyTitle,
      subtitle: `المشهد ${pathTaken.length} من ${scenes.length}`,
      dialect: activeDialect,
    });
  }, [storyId, storyTitle, scenes, currentScene?.is_ending, pathTaken.length, activeDialect]);

  const handleChoice = (nextSceneOrder: number) => {
    setShowTranslation(false);
    const newPath = [...pathTaken, nextSceneOrder];
    setPathTaken(newPath);
    setCurrentSceneOrder(nextSceneOrder);

    const nextScene = sceneMap.get(nextSceneOrder);

    if (user && storyId) {
      upsertProgress.mutate({
        storyId,
        currentSceneId: nextScene?.id || null,
        completed: nextScene?.is_ending || false,
        pathTaken: newPath,
      });
    }
  };

  const handleRestart = () => {
    setCurrentSceneOrder(0);
    setPathTaken([0]);
    setShowTranslation(false);

    if (user && storyId) {
      upsertProgress.mutate({
        storyId,
        currentSceneId: scenes?.[0]?.id || null,
        completed: false,
        pathTaken: [0],
      });
    }
  };

  const saveKeyWord = (v: KeyWord) => {
    const key = `${v.arabic}::${v.english}`;
    if (!user) {
      toast.error('سجّل دخولك لتحفظ الكلمات');
      return;
    }
    if (!currentScene) return;
    addVocab.mutate(
      {
        word_arabic: v.arabic,
        word_english: v.english,
        source: 'story',
        ...extractSentenceForWord(currentScene.narrative_english, currentScene.narrative_arabic, v.english),
      },
      {
        onSuccess: () => {
          setSavedWords((prev) => new Set(prev).add(key));
          toast.success('حُفظت في كلماتي');
        },
        onError: (err) => {
          if (err.message?.includes('موجودة')) {
            setSavedWords((prev) => new Set(prev).add(key));
            toast.info('موجودة لديك من قبل');
          } else {
            toast.error('تعذّر الحفظ');
          }
        },
      },
    );
  };

  const header = (
    <>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section={
          <Link to="/stories" className="inline-flex items-center gap-0.5 text-muted-foreground no-underline hover:text-foreground">
            <ChevronBack className="h-3.5 w-3.5" aria-hidden />
            قصص تفاعلية
          </Link>
        }
        meta={scenes?.length ? `المشهد ${pathTaken.length} · ${scenes.length} مشاهد إجمالاً` : undefined}
        title={
          storyTitle
            ? <span data-no-translate dir="ltr" lang="en" className="font-english">{storyTitle}</span>
            : 'قصص تفاعلية'
        }
        className="mb-3"
      />
    </>
  );

  if (scenesLoading) {
    return <AppShell>{header}<RowsLoading /></AppShell>;
  }

  if (scenesFailed) {
    return (
      <AppShell>
        {header}
        <LoadFailed title="تعذّر تحميل القصة" onRetry={() => void refetch()} />
      </AppShell>
    );
  }

  if (!scenes || scenes.length === 0) {
    return (
      <AppShell>
        {header}
        <EmptyState
          title="لا توجد مشاهد في هذه القصة بعد"
          action={<Button onClick={() => navigate('/stories')}>العودة إلى القصص</Button>}
        />
      </AppShell>
    );
  }

  const toggleClass =
    'min-h-11 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <AppShell>
      {header}

      {currentScene ? (
        <div key={pathTaken.length} className="animate-in fade-in duration-300 motion-reduce:animate-none">
          <ReaderTools>
            <button type="button" onClick={() => setLineByLine((v) => !v)} className={toggleClass}>
              {lineByLine ? 'عرض الفقرة' : 'سطراً سطراً'}
            </button>
            {!lineByLine && (
              <button type="button" onClick={() => setShowTranslation((v) => !v)} className={toggleClass}>
                {showTranslation ? 'أخفِ الترجمة' : 'أظهر الترجمة'}
              </button>
            )}
            <SpeakButton text={currentScene.narrative_english} label="استمع إلى المشهد" />
          </ReaderTools>

          {/* English narrative — the reading task; every word tappable */}
          {lineByLine ? (
            <ol>
              {splitSentences(currentScene.narrative_english).map((en, i) => {
                const ar = splitSentences(currentScene.narrative_arabic)[i];
                return (
                  <li key={i} className="border-b border-border py-3">
                    <p dir="ltr" lang="en" data-no-translate className={cn('font-english', sizeClass)}>
                      <TappableEnglishText text={en} sentenceArabic={ar} source="story" onSaveWord={saveTapped} />
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      {ar ? (
                        <p dir="rtl" lang="ar" data-no-translate className="flex-1 font-arabic text-[15px] leading-7 text-muted-foreground">{ar}</p>
                      ) : <span />}
                      <AskAISentence arabic={ar ?? ''} english={en} variant="chip" />
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div data-no-translate className="py-4">
              <p dir="ltr" lang="en" className={cn('font-english', sizeClass)}>
                <TappableEnglishText
                  text={currentScene.narrative_english}
                  sentenceArabic={currentScene.narrative_arabic}
                  source="story"
                  onSaveWord={saveTapped}
                />
              </p>
              {showTranslation && (
                <div dir="rtl" lang="ar" className="mt-3 space-y-1 border-t border-border pt-3 font-arabic">
                  <p className="text-base leading-8 text-foreground">{currentScene.narrative_arabic}</p>
                  {currentScene.narrative_literal && (
                    <p className="text-sm leading-6 text-muted-foreground">{currentScene.narrative_literal}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <KeyWords
            title="كلمات المشهد، المس كلمة لتحفظها"
            className="mt-2"
            words={currentScene.vocabulary.map((v) => ({ english: v.word_english, arabic: v.word_arabic }))}
            showArabic={showTranslation}
            isSaved={(word) => savedWords.has(`${word.arabic}::${word.english}`)}
            onSave={saveKeyWord}
          />

          {currentScene.is_ending ? (
            <section className="mt-8">
              <div className="rounded-[28px] bg-accent p-5 text-accent-foreground">
                <h2 className="font-sans text-xl font-semibold leading-8">أنهيت القصة!</h2>
                <div data-no-translate>
                  {currentScene.ending_message && (
                    <p dir="ltr" lang="en" className="mt-2 font-english text-lg font-semibold leading-7">{currentScene.ending_message}</p>
                  )}
                  {currentScene.ending_message_arabic && (
                    <p dir="rtl" lang="ar" className="mt-1 font-arabic text-[15px] leading-7">{currentScene.ending_message_arabic}</p>
                  )}
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row [&>*]:flex-1">
                <Button variant="outline" onClick={handleRestart}>العب مرة أخرى</Button>
                <Button onClick={() => navigate('/stories')}>قصص أكثر</Button>
              </div>
            </section>
          ) : (
            <section className="mt-8">
              <h2 className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">ماذا تفعل؟</h2>
              <div className="mt-3 space-y-2">
                {currentScene.choices.map((choice, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-no-translate
                    onClick={() => handleChoice(choice.next_scene_order)}
                    className="block w-full rounded-3xl bg-card p-4 text-start transition-[background-color,transform] hover:bg-muted active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span dir="ltr" lang="en" className="block font-english text-lg font-semibold leading-7">{choice.text_english}</span>
                    <span dir="rtl" lang="ar" className="mt-0.5 block font-arabic text-sm leading-6 text-muted-foreground">{choice.text_arabic}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <EmptyState
          title="لم نجد المشهد"
          body="ربما يوجد رابط معطّل في القصة."
          action={<Button onClick={handleRestart}>ابدأ القصة من جديد</Button>}
        />
      )}
    </AppShell>
  );
};

export default StoryPlayer;
