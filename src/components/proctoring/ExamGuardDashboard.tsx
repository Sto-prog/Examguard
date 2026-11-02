import { useEffect, useState } from 'react';
import CameraFeed from './CameraFeed';
import AlertLog from './AlertLog';
import IntegrityScore from './IntegrityScore';
import { proctoringService, type ProctoringEvent } from '../../services/proctoring';
export default function ExamGuardDashboard({ attemptId }: { attemptId: string }) {
  const [events, setEvents] = useState<ProctoringEvent[]>([]);
  useEffect(() => { let active = true; const load = () => proctoringService.events(attemptId).then((items) => { if (active) setEvents(items); }).catch(() => undefined); void load(); const timer = window.setInterval(load, 5000); return () => { active = false; window.clearInterval(timer); }; }, [attemptId]);
  return <div className="proctoring-stack"><CameraFeed attemptId={attemptId} /><IntegrityScore events={events} /><AlertLog attemptId={attemptId} /></div>;
}
