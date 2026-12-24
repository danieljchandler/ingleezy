import { useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { englishSpeechUrl } from "@/lib/englishSpeech";

/** Say a piece of English aloud. The audio is asked for on the tap, never before. */
export function ListenButton({ text, children = "استمع", ...props }: { text: string } & Omit<ButtonProps, "onClick">) {
  const [loading, setLoading] = useState(false);
  const { play } = useAudioPlayer();

  const listen = async () => {
    setLoading(true);
    try {
      play(await englishSpeechUrl(text));
    } catch (err) {
      console.error(err);
      toast.error("تعذّر تشغيل الصوت");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button type="button" variant="outline" disabled={loading} {...props} onClick={() => void listen()}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
      {children}
    </Button>
  );
}
