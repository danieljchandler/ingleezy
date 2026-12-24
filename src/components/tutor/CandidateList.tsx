import { CandidateCard, type CandidateData } from "./CandidateCard";

interface CandidateListProps {
  candidates: CandidateData[];
  audioUrl: string | null;
  onUpdate: (id: string, updates: Partial<CandidateData>) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}

export function CandidateList({ candidates, audioUrl, onUpdate, onApprove, onReject }: CandidateListProps) {
  const pending = candidates.filter(c => c.status === "pending");
  const approved = candidates.filter(c => c.status === "approved");
  const rejected = candidates.filter(c => c.status === "rejected");

  const section = (title: string, rows: CandidateData[]) =>
    rows.length > 0 && (
      <section>
        <h2 className="flex items-baseline justify-between border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">
          {title}
          <span className="text-[15px] font-normal tabular-nums text-muted-foreground">{rows.length}</span>
        </h2>
        {rows.map((c) => (
          <CandidateCard
            key={c.id}
            candidate={c}
            audioUrl={audioUrl}
            onUpdate={onUpdate}
            onApprove={onApprove}
            onReject={onReject}
          />
        ))}
      </section>
    );

  return (
    <div className="space-y-8">
      {section("بانتظار قرارك", pending)}
      {section("مقبولة", approved)}
      {section("مرفوضة", rejected)}
    </div>
  );
}
