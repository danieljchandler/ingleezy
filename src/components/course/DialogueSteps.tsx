import { useState } from "react";
import { Pause, Play, Turtle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnswerChoice } from "@/components/practice/AnswerChoice";
import { useDialogueAudio } from "@/hooks/useDialogueAudio";
import type { LessonContent } from "@/lib/lessonContent";
import { cn } from "@/lib/utils";
import { ArabicText } from "./ArabicText";
import { SayButton } from "./SayButton";
import { StepTitle } from "./StepTitle";

type Dialogue = LessonContent["dialogue"];

/** The two speeds, or a stop while it plays. */
function PlayControls({ audio }: { audio: ReturnType<typeof useDialogueAudio> }) {
  if (audio.playing) {
    return (
      <Button variant="outline" onClick={audio.stop}>
        <Pause aria-hidden /> أوقف
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => void audio.play()}>
        <Play aria-hidden /> {audio.heard ? "اسمع مرة أخرى" : "شغّل الحوار"}
      </Button>
      <Button variant="outline" onClick={() => void audio.play(0.75)}>
        <Turtle aria-hidden /> أبطأ
      </Button>
    </div>
  );
}

const NoSound = () => (
  <p role="status" className="mt-3 text-[15px] leading-7 text-muted-foreground">
    لا يوجد صوت إنجليزي على هذا الجهاز. تابع لتقرأ الحوار، أو جرّب متصفّحاً آخر.
  </p>
);

/** The dialogue as sound only: who is speaking shows, the words do not. */
export function ListenStep({ dialogue }: { dialogue: Dialogue }) {
  const audio = useDialogueAudio(dialogue);
  const speaking = audio.line === null ? null : dialogue.lines[audio.line].s;
  return (
    <div>
      <StepTitle title="اسمع أولاً" word="Listen" note="لا تحاول أن تفهم كل كلمة. اسمع الفكرة، وسنسألك عنها بعد قليل." />
      <ul className="mb-5 grid gap-2">
        {dialogue.speakers.map((speaker, i) => (
          <li
            key={speaker.name}
            data-no-translate
            className={cn(
              "flex min-h-16 items-center gap-3 rounded-2xl px-4 font-english text-lg font-semibold transition-colors",
              speaking === i ? "bg-accent text-accent-foreground" : "bg-card",
            )}
          >
            <span dir="ltr">{speaker.name}</span>
          </li>
        ))}
      </ul>
      <PlayControls audio={audio} />
      {audio.failed && <NoSound />}
    </div>
  );
}

interface QuestionStepProps {
  dialogue: Dialogue;
  index: number;
  picked: number | null;
  onPick: (option: number) => void;
}

/** One question about what was heard, with the sound still a tap away. */
export function QuestionStep({ dialogue, index, picked, onPick }: QuestionStepProps) {
  const audio = useDialogueAudio(dialogue);
  const question = dialogue.questions[index];
  const answered = picked !== null;
  return (
    <div>
      <h1 data-no-translate dir="rtl" lang="ar" className="mb-4 font-heading text-2xl font-semibold leading-[38px]"><ArabicText>{question.q}</ArabicText></h1>
      <div className="space-y-2">
        {question.options.map((option, i) => (
          <AnswerChoice
            key={option}
            arabic
            answered={answered}
            isAnswer={i === question.answer}
            isPicked={i === picked}
            onPick={() => {
              audio.stop();
              onPick(i);
            }}
          >
            {option}
          </AnswerChoice>
        ))}
      </div>
      <div className="mt-5">
        <PlayControls audio={audio} />
        {audio.failed && <NoSound />}
      </div>
    </div>
  );
}

/** The words of the dialogue, each line heard on its own, its meaning a switch away. */
export function ScriptStep({ dialogue }: { dialogue: Dialogue }) {
  const audio = useDialogueAudio(dialogue);
  const [arabic, setArabic] = useState(true);
  return (
    <div>
      <StepTitle title="والآن اقرأ ما سمعت" word="Read" note="المس السماعة لتسمع أي سطر وحده، وردّده بصوت مسموع." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PlayControls audio={audio} />
        <Button variant="ghost" aria-pressed={arabic} onClick={() => setArabic((v) => !v)}>
          {arabic ? "أخفِ العربية" : "أظهر العربية"}
        </Button>
      </div>
      <ol data-no-translate className="border-t border-border">
        {dialogue.lines.map((line, i) => {
          const speaker = dialogue.speakers[line.s];
          return (
            <li
              key={i}
              dir="ltr"
              className={cn("flex items-start gap-2 border-b border-border py-2.5 transition-colors", audio.line === i && "bg-card")}
            >
              <div className="min-w-0 flex-1 text-start">
                <p className="font-english text-xs leading-5 text-muted-foreground">{speaker.name}</p>
                <p lang="en" className="font-english text-[17px] font-semibold leading-7">{line.en}</p>
                {arabic && <p dir="rtl" lang="ar" className="text-start font-arabic text-[15px] leading-7 text-muted-foreground">{line.ar}</p>}
              </div>
              <SayButton text={line.en} voice={speaker.voice} />
            </li>
          );
        })}
      </ol>
      {audio.failed && <NoSound />}
    </div>
  );
}
