import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const CTest = () => (
  <AppShell>
    <PageHeader section="المستوى" title="اختبار القراءة" word="C-test" hint={PAGE_HINTS["c-test"]} />
  </AppShell>
);

export default CTest;
