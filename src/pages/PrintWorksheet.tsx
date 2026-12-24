import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const PrintWorksheet = () => (
  <AppShell>
    <PageHeader section="كلمات" title="ورقة تدريب" word="Worksheet" hint={PAGE_HINTS["worksheet"]} />
  </AppShell>
);

export default PrintWorksheet;
