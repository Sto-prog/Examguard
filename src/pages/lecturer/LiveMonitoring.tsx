import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Room } from 'livekit-client';
import { api } from '../../services/api';
import { liveKitService, type LiveKitToken } from '../../services/livekit';
import { proctoringService, type ProctoringEvent } from '../../services/proctoring';
import AppShell from '../../components/shared/AppShell';
import ExamRoom from '../../components/video/ExamRoom';
import PrivateAudioControls from '../../components/video/PrivateAudioControls';
import AlertLog from '../../components/proctoring/AlertLog';
import IntegrityScore from '../../components/proctoring/IntegrityScore';

interface AttemptRow {
  id: string; studentUserId: string; studentName: string; registrationNumber: string; status: string;
  eventCount: number; highSeverityEventCount: number; startedAt: string; submittedAt?: string | null;
}
export default function LiveMonitoring() {
  const { examId = '' } = useParams();
  const [exam, setExam] = useState<any>(null); const [token, setToken] = useState<LiveKitToken | null>(null); const [room, setRoom] = useState<Room | null>(null);
  const [attempts, setAttempts] = useState<AttemptRow[]>([]); const [selectedIdentity, setSelectedIdentity] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<ProctoringEvent[]>([]); const [reason, setReason] = useState(''); const [examEndReason, setExamEndReason] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [terminatingExam, setTerminatingExam] = useState(false);
  const selectedAttempt = useMemo(() => attempts.find((attempt) => attempt.studentUserId === selectedIdentity), [attempts, selectedIdentity]);

  async function refreshAttempts() { const data = await liveKitService.attempts(examId); setAttempts(data); }
  useEffect(() => {
    let active = true;
    Promise.all([api<any>(`/examinations/${examId}`), liveKitService.token(examId), liveKitService.attempts(examId)]).then(([examData, roomToken, rows]) => {
      if (active) { setExam(examData); setToken(roomToken); setAttempts(rows); }
    }).catch((e: Error) => setError(e.message));
    const timer = window.setInterval(() => { void refreshAttempts().catch(() => undefined); }, 8000);
    return () => { active = false; window.clearInterval(timer); };
  }, [examId]);
  useEffect(() => {
    if (!selectedAttempt) { setSelectedEvents([]); return; }
    let active = true;
    proctoringService.events(selectedAttempt.id).then((events) => { if (active) setSelectedEvents(events); }).catch((e) => console.warn(e));
    return () => { active = false; };
  }, [selectedAttempt?.id]);

  async function terminateWholeExam() {
    if (!examEndReason.trim()) { setError('Enter a reason for ending the whole examination.'); return; }
    if (!window.confirm(`End the entire examination “${exam?.title ?? ''}”? All active student attempts will be terminated and the room will be closed.`)) return;
    setTerminatingExam(true); setError('');
    try {
      await liveKitService.terminateExam(examId, examEndReason);
      setExam((current: any) => current ? { ...current, status: 'CANCELLED' } : current);
      setToken(null); setRoom(null); setExamEndReason(''); await refreshAttempts();
    } catch (e) { setError((e as Error).message); }
    finally { setTerminatingExam(false); }
  }

  async function terminate() {
    if (!selectedAttempt || !reason.trim()) { setError('Enter a reason before terminating an attempt.'); return; }
    if (!window.confirm(`Terminate ${selectedAttempt.studentName}'s examination attempt?`)) return;
    setBusy(true); setError('');
    try { await liveKitService.terminate(examId, selectedAttempt.studentUserId, reason); setReason(''); await refreshAttempts(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <AppShell title="Live examination monitoring" subtitle={exam ? `${exam.unit.code} · ${exam.unit.name} · ${exam.title}` : 'Connecting to the examination room.'}>
    <div className="monitor-toolbar"><Link className="text-link" to="/lecturer/invigilations">← Invigilation schedule</Link>{exam && <span className={`status-pill ${exam.status === 'RELEASED' ? 'status-green' : 'status-blue'}`}>{exam.status}</span>}</div>
    {error && <div className="error-panel inline-error"><p>{error}</p></div>}
    {token && exam && exam.status !== 'CANCELLED' && <ExamRoom url={token.url} token={token.token} examId={examId} publishCamera={false} publishMicrophone={false} showGrid participantRole="lecturer" selectedIdentity={selectedIdentity} onSelectParticipant={setSelectedIdentity} onRoomReady={setRoom} />}
    {exam && <section className="content-card"><h2>Examination details</h2><div className="detail-grid"><div><small>Scheduled start</small><strong>{new Date(exam.startsAt).toLocaleString()}</strong></div><div><small>Scheduled end</small><strong>{new Date(exam.endsAt).toLocaleString()}</strong></div><div><small>Duration</small><strong>{exam.durationMinutes} minutes</strong></div><div><small>Question count</small><strong>{exam.questions?.length ?? 0}</strong></div></div></section>}
    {exam && ['SCHEDULED', 'RELEASED'].includes(exam.status) && <section className="content-card exam-termination-card"><div className="section-heading"><div><h2>End this examination</h2><p>Terminate every active attempt, notify enrolled students and close the live room. This cannot be undone.</p></div></div><label className="field"><span>Reason for ending the examination</span><textarea rows={2} value={examEndReason} onChange={(event) => setExamEndReason(event.target.value)} placeholder="For example: incorrect paper uploaded, technical interruption or examination cancelled by the department." /></label><button className="danger-button" disabled={terminatingExam || !examEndReason.trim()} onClick={() => void terminateWholeExam()}>{terminatingExam ? 'Ending examination…' : 'Terminate whole examination'}</button></section>}
    {exam?.status === 'CANCELLED' && <div className="form-error" role="status">This examination has been terminated. Its active attempts are closed and the live room is no longer available.</div>}
    <section className="content-card"><div className="section-heading"><div><h2>Examination attempts</h2><p>Select a student to inspect the recorded proctoring events and attempt status.</p></div><span className="status-pill status-blue">{attempts.length} attempt(s)</span></div>
      {attempts.length ? <div className="record-list">{attempts.map((attempt) => <button key={attempt.id} className={`record-row attempt-select ${selectedIdentity === attempt.studentUserId ? 'attempt-selected' : ''}`} onClick={() => setSelectedIdentity(attempt.studentUserId)}><div><strong>{attempt.studentName}</strong><span>{attempt.registrationNumber}</span><small>{attempt.eventCount} monitoring event(s) · {attempt.highSeverityEventCount} high-severity</small></div><span className={`status-pill ${attempt.status === 'IN_PROGRESS' ? 'status-green' : attempt.status === 'TERMINATED' ? 'status-red' : 'status-muted'}`}>{attempt.status}</span></button>)}</div> : <div className="empty-state">No students have started an examination attempt yet.</div>}
    </section>
    {selectedAttempt && <section className="content-card"><div className="section-heading"><div><h2>{selectedAttempt.studentName}</h2><p>{selectedAttempt.registrationNumber} · Individual monitoring record</p></div><span className={`status-pill ${selectedAttempt.highSeverityEventCount > 0 ? 'status-red' : 'status-green'}`}>{selectedAttempt.highSeverityEventCount > 0 ? 'Review required' : 'No high-severity events'}</span></div>
      <IntegrityScore events={selectedEvents} />
      <div className="detail-grid"><div><small>Attempt status</small><strong>{selectedAttempt.status}</strong></div><div><small>Total alerts</small><strong>{selectedAttempt.eventCount}</strong></div><div><small>High-severity alerts</small><strong>{selectedAttempt.highSeverityEventCount}</strong></div><div><small>Started</small><strong>{new Date(selectedAttempt.startedAt).toLocaleTimeString()}</strong></div></div>
      <PrivateAudioControls room={room} identity={selectedAttempt.studentUserId} />
      {selectedAttempt.status === 'IN_PROGRESS' && <div className="termination-panel"><label className="field"><span>Reason for terminating this attempt</span><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Document the examination rule or incident." /></label><button className="danger-button" disabled={busy || !reason.trim()} onClick={() => void terminate()}>{busy ? 'Processing…' : 'Terminate examination attempt'}</button></div>}
      <AlertLog attemptId={selectedAttempt.id} />
    </section>}
  </AppShell>;
}
