import { useCallback, useEffect, useRef, useState } from "react";
import { sayLine, stopSaying } from "@/lib/lessonVoice";
import type { LessonContent } from "@/lib/lessonContent";

/** Plays a lesson's dialogue from the first line to the last, and says which line is being said. */
export function useDialogueAudio(dialogue: LessonContent["dialogue"]) {
  const [line, setLine] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  /** Heard to the end at least once. */
  const [heard, setHeard] = useState(false);
  // Each play takes a number; an older one that wakes up later sees it is not its turn.
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    stopSaying();
    setLine(null);
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback(
    async (rate = 1) => {
      const mine = ++turn.current;
      setFailed(false);
      try {
        for (let i = 0; i < dialogue.lines.length; i++) {
          setLine(i);
          const { s, en } = dialogue.lines[i];
          await sayLine(en, { voice: dialogue.speakers[s]?.voice, rate });
          if (turn.current !== mine) return;
        }
        setHeard(true);
      } catch {
        if (turn.current === mine) setFailed(true);
      }
      if (turn.current === mine) setLine(null);
    },
    [dialogue],
  );

  return { line, playing: line !== null, failed, heard, play, stop };
}
