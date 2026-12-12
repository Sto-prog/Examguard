import SupportInboxWorkspace from '../../components/help/SupportInboxWorkspace';
import AppShell from '../../components/shared/AppShell';

export default function AdminSupportInbox() {
  return (
    <AppShell
      title="Institutional Support & Quality Inbox"
      subtitle="Manage ExamGuard Platform Support tickets and Academic Quality at MUST reports."
    >
      <SupportInboxWorkspace mode="ADMIN" />
    </AppShell>
  );
}
