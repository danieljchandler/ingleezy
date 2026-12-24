import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const Monologue = () => (
  <AppShell>
    <PageHeader section="تحدّث" title="تكلّم دقيقة" word="Monologue" hint={PAGE_HINTS["monologue"]} />
  </AppShell>
);

export default Monologue;
