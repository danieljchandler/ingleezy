import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const WordClips = () => (
  <AppShell>
    <PageHeader section="كلمات" title="كلمات من المقاطع" word="Clips" hint={PAGE_HINTS["clips"]} />
  </AppShell>
);

export default WordClips;
