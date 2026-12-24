import { ConversationList } from "@/components/assistant/ConversationList";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PAGE_HINTS } from "@/lib/pageHints";

/** Every chat with the tutor. Opening one puts it back in the panel, to go on with. */
const SavedChats = () => (
  <AppShell>
    <PageHeader title="المحادثات السابقة" section="أنا" word="Chats" hint={PAGE_HINTS["saved-chats"]} />
    <ConversationList />
  </AppShell>
);

export default SavedChats;
