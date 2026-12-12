import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, Search, ShieldCheck, XCircle } from 'lucide-react';
import AppShell from '../../components/shared/AppShell';
import { adminService, type AdminAccount, type AdminRole, type AdminSummary } from '../../services/admin';
import { examService, type Catalog } from '../../services/exams';

type StatusTab = 'PENDING' | 'ACTIVE' | 'REJECTED';
type VerificationFilter = 'ALL' | 'VERIFIED_READY' | 'UNVERIFIED';
type RoleTab = 'ALL' | AdminRole;

export default function AdminUsers() {
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [summary, setSummary] = useState<AdminSummary>({
    pending: 0,
    pendingVerified: 0,
    pendingUnverified: 0,
    approved: 0,
    rejected: 0,
  });
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [status, setStatus] = useState<StatusTab>('PENDING');
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('ALL');
  const [role, setRole] = useState<RoleTab>('ALL');
  const [search, setSearch] = useState('');
  const [rejectingId, setRejectingId] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [schoolChoices, setSchoolChoices] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const [rows, counts, academicCatalog] = await Promise.all([adminService.accounts(), adminService.summary(), examService.catalog()]);
    setAccounts(rows);
    setSummary(counts);
    setCatalog(academicCatalog);
  }

  useEffect(() => {
    let active = true;
    Promise.all([adminService.accounts(), adminService.summary(), examService.catalog()])
      .then(([rows, counts, academicCatalog]) => { if (active) { setAccounts(rows); setSummary(counts); setCatalog(academicCatalog); } })
      .catch((e: Error) => setError(e.message))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const pendingVerifiedCount = useMemo(
    () =>
      summary.pendingVerified ??
      accounts.filter((a) => a.status === 'PENDING' && Boolean(a.emailVerifiedAt)).length,
    [summary.pendingVerified, accounts],
  );
  const pendingUnverifiedCount = useMemo(
    () =>
      summary.pendingUnverified ??
      accounts.filter((a) => a.status === 'PENDING' && !a.emailVerifiedAt).length,
    [summary.pendingUnverified, accounts],
  );

  const visible = useMemo(() => accounts.filter((account) => {
    if (account.status !== status) return false;
    if (status === 'PENDING') {
      if (verificationFilter === 'VERIFIED_READY' && !account.emailVerifiedAt) return false;
      if (verificationFilter === 'UNVERIFIED' && Boolean(account.emailVerifiedAt)) return false;
    }
    if (role !== 'ALL' && account.role !== role) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    const registration = account.student?.registrationNumber ?? '';
    const staff = account.lecturer?.staffNumber ?? account.cod?.staffNumber ?? '';
    return [account.fullName, account.email, account.phoneNumber ?? '', registration, staff, account.student?.programme.name ?? '', account.student?.school.name ?? '', account.lecturer?.school?.name ?? '', account.cod?.school.name ?? ''].some((value) => value.toLowerCase().includes(query));
  }), [accounts, status, verificationFilter, role, search]);

  async function review(account: AdminAccount, nextStatus: 'ACTIVE' | 'REJECTED') {
    const reason = reasons[account.id]?.trim();
    if (nextStatus === 'REJECTED' && !reason) { setError('Enter a reason before rejecting this account.'); return; }
    setBusyId(account.id); setError(''); setMessage('');
    try {
      await adminService.review(account.id, nextStatus, reason);
      setMessage(nextStatus === 'ACTIVE' ? `${account.fullName} has been approved.` : `${account.fullName}'s application was rejected.`);
      setRejectingId('');
      setReasons((current) => ({ ...current, [account.id]: '' }));
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(''); }
  }

  async function assignSchool(account: AdminAccount) {
    const schoolId = schoolChoices[account.id];
    if (!schoolId) { setError('Choose a school before saving the lecturer affiliation.'); return; }
    setBusyId(account.id); setError(''); setMessage('');
    try {
      await adminService.assignLecturerSchool(account.id, schoolId);
      setMessage(`School affiliation updated for ${account.fullName}.`);
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(''); }
  }

  const roleLabel = (value: AdminRole) => value === 'COD' ? 'COD' : value === 'LECTURER' ? 'Lecturer' : 'Student';

  return <AppShell title="User management" subtitle="Review applications and manage approved institutional accounts.">
    <section className="admin-user-summary">
      <div><span>Ready for approval</span><strong>{pendingVerifiedCount}</strong><small>Verified email · awaiting admin review</small></div>
      <div><span>Awaiting email check</span><strong>{pendingUnverifiedCount}</strong><small>Pending email address verification</small></div>
      <div><span>Approved accounts</span><strong>{summary.approved}</strong><small>Accounts enabled to sign in</small></div>
      <div><span>Rejected applications</span><strong>{summary.rejected}</strong><small>Applications with recorded reasons</small></div>
    </section>

    <section className="content-card admin-users-card">
      <div className="admin-users-toolbar">
        <div>
          <span className="section-kicker">ACCOUNT WORKFLOW</span>
          <h2>Users</h2>
          <p>Choose an account status, then filter by user category.</p>
        </div>
        <label className="admin-search"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, number…" /></label>
      </div>

      <div className="admin-status-tabs" role="tablist" aria-label="Account status">
        <button className={status === 'PENDING' ? 'is-active' : ''} onClick={() => setStatus('PENDING')}><Clock3 size={16} /> Pending <b>{summary.pending}</b></button>
        <button className={status === 'ACTIVE' ? 'is-active' : ''} onClick={() => setStatus('ACTIVE')}><CheckCircle2 size={16} /> Approved <b>{summary.approved}</b></button>
        <button className={status === 'REJECTED' ? 'is-active' : ''} onClick={() => setStatus('REJECTED')}><XCircle size={16} /> Rejected <b>{summary.rejected}</b></button>
      </div>

      {status === 'PENDING' && (
        <div className="admin-role-filters" aria-label="Filter by email verification status">
          <button
            className={verificationFilter === 'ALL' ? 'is-active' : ''}
            onClick={() => setVerificationFilter('ALL')}
          >
            All pending ({summary.pending})
          </button>
          <button
            className={verificationFilter === 'VERIFIED_READY' ? 'is-active' : ''}
            onClick={() => setVerificationFilter('VERIFIED_READY')}
          >
            Email verified · Ready ({pendingVerifiedCount})
          </button>
          <button
            className={verificationFilter === 'UNVERIFIED' ? 'is-active' : ''}
            onClick={() => setVerificationFilter('UNVERIFIED')}
          >
            Awaiting email verification ({pendingUnverifiedCount})
          </button>
        </div>
      )}

      <div className="admin-role-filters" aria-label="Filter by account type">
        {(['ALL', 'STUDENT', 'COD', 'LECTURER'] as RoleTab[]).map((item) => (
          <button key={item} className={role === item ? 'is-active' : ''} onClick={() => setRole(item)}>{item === 'ALL' ? 'All users' : item === 'COD' ? 'CODs' : item === 'LECTURER' ? 'Lecturers' : 'Students'}</button>
        ))}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {loading ? <div className="empty-state">Loading user accounts…</div> : visible.length ? (
        <div className="admin-account-list">
          {visible.map((account) => (
            <article className="admin-account-row" key={account.id}>
              <div className="admin-account-avatar">{account.fullName.slice(0, 1).toUpperCase()}</div>
              <div className="admin-account-main">
                <div className="admin-account-title"><strong>{account.fullName}</strong><span className={`status-pill ${account.status === 'PENDING' ? 'status-amber' : account.status === 'ACTIVE' ? 'status-green' : 'status-red'}`}>{account.status === 'ACTIVE' ? 'Approved' : account.status}</span></div>
                <span>
                  {roleLabel(account.role)} · {account.email} ·{' '}
                  <span
                    className={
                      account.emailVerifiedAt
                        ? 'email-verification-tag is-verified'
                        : 'email-verification-tag'
                    }
                  >
                    {account.emailVerifiedAt
                      ? 'Email verified'
                      : account.status === 'ACTIVE'
                        ? 'Pre-verification approved'
                        : 'Awaiting email verification'}
                  </span>
                </span>
                <small>{account.phoneNumber || 'No contact number supplied'} · Registered {new Date(account.createdAt).toLocaleDateString()}</small>
                {account.student && <small>{account.student.registrationNumber} · {account.student.school.name} · {account.student.programme.name} · Year {account.student.yearOfStudy} · Academic year {account.student.academicYear}, semester {account.student.semester}</small>}
                {account.lecturer && <small>{account.lecturer.staffNumber} · {account.lecturer.school?.name ?? 'School not assigned'}</small>}
                {account.cod && <small>{account.cod.staffNumber} · {account.cod.school.name}</small>}
                {account.status === 'REJECTED' && <p className="admin-rejection-reason"><b>Rejection reason:</b> {account.rejectionReason || 'No reason recorded.'}</p>}
                {account.accountReviewsReceived?.[0] && <small className="admin-review-meta"><b>{account.accountReviewsReceived[0].status === 'ACTIVE' ? 'Approved' : 'Reviewed'}:</b> {new Date(account.accountReviewsReceived[0].createdAt).toLocaleString()} by {account.accountReviewsReceived[0].reviewer.fullName}{account.accountReviewsReceived[0].yearOfStudy ? ` · Year ${account.accountReviewsReceived[0].yearOfStudy}` : ''}{account.accountReviewsReceived[0].academicYearName ? ` · Academic year ${account.accountReviewsReceived[0].academicYearName}` : account.accountReviewsReceived[0].academicYear ? ` · Academic year ${account.accountReviewsReceived[0].academicYear}` : ''}{account.accountReviewsReceived[0].semesterName ? ` · ${account.accountReviewsReceived[0].semesterName}` : account.accountReviewsReceived[0].semester ? ` · Semester ${account.accountReviewsReceived[0].semester}` : ''}{account.accountReviewsReceived[0].semesterStartsAt && account.accountReviewsReceived[0].semesterEndsAt ? ` · ${new Date(account.accountReviewsReceived[0].semesterStartsAt).toLocaleDateString()} – ${new Date(account.accountReviewsReceived[0].semesterEndsAt).toLocaleDateString()}` : ''}</small>}
                {account.role === 'LECTURER' && account.status === 'ACTIVE' && account.lecturer && (
                  <div className="admin-school-assign"><select aria-label={`School affiliation for ${account.fullName}`} value={schoolChoices[account.id] ?? account.lecturer.school?.id ?? ''} onChange={(e) => setSchoolChoices((current) => ({ ...current, [account.id]: e.target.value }))}><option value="">{account.lecturer.school ? 'Select a different school' : 'Assign lecturer to school'}</option>{catalog.schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select><button className="small-button" disabled={busyId === account.id || !(schoolChoices[account.id] ?? account.lecturer.school?.id) || (schoolChoices[account.id] ?? account.lecturer.school?.id) === account.lecturer.school?.id} onClick={() => void assignSchool(account)}>{busyId === account.id ? 'Saving…' : account.lecturer.school ? 'Update school' : 'Assign school'}</button></div>
                )}
                {status === 'PENDING' && rejectingId === account.id && (
                  <div className="admin-reject-editor"><label>Reason for rejection<textarea rows={2} maxLength={500} value={reasons[account.id] ?? ''} onChange={(e) => setReasons((current) => ({ ...current, [account.id]: e.target.value }))} placeholder="Explain what must be corrected or why this request was declined." /></label><div><button className="small-button small-button-ghost" onClick={() => setRejectingId('')}>Cancel</button><button className="danger-button" disabled={busyId === account.id || !(reasons[account.id] ?? '').trim()} onClick={() => void review(account, 'REJECTED')}>{busyId === account.id ? 'Saving…' : 'Confirm rejection'}</button></div></div>
                )}
              </div>
              {status === 'PENDING' && (
                <div className="admin-account-actions">
                  <button
                    className="small-button approval-button"
                    disabled={busyId === account.id || !account.emailVerifiedAt}
                    title={
                      account.emailVerifiedAt
                        ? 'Approve verified account'
                        : 'Account can only be approved after the user verifies their email address'
                    }
                    onClick={() => void review(account, 'ACTIVE')}
                  >
                    {busyId === account.id
                      ? 'Saving…'
                      : account.emailVerifiedAt
                        ? 'Approve'
                        : 'Awaiting email'}
                  </button>
                  {rejectingId !== account.id && (
                    <button
                      className="small-button danger-outline"
                      disabled={busyId === account.id}
                      onClick={() => setRejectingId(account.id)}
                    >
                      Reject
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      ) : <div className="empty-state"><ShieldCheck size={24} />No {status.toLowerCase()} accounts match this filter.</div>}
    </section>
  </AppShell>;
}
