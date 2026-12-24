import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

const CameraWords = () => (
  <AppShell>
    <PageHeader section="كلمات" title="صورة إلى كلمات" word="Camera" hint={PAGE_HINTS["camera"]} />
  </AppShell>
);

export default CameraWords;
