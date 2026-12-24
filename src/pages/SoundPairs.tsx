import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const SoundPairs = () => (
  <AppShell>
    <PageHeader section="استماع" title="أزواج الأصوات" word="Pairs" hint={PAGE_HINTS["sound-pairs"]} />
  </AppShell>
);

export default SoundPairs;
