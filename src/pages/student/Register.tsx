import RotatingStudentBackground from '../../components/shared/RotatingStudentBackground';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, BadgeCheck, BookOpenCheck, CheckCircle2, Crown, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import { authService } from '../../services/auth';
import { examService, type Catalog } from '../../services/exams';
import PasswordInput from '../../components/shared/PasswordInput';
import { getCourseCode, validateMustUser } from '../../utils/mustValidation';

export default function StudentRegister() {
  const [catalog, setCatalog] = useState<Catalog>({ schools: [] });
  const [schoolId, setSchoolId] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [signupRole, setSignupRole] = useState<'STUDENT' | 'CLASS_REP' | 'CLASS_REP_ASSISTANT'>('STUDENT');
  const [form, setForm] = useState({ fullName: '', email: '', phoneNumber: '', registrationNumber: '', yearOfStudy: '1', academicYear: String(new Date().getFullYear()), semester: '1', password: '', confirmPassword: '' });
  const [regTouched, setRegTouched] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    examService.catalog()
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        const firstSchool = data.schools[0];
        if (firstSchool) {
          setSchoolId(firstSchool.id);
          setProgrammeId(firstSchool.programmes[0]?.id ?? '');
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  const programmes = useMemo(
    () => catalog.schools.find((school) => school.id === schoolId)?.programmes ?? [],
    [catalog, schoolId],
  );

  const selectedProgramme = useMemo(
    () => programmes.find((programme) => programme.id === programmeId),
    [programmes, programmeId],
  );

  const expectedPrefix = useMemo(
    () => getCourseCode(selectedProgramme?.name),
    [selectedProgramme],
  );

  const regLiveCheck = useMemo(() => {
    const raw = form.registrationNumber.trim();
    if (!raw) return null;
    const probeEmail = form.email.trim() || 'student.name@students.must.ac.ke';
    return validateMustUser({
      role: 'student',
      email: probeEmail,
      regNumber: raw,
      course: selectedProgramme?.name,
      yearOfStudy: Number(form.yearOfStudy),
      academicYear: Number(form.academicYear),
    });
  }, [form.registrationNumber, form.email, form.yearOfStudy, form.academicYear, selectedProgramme]);

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setRegTouched(true);

    if (!schoolId || !programmeId) {
      setError('The academic catalogue is not configured. Contact the institution administrator.');
      return;
    }

    const policyCheck = validateMustUser({
      role: 'student',
      email: form.email,
      regNumber: form.registrationNumber,
      course: selectedProgramme?.name,
      yearOfStudy: Number(form.yearOfStudy),
      academicYear: Number(form.academicYear),
    });
    if (!policyCheck.valid) {
      setError(policyCheck.error ?? 'Invalid MUST registration details.');
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const result = await authService.registerStudent({
        email: policyCheck.normalizedEmail ?? form.email.trim().toLowerCase(),
        fullName: form.fullName.trim(),
        phoneNumber: form.phoneNumber.trim(),
        registrationNumber: policyCheck.normalizedRegNumber ?? form.registrationNumber.trim().toUpperCase(),
        schoolId,
        programmeId,
        yearOfStudy: Number(form.yearOfStudy),
        academicYear: Number(form.academicYear),
        semester: Number(form.semester),
        leadershipRole: signupRole === 'STUDENT' ? null : signupRole,
        password: form.password,
      });
      if (!result.approvalRequired) {
        throw new Error('The account was created, but the approval response was unexpected. Contact the administrator before signing in.');
      }
      navigate('/registration-pending', {
        replace: true,
        state: {
          email: result.user.email,
          fullName: result.user.fullName,
          role: 'STUDENT',
          emailVerificationRequired: result.emailVerificationRequired,
          verificationEmailSent: result.verificationEmailSent,
          emailDeliveryConfigured: result.emailDeliveryConfigured,
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <AuthLayout title="Create your student account" subtitle="Register with your official MUST student details.">
    <form className="form-stack" onSubmit={submit}>
      <Field label="Full names" hint="Enter your names exactly as they appear in your official student records.">
        <input required minLength={3} maxLength={120} placeholder="e.g. Jane Wanjiku Mwangi" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} autoComplete="name" />
      </Field>
      <Field label="Student phone number" hint="Use a number the department can reach, including the country code where possible.">
        <input required type="tel" minLength={7} maxLength={20} placeholder="e.g. +254712345678" value={form.phoneNumber} onChange={(e) => update('phoneNumber', e.target.value)} autoComplete="tel" />
      </Field>
      <Field label="Student email" hint="Use your MUST student email address ending in @students.must.ac.ke (e.g. jane119916@students.must.ac.ke).">
        <input required type="email" placeholder="jane119916@students.must.ac.ke" pattern=".+@students\.must\.ac\.ke$" title="Use your MUST student address ending in @students.must.ac.ke." value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" />
      </Field>
      <div className="form-row">
        <Field label="School">
          <select required value={schoolId} disabled={catalogLoading || catalog.schools.length === 0} onChange={(e) => {
            const nextSchoolId = e.target.value;
            setSchoolId(nextSchoolId);
            setProgrammeId(catalog.schools.find((school) => school.id === nextSchoolId)?.programmes[0]?.id ?? '');
          }}>
            <option value="">{catalogLoading ? 'Loading schools…' : 'Select school'}</option>
            {catalog.schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}
          </select>
        </Field>
        <Field label="Programme">
          <select required value={programmeId} disabled={!schoolId || programmes.length === 0} onChange={(e) => setProgrammeId(e.target.value)}>
            <option value="">Select programme</option>
            {programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
          </select>
        </Field>
      </div>
      <Field
        label="Registration number"
        hint={expectedPrefix
          ? `Official MUST format: COURSE/6-DIGITS/YY — expected prefix for ${selectedProgramme?.name}: ${expectedPrefix} (e.g. ${expectedPrefix}/119916/24).`
          : 'Official MUST format: COURSE/6-DIGITS/YY (e.g. CT206/119916/24).'}
      >
        <input
          required
          minLength={12}
          maxLength={15}
          pattern="^[A-Za-z]{2}\d{3}/\d{6}/\d{2}$"
          title="Must follow official MUST format: COURSE/6-DIGITS/YY (e.g., CT206/119916/24)."
          placeholder={expectedPrefix ? `e.g. ${expectedPrefix}/119916/24` : 'e.g. CT206/119916/24'}
          value={form.registrationNumber}
          onChange={(e) => update('registrationNumber', e.target.value)}
          onBlur={() => setRegTouched(true)}
          aria-invalid={regLiveCheck && !regLiveCheck.valid ? true : undefined}
          autoCapitalize="characters"
        />
        {regLiveCheck && !regLiveCheck.valid && (regTouched || form.registrationNumber.trim().length >= 5) && (
          <small className="form-error" role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', marginTop: '6px' }}>
            <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{regLiveCheck.error}</span>
          </small>
        )}
        {regLiveCheck?.valid && (
          <small className="form-success" role="status" style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
            <span>Valid MUST registration number ({regLiveCheck.inferredCourse ?? selectedProgramme?.name} · {regLiveCheck.inferredAdmissionYear} intake)</span>
          </small>
        )}
      </Field>
      <div className="form-row">
        <Field label="Year of study">
          <select value={form.yearOfStudy} onChange={(e) => update('yearOfStudy', e.target.value)}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((year) => <option key={year} value={year}>Year {year}</option>)}
          </select>
        </Field>
        <Field label="Current academic year" hint="For example, 2026.">
          <input required type="number" min={2000} max={2100} placeholder="2026" value={form.academicYear} onChange={(e) => update('academicYear', e.target.value)} />
        </Field>
      </div>
      <Field label="Current semester">
        <select value={form.semester} onChange={(e) => update('semester', e.target.value)}>
          <option value="1">Semester 1</option>
          <option value="2">Semester 2</option>
          <option value="3">Semester 3</option>
        </select>
      </Field>
      <fieldset className="leadership-choice">
        <legend>How are you registering?</legend>
        <p>Choose your current class role. There can be only one representative and one assistant for each programme cohort.</p>
        <div className="leadership-options">
          <label className={signupRole === 'STUDENT' ? 'leadership-option is-selected' : 'leadership-option'}>
            <input type="radio" name="signupRole" value="STUDENT" checked={signupRole === 'STUDENT'} onChange={() => setSignupRole('STUDENT')} />
            <span className="leadership-option-icon"><BookOpenCheck size={19} /></span><span><b>Student</b><small>Standard student account</small></span>
            <i />
          </label>
          <label className={signupRole === 'CLASS_REP' ? 'leadership-option is-selected' : 'leadership-option'}>
            <input type="radio" name="signupRole" value="CLASS_REP" checked={signupRole === 'CLASS_REP'} onChange={() => setSignupRole('CLASS_REP')} />
            <span className="leadership-option-icon leadership-gold"><Crown size={19} /></span><span><b>Class Representative</b><small>One per cohort</small></span>
            <i />
          </label>
          <label className={signupRole === 'CLASS_REP_ASSISTANT' ? 'leadership-option is-selected' : 'leadership-option'}>
            <input type="radio" name="signupRole" value="CLASS_REP_ASSISTANT" checked={signupRole === 'CLASS_REP_ASSISTANT'} onChange={() => setSignupRole('CLASS_REP_ASSISTANT')} />
            <span className="leadership-option-icon leadership-teal"><UsersRound size={19} /></span><span><b>Assistant Representative</b><small>One per cohort</small></span>
            <i />
          </label>
        </div>
      </fieldset>
      <Field label="Password" hint="Use at least 10 characters.">
        <PasswordInput required minLength={10} maxLength={72} placeholder="Create a strong password" value={form.password} onChange={(e) => update('password', e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="Confirm password">
        <PasswordInput required minLength={10} maxLength={72} placeholder="Enter the password again" value={form.confirmPassword} onChange={(e) => update('confirmPassword', e.target.value)} autoComplete="new-password" />
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button auth-submit" disabled={busy || catalogLoading || !catalog.schools.length}>
        {busy ? 'Submitting for approval…' : 'Create student account'}
      </button>
      <p className="form-note">New student accounts remain pending until an institution administrator verifies and approves them.</p>
    </form>
    <p className="auth-switch">Already registered? <Link to="/student/login">Sign in</Link></p>
  </AuthLayout>;
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <main className="auth-shell">
    <RotatingStudentBackground variant="auth" />
    <div className="auth-shell-inner">
      <div className="auth-brand-row">
        <Link to="/" className="brand auth-brand"><span className="brand-mark"><ShieldCheck size={21} /></span>ExamGuard</Link>
        <span className="auth-secure-label"><BadgeCheck size={15} /> Institutional secure portal</span>
      </div>
      <div className="auth-layout-grid">
        <aside className="auth-art-panel">
          <div className="auth-art-orb auth-art-orb-one" /><div className="auth-art-orb auth-art-orb-two" />
          <div className="auth-art-content">
            <span className="auth-art-kicker"><Sparkles size={14} /> A smarter examination experience</span>
            <h2>Fair exams.<br /><em>Clear outcomes.</em></h2>
            <p>One connected workspace for academic coordination, secure assessment and real-time examination oversight.</p>
            <div className="auth-art-points">
              <div><span><ShieldCheck size={17} /></span><section><b>Secure by design</b><small>Verified accounts and controlled access</small></section></div>
              <div><span><BookOpenCheck size={17} /></span><section><b>Built for academics</b><small>Programmes, units and examination workflows</small></section></div>
              <div><span><UsersRound size={17} /></span><section><b>Connected teams</b><small>Students, lecturers and departments together</small></section></div>
            </div>
            <div className="auth-art-footer"><span className="live-dot" /> ExamGuard · Institutional examination portal</div>
          </div>
          <div className="auth-art-rings" aria-hidden="true"><span /><span /><span /><b><ShieldCheck size={31} /></b></div>
        </aside>
        <section className="auth-card">
          <div className="auth-heading"><span className="eyebrow">WELCOME TO EXAMGUARD</span><h1>{title}</h1><p>{subtitle}</p></div>
          {children}
        </section>
      </div>
      <p className="auth-footnote">Secure examinations. Clear oversight. Fair outcomes.</p>
    </div>
  </main>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small className="field-hint">{hint}</small>}
  </label>;
}
