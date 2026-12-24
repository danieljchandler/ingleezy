import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Upload, Loader2, X, Sparkles, Languages, BookOpen, Image as ImageIcon, Video, Plus, Check, Laugh, GraduationCap } from "lucide-react";
import { toast } from "sonner";
import { PageCorner } from "@/components/shell/PageCorner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { LineByLineTranscript } from "@/components/transcript/LineByLineTranscript";
import { useAuth } from "@/hooks/useAuth";
import { useAddUserVocabulary } from "@/hooks/useUserVocabulary";
import type { MemeAnalysisResult } from "@/types/meme";
import type { VocabItem } from "@/types/transcript";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { extractFramesWithTimestamps } from "@/lib/videoFrameExtractor";
import { decodeAudioFile, clipToWav } from "@/lib/audioClipper";
import { PAGE_HINTS } from "@/lib/pageHints";

/**
 * Convert an image file to base64 data URI
 */
async function imageToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const MemeAnalyzer = () => {
  const { user, isAuthenticated } = useAuth();

  const addUserVocabulary = useAddUserVocabulary();
  const [savedWords, setSavedWords] = useState<Set<string>>(new Set());
  const [vocabSectionWords, setVocabSectionWords] = useState<Set<string>>(new Set());

  const [file, setFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [isVideo, setIsVideo] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<MemeAnalysisResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const isVid = selectedFile.type.startsWith("video/");
    const isImg = selectedFile.type.startsWith("image/");

    if (!isVid && !isImg) {
      toast.error("نوع ملف غير مدعوم", { description: "ارفع صورة أو فيديو" });
      return;
    }

    setFile(selectedFile);
    setIsVideo(isVid);
    setResult(null);
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files?.[0];
    if (!droppedFile) return;

    const isVid = droppedFile.type.startsWith("video/");
    const isImg = droppedFile.type.startsWith("image/");

    if (!isVid && !isImg) {
      toast.error("نوع ملف غير مدعوم", { description: "ارفع صورة أو فيديو" });
      return;
    }

    setFile(droppedFile);
    setIsVideo(isVid);
    setResult(null);
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl(URL.createObjectURL(droppedFile));
  };

  const clearFile = () => {
    setFile(null);
    setResult(null);
    setIsVideo(false);
    setSavedWords(new Set());
    setVocabSectionWords(new Set());
    if (mediaPreviewUrl) {
      URL.revokeObjectURL(mediaPreviewUrl);
      setMediaPreviewUrl(null);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Keyed lowercase on the English, matching TappableEnglishText — the other
  // way words reach these handlers. Keying on the Arabic gloss would leave a
  // word saved from the transcript still showing unsaved in the list.
  const wordKey = (word: VocabItem) => word.english.trim().toLowerCase();

  const handleAddToVocabSection = useCallback((word: VocabItem) => {
    setVocabSectionWords((prev) => new Set(prev).add(word.english.trim().toLowerCase()));
  }, []);

  const handleSaveToMyWords = useCallback(async (word: VocabItem) => {
    if (!isAuthenticated || !user) {
      toast.error("سجّل دخولك لتحفظ الكلمات");
      return;
    }

    // Resolve sentence context: use what the caller supplied, or find the line
    // the word came from. Named for what they hold rather than for the columns
    // they land in — the meme's own line is English and the Arabic under it is
    // the scaffold, and getting those two the wrong way round puts an Arabic
    // sentence on the front of a flashcard whose answer is English.
    let sentenceArabic = word.sentenceText;
    let sentenceEnglish = word.sentenceEnglish;
    let resolvedStartMs = word.startMs;
    let resolvedEndMs = word.endMs;

    if (!sentenceEnglish) {
      const allLines = [...(result?.audioText?.lines ?? []), ...(result?.onScreenText?.lines ?? [])];
      // Matched on the English, not through findLineContainingWord: that
      // helper strips Arabic diacritics before comparing, which does nothing
      // for an English needle, and its return field names are crosswired for
      // this direction.
      const needle = wordKey(word);
      const matched = allLines.find((l) => (l.english ?? "").toLowerCase().includes(needle));
      if (matched) {
        sentenceEnglish = matched.english;
        sentenceArabic = matched.arabic;
        resolvedStartMs = matched.startMs;
        resolvedEndMs = matched.endMs;
      }
    }

    // Clip sentence audio if video file and timing are available
    let sentenceAudioUrl: string | undefined;
    if (isVideo && file && resolvedStartMs !== undefined && resolvedEndMs !== undefined) {
      try {
        const audioBuffer = await decodeAudioFile(file);
        const wavBlob = clipToWav(audioBuffer, resolvedStartMs, resolvedEndMs);
        const clipPath = `sentence-clips/${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`;
        const { error: uploadError } = await supabase.storage
          .from("flashcard-audio")
          .upload(clipPath, wavBlob, { contentType: "audio/wav" });
        if (!uploadError) {
          sentenceAudioUrl = supabase.storage.from("flashcard-audio").getPublicUrl(clipPath).data.publicUrl;
        }
      } catch (clipErr) {
        console.warn("Sentence audio clipping failed:", clipErr);
      }
    }

    try {
      await addUserVocabulary.mutateAsync({
        // word_english is the English being learned; word_arabic its gloss.
        word_english: word.english,
        word_arabic: word.arabic,
        source: "meme-analyzer",
        // sentence_text holds the scaffold, sentence_english the line itself.
        sentence_text: sentenceArabic,
        sentence_english: sentenceEnglish,
        sentence_audio_url: sentenceAudioUrl,
      });
      setSavedWords((prev) => new Set(prev).add(wordKey(word)));
      toast.success("حُفظت في كلماتي!", { description: word.english });
    } catch {
      toast.error("تعذّر حفظ الكلمة");
    }
  }, [isAuthenticated, user, addUserVocabulary, isVideo, file, result]);

  const analyzeMeme = async () => {
    if (!file) return;
    setIsProcessing(true);
    setProgress(0);

    const progressInterval = setInterval(() => {
      setProgress((prev) => (prev >= 90 ? 90 : prev + Math.random() * 12));
    }, 500);

    try {
      let imageBase64: string | string[];
      let audioTranscript: string | undefined;

      if (isVideo) {
        // Extract frames for vision (up to 4 evenly-spaced frames)
        setProgress(10);
        toast.info("نستخرج لقطات من الفيديو…");
        const videoFrames = await extractFramesWithTimestamps(file, 4, 4, 1024);
        imageBase64 = videoFrames.map((f) => f.dataUri);

        // Transcribe audio via Deepgram
        setProgress(30);
        toast.info("نفرّغ الصوت…");
        try {
          const formData = new FormData();
          formData.append("audio", file);
          // The meme is spoken in English. Left on the function's Arabic
          // default the speech came back as garbled Arabic, and every gloss
          // and grammar note downstream was built on it.
          formData.append("language", "en");

          const { data: transcriptionData, error: transcriptionError } = await supabase.functions.invoke(
            "deepgram-transcribe",
            { body: formData }
          );

          if (!transcriptionError && transcriptionData?.text) {
            audioTranscript = transcriptionData.text;
          }
        } catch (err) {
          console.warn("Audio transcription failed, proceeding with vision only:", err);
        }
      } else {
        // Single image
        imageBase64 = await imageToBase64(file);
      }

      // Send to analyze-meme edge function
      setProgress(60);
      toast.info("نحلّل الميم…");

      const { data, error } = await supabase.functions.invoke("analyze-meme", {
        body: {
          imageBase64,
          audioTranscript,
          isVideo,
        },
      });

      if (error) throw new Error(error.message);
      if (!data?.success || !data?.result) throw new Error(data?.error || "فشل التحليل");

      const analysisResult = data.result as MemeAnalysisResult;
      
      // Validate we got meaningful content
      const hasExplanation = analysisResult.memeExplanation?.casual || analysisResult.memeExplanation?.cultural;
      const hasLines = (analysisResult.onScreenText?.lines?.length ?? 0) > 0;
      if (!hasExplanation && !hasLines) {
        throw new Error("تعذّر استخراج أي نص إنجليزي من الميم. جرّب صورة أوضح.");
      }

      setResult(analysisResult);
      setProgress(100);
      toast.success("اكتمل تحليل الميم! 🎉");
    } catch (err) {
      console.error("Meme analysis error:", err);
      toast.error("فشل التحليل", {
        description: err instanceof Error ? err.message : "حدث خطأ غير متوقع",
      });
    } finally {
      clearInterval(progressInterval);
      setIsProcessing(false);
    }
  };

  const onScreenLines = result?.onScreenText?.lines ?? [];
  const audioLines = result?.audioText?.lines ?? [];
  const vocabulary = [
    ...(result?.onScreenText?.vocabulary ?? []),
    ...(result?.audioText?.vocabulary ?? []),
  ];
  const grammarPoints = [
    ...(result?.onScreenText?.grammarPoints ?? []),
    ...(result?.audioText?.grammarPoints ?? []),
  ];

  return (
    <AppShell wide>
      <PageCorner />

      <PageHeader
        section="مقاطع"
        title="محلّل الميمز"
        word="Memes"
        hint={PAGE_HINTS["meme"]}
        subtitle="ارفع ميماً إنجليزياً وسنفكّكه لك كلمة كلمة"
      />

      {/* Upload area */}
      {!file && (
        <div
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          className="mx-auto max-w-2xl cursor-pointer rounded-[28px] border-2 border-dashed border-border p-10 text-center transition-colors hover:border-foreground/40"
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileSelect}
            className="hidden"
          />
          <Upload className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-foreground font-medium">أفلت الميم هنا أو اضغط للرفع</p>
          <p className="text-sm text-muted-foreground mt-1">نقبل الصور والفيديوهات</p>
          <div className="flex items-center justify-center gap-2 mt-3">
            <Badge variant="outline" className="gap-1">
              <ImageIcon className="h-3 w-3" /> صور
            </Badge>
            <Badge variant="outline" className="gap-1">
              <Video className="h-3 w-3" /> فيديو
            </Badge>
          </div>
        </div>
      )}

      {/* File selected - show preview and analyze button */}
      {file && !result && (
        <div className="mx-auto max-w-2xl space-y-4">
          {/* Media preview */}
          <div className="relative rounded-3xl overflow-hidden bg-card">
            {isVideo ? (
              <video
                src={mediaPreviewUrl!}
                controls
                className="w-full max-h-80 object-contain bg-black"
              />
            ) : (
              <img
                src={mediaPreviewUrl!}
                alt="معاينة الميم"
                className="w-full max-h-80 object-contain bg-black"
              />
            )}
            <button
              type="button"
              onClick={clearFile}
              aria-label="أزل الميم"
              className="absolute end-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Analyze button */}
          <Button
            onClick={analyzeMeme}
            disabled={isProcessing}
            className="w-full gap-2"
            size="lg"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                نحلّل…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                حلّل الميم
              </>
            )}
          </Button>

          {isProcessing && (
            <Progress value={progress} className="h-2" />
          )}
        </div>
      )}

      {/* Results */}
      {result && (
        // On a wide screen the meme stays in view beside what is said about it.
        <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
          {/* Media display */}
          <div className="relative lg:sticky lg:top-6 rounded-3xl overflow-hidden bg-card">
            {isVideo ? (
              <video
                src={mediaPreviewUrl!}
                controls
                className="w-full max-h-80 object-contain bg-black"
              />
            ) : (
              <img
                src={mediaPreviewUrl!}
                alt="الميم بعد التحليل"
                className="w-full max-h-80 object-contain bg-black"
              />
            )}
            <button
              type="button"
              onClick={clearFile}
              aria-label="أزل الميم"
              className="absolute end-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="min-w-0 space-y-6">
          {/* What's Funny explanation */}
          {(result.memeExplanation?.casual || result.memeExplanation?.cultural) && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Laugh className="h-5 w-5 text-primary" />
                  ما الطريف فيه
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {result.memeExplanation.casual && (
                  <p className="text-foreground leading-relaxed">
                    {result.memeExplanation.casual}
                  </p>
                )}
                {result.memeExplanation.cultural && (
                  <div className="pt-2 border-t border-border/50">
                    <div className="flex items-center gap-1.5 mb-1">
                      <GraduationCap className="h-4 w-4 text-muted-foreground" />
                      <span className="text-xs font-medium text-muted-foreground">السياق الثقافي واللغوي</span>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {result.memeExplanation.cultural}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* On-screen text transcript */}
          {onScreenLines.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Languages className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold text-foreground">النص المكتوب</h2>
              </div>
              <ErrorBoundary name="OnScreenTranscript">
                <LineByLineTranscript
                  lines={onScreenLines}
                  onAddToVocabSection={handleAddToVocabSection}
                  onSaveToMyWords={isAuthenticated ? handleSaveToMyWords : undefined}
                  savedWords={savedWords}
                  vocabSectionWords={vocabSectionWords}
                />
              </ErrorBoundary>
            </div>
          )}

          {/* Audio transcript (video only) */}
          {audioLines.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Languages className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-semibold text-foreground">تفريغ الصوت</h2>
              </div>
              <ErrorBoundary name="AudioTranscript">
                <LineByLineTranscript
                  lines={audioLines}
                  onAddToVocabSection={handleAddToVocabSection}
                  onSaveToMyWords={isAuthenticated ? handleSaveToMyWords : undefined}
                  savedWords={savedWords}
                  vocabSectionWords={vocabSectionWords}
                />
              </ErrorBoundary>
            </div>
          )}

          {/* Vocabulary */}
          {vocabulary.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-primary" />
                  المفردات
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {vocabulary.map((word, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-3 rounded-2xl bg-muted"
                    >
                      <div className="flex items-center gap-3">
                        {/* English leads — it is the word being learned. */}
                        <span className="font-english text-lg font-semibold text-foreground">
                          {word.english}
                        </span>
                        <span dir="rtl" className="font-arabic text-sm text-muted-foreground">
                          {word.arabic}
                        </span>
                      </div>
                      {isAuthenticated && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1"
                          onClick={() => handleSaveToMyWords(word)}
                          disabled={savedWords.has(wordKey(word))}
                        >
                          {savedWords.has(wordKey(word)) ? (
                            <Check className="h-4 w-4 text-primary" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Grammar Points */}
          {grammarPoints.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  ملاحظات القواعد
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {grammarPoints.map((point, idx) => (
                    <div key={idx}>
                      <h4 className="font-semibold text-foreground">{point.title}</h4>
                      <p className="text-sm text-muted-foreground mt-1">{point.explanation}</p>
                      {point.examples && point.examples.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {/* Quoted lines from the meme — English, so LTR. */}
                          {point.examples.map((ex, exIdx) => (
                            <Badge key={exIdx} variant="secondary" className="font-english text-xs">
                              {ex}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Analyze another */}
          <Button variant="outline" onClick={clearFile} className="w-full gap-2">
            <Upload className="h-4 w-4" />
            حلّل ميماً آخر
          </Button>
          </div>
        </div>
      )}
    </AppShell>
  );
};

export default MemeAnalyzer;
