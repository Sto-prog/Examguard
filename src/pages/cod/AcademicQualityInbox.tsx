import SupportInboxWorkspace from '../../components/help/SupportInboxWorkspace';
import AppShell from '../../components/shared/AppShell';

export default function CodAcademicQualityInbox() {
  return (
    <AppShell
      title="Academic Quality at MUST — Departmental Inbox"
      subtitle="Review and respond to Academic Quality reports scoped to your authorized school/department."
    >
      <SupportInboxWorkspace mode="COD" />
    </AppShell>
  );
}
