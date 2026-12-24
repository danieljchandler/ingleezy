// geminiLiveTranscript — turns Gemini Live's incremental input and output
// transcription chunks into the turns the voice UI shows (same shape the
// Realtime client produces: role, text, partial, then final).
//
// Gemini sends no turn ids. A turn is a run of chunks from one speaker: it ends
// when the other speaker's chunks start, when the model's turn completes, or on
// an interruption. Pure; the caller supplies callbacks.

export type TurnRole = "user" | "assistant";

export interface TranscriptSink {
  /** A turn grew (partial) or was created. */
  update(role: TurnRole, id: string, text: string): void;
  /** A turn is finished. */
  finalize(role: TurnRole, id: string, text: string): void;
}

export class TranscriptAssembler {
  private seq = 0;
  private open: { role: TurnRole; id: string; text: string } | null = null;

  constructor(private readonly sink: TranscriptSink) {}

  push(role: TurnRole, text: string): void {
    if (!text) return;
    if (this.open && this.open.role !== role) this.closeOpen();
    if (!this.open) {
      this.seq += 1;
      this.open = { role, id: `gemini-${role === "user" ? "u" : "a"}${this.seq}`, text: "" };
    }
    this.open.text += text;
    this.sink.update(role, this.open.id, this.open.text);
  }

  /** The model finished, or was cut off: whatever is open is complete. */
  endTurn(): void {
    this.closeOpen();
  }

  private closeOpen(): void {
    if (!this.open) return;
    const { role, id, text } = this.open;
    this.open = null;
    this.sink.finalize(role, id, text);
  }
}
