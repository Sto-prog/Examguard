import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Clock3, Mail, Save, ShieldCheck, UserRound } from 'lucide-react';
import AppShell from '../components/shared/AppShell';
import { useAuth } from '../hooks/useAuth';
import { api, publicAssetUrl } from '../services/api';
import type { AuthUser } from '../services/auth';

type Review = { status: string; reason: string | null; academicYear: number | null; semester: number | null; yearOfStudy: number | null; schoolName: string | null; programmeName: string | null; academicYearName: string | null; semesterName: string | null; semesterStartsAt: string | null; semesterEndsAt: string | null; createdAt: string; reviewer: { fullName: string } };
type ProfileData = Omit<AuthUser, 'student' | 'lecturer' | 'cod'> & {
  student?: { registrationNumber: string; yearOfStudy: number; academicYear: number; semester: number; leadershipRole: 'CLASS_REP' | 'CLASS_REP_ASSISTANT' | null; school?: { id: string; name: string } | null; programme?: { id: string; name: string } | null } | null;
  lecturer?: { staffNumber: string; school?: { id: string; name: string } | null } | null;
  cod?: { staffNumber: string; school?: { id: string; name: string } | null } | null;
  accountReviewsReceived?: Review[];
};

export default function ProfileSettings() {
  const { user, refresh } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [fullName, setFullName] = useState(''); const [email, setEmail] = useState(''); const [phoneNumber, setPhoneNumber] = useState('');
  const [leadershipRole, setLeadershipRole] = useState('');
  const [busy, setBusy] = useState(false); const [pictureBusy, setPictureBusy] = useState(false);
  const [picturePreview, setPicturePreview] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    const data = await api<ProfileData>('/users/me');
    setProfile(data); setFullName(data.fullName); setEmail(data.email); setPhoneNumber(data.phoneNumber ?? ''); setLeadershipRole(data.student?.leadershipRole ?? '');
  }
  useEffect(() => { void load().catch((e: Error) => setError(e.message)); }, [user?.id]);
  const avatarUrl = picturePreview ?? publicAssetUrl(profile?.profilePictureUrl);
  useEffect(() => { setAvatarFailed(false); }, [profile?.profilePictureUrl, picturePreview]);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const emailChanged = email.trim().toLowerCase() !== profile?.email.toLowerCase();
    try {
      const payload: { fullName: string; email: string; phoneNumber: string; leadershipRole?: string | null } = { fullName, email, phoneNumber };
      if (profile?.role === 'STUDENT') payload.leadershipRole = leadershipRole || null;
      await api('/users/me/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      await refresh(); await load();
      setMessage(emailChanged ? 'Profile updated. Your email changed; if verification is enabled, verify the new address before your next sign-in.' : 'Your profile settings have been saved.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function uploadPicture(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    setError(''); setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPG, PNG or WebP image.'); return; }
    if (file.size > 3 * 1024 * 1024) { setError('Profile picture must be smaller than 3 MB.'); return; }
    setPictureBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read image.')); reader.onerror = () => reject(new Error('Could not read image.')); reader.readAsDataURL(file);
      });
      setPicturePreview(dataUrl);
      const uploaded = await api<{ id: string; profilePictureUrl: string }>('/users/me/profile-picture', { method: 'POST', body: JSON.stringify({ dataUrl }) });
      setProfile((current) => current ? { ...current, profilePictureUrl: uploaded.profilePictureUrl } : current);
      await refresh();
      await load();
      setPicturePreview(null);
      setAvatarFailed(false);
      setMessage('Profile picture updated successfully.');
    } catch (e) {
      setPicturePreview(null);
      setError((e as Error).message);
    } finally { setPictureBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  return <AppShell title="Profile settings" subtitle="Manage your personal information, academic identity and profile picture.">
    <div className="profile-settings-layout">
      <section className="content-card profile-identity-card">
        <div className="profile-avatar-large">{avatarUrl && !avatarFailed ? <img src={avatarUrl} alt={`${profile?.fullName ?? 'User'} profile`} onLoad={() => setAvatarFailed(false)} onError={() => setAvatarFailed(true)} /> : <span>{(profile?.fullName ?? user?.fullName ?? 'U').slice(0, 1).toUpperCase()}</span>}</div>
        <h2>{profile?.fullName ?? user?.fullName ?? 'Your profile'}</h2><p>{profile?.role === 'COD' ? 'Coordinator of Department' : profile?.role?.toLowerCase()}</p>
        <input ref={fileInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadPicture(event)} />
        <button type="button" className="primary-button" onClick={() => fileInput.current?.click()} disabled={pictureBusy}><Camera size={16}/>{pictureBusy ? 'Uploading…' : 'Update profile picture'}</button>
        <small>JPG, PNG or WebP · Maximum 3 MB</small>
        <div className="profile-identity-meta"><span><Mail size={14}/>{profile?.email ?? user?.email}</span><span><ShieldCheck size={14}/>{profile?.status ?? user?.status}</span></div>
      </section>

      <div className="profile-settings-main">
        <form className="content-card form-stack profile-details-form" onSubmit={save}>
          <div className="section-heading"><div><h2>Update your details</h2><p>Keep your contact and account information accurate.</p></div><UserRound size={25}/></div>
          <label className="field"><span>Full name</span><input required minLength={3} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
          <label className="field"><span>Email address</span><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Phone number</span><input type="tel" maxLength={20} value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="e.g. 07xx xxx xxx" /></label>
          {profile?.role === 'STUDENT' && <label className="field"><span>Student role</span><select value={leadershipRole} onChange={(e) => setLeadershipRole(e.target.value)}><option value="">Student</option><option value="CLASS_REP">Class Representative</option><option value="CLASS_REP_ASSISTANT">Assistant Representative</option></select><small className="field-hint">Only one representative and one assistant are allowed per cohort. If a role is already assigned, your save will be declined until the existing assignment is changed.</small></label>}
          {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
          <button className="primary-button" disabled={busy}><Save size={16}/>{busy ? 'Saving changes…' : 'Save profile changes'}</button>
        </form>

        <section className="content-card profile-academic-card">
          <div className="section-heading"><div><h2>Your institutional details</h2></div><ShieldCheck size={23}/></div>
          {profile?.student && <div className="profile-readonly-grid"><div><small>Registration number</small><b>{profile.student.registrationNumber}</b></div><div><small>Programme</small><b>{profile.student.programme?.name ?? 'Not assigned'}</b></div><div><small>School</small><b>{profile.student.school?.name ?? 'Not assigned'}</b></div><div><small>Year of study</small><b>Year {profile.student.yearOfStudy}</b></div><div><small>Academic year</small><b>{profile.student.academicYear}</b></div><div><small>Semester</small><b>Semester {profile.student.semester}</b></div></div>}
          {profile?.student && (!profile.student.school || !profile.student.programme) && <p className="form-note">Some academic details are not linked to this student account yet. Contact your administrator to check the school and programme assignment.</p>}
          {profile?.lecturer && <div className="profile-readonly-grid"><div><small>Staff number</small><b>{profile.lecturer.staffNumber}</b></div><div><small>School</small><b>{profile.lecturer.school?.name ?? 'Not assigned'}</b></div></div>}
          {profile?.cod && <div className="profile-readonly-grid"><div><small>Staff number</small><b>{profile.cod.staffNumber}</b></div><div><small>School</small><b>{profile.cod.school?.name ?? 'Not assigned'}</b></div></div>}
          {profile?.accountReviewsReceived?.length ? <div className="profile-review-history"><h3>Approval and account history</h3>{profile.accountReviewsReceived.map((review, index) => <article key={`${review.createdAt}-${index}`}><span className={`status-pill ${review.status === 'ACTIVE' ? 'status-green' : 'status-red'}`}>{review.status === 'ACTIVE' ? 'Approved' : review.status}</span><div><b>{review.status === 'ACTIVE' ? 'Account approved' : 'Account review'}</b><p>{review.schoolName ?? ''}{review.programmeName ? ` · ${review.programmeName}` : ''}{review.yearOfStudy ? ` · Year ${review.yearOfStudy}` : ''}{review.academicYearName ? ` · Academic year ${review.academicYearName}` : review.academicYear ? ` · Academic year ${review.academicYear}` : ''}{review.semesterName ? ` · ${review.semesterName}` : review.semester ? ` · Semester ${review.semester}` : ''}</p>{review.semesterStartsAt && review.semesterEndsAt && <small>Academic dates: {new Date(review.semesterStartsAt).toLocaleDateString()} – {new Date(review.semesterEndsAt).toLocaleDateString()}</small>}{review.reason && <small>Reason: {review.reason}</small>}<small><Clock3 size={12}/> {new Date(review.createdAt).toLocaleString()} · Reviewed by {review.reviewer.fullName}</small></div></article>)}</div> : <p className="form-note">Account review history will appear here after an administrator processes your application.</p>}
        </section>
      </div>
    </div>
  </AppShell>;
}
