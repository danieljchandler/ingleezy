import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { showCapToastIfLimited } from "@/lib/handleCapResponse";

/**
 * Answer a tutor by voice: record, transcribe as English, and hand the text
 * to the composer so the learner can check it before sending.
 *
 * Shared by the guided tutor sessions (the post-video debrief and the daily
 * recap), which both put a microphone next to the text box. The learner is
 * answering in English, so the take goes to the English recogniser
 * (`deepgram-transcribe` with `language=en`, Gemini behind it); an Arabic
 * recogniser would turn it into script noise. The transcript is appended to
 * whatever is typed rather than sent: a recogniser's guess at a learner's
 * English is worth a glance before it goes to the tutor.
 *
 * The Ask composer also takes questions in Arabic, so `language` can be set.
 */
export function useVoiceAnswer(onText: (text: string) => void, language: "en" | "ar" = "en") {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(
    () => () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    },
    [],
  );

  const start = useCallback(async () => {
    if (recording || transcribing) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("الميكروفون محجوب", { description: "اسمح للمتصفح باستخدام الميكروفون لتجيب بصوتك." });
      return;
    }
    const chunks: Blob[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      // No usable recording format: let go of the microphone we were given.
      stream.getTracks().forEach((track) => track.stop());
      toast.error("لا يمكن التسجيل في هذا المتصفح", { description: "اكتب إجابتك بدلاً من ذلك." });
      return;
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      if (blob.size === 0) return;
      setTranscribing(true);
      try {
        const form = new FormData();
        form.append("audio", blob, "answer.webm");
        form.append("language", language);
        const { data, error } = await supabase.functions.invoke("deepgram-transcribe", { body: form });
        if (showCapToastIfLimited(error, data)) return;
        const text = (data as { text?: string } | null)?.text?.trim();
        if (error || !text) {
          toast.error("لم نسمع ذلك", { description: "أعد المحاولة، أو اكتب إجابتك." });
          return;
        }
        onText(text);
      } catch {
        toast.error("لم نسمع ذلك", { description: "أعد المحاولة، أو اكتب إجابتك." });
      } finally {
        setTranscribing(false);
      }
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
  }, [onText, language, recording, transcribing]);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setRecording(false);
  }, []);

  return { recording, transcribing, start, stop };
}
