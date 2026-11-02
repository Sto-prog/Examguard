import { useEffect, useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { proctoringService, type ProctoringEvent } from '../../services/proctoring';
export default function AlertLog({ attemptId }: { attemptId: string }) {
  const [events, setEvents] = useState<ProctoringEvent[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => proctoringService.events(attemptId).then((items) => { if (active) setEvents(items); }).catch((error) => console.error(error));
    void load(); const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attemptId]);
  return <section className="content-card alert-log"><div className="section-heading"><div><h2>Monitoring events</h2><p>Events recorded for this examination attempt.</p></div><span className="status-pill status-blue">{events.length} events</span></div>
    {events.length ? <div className="event-list">{events.map((event) => <div className="event-row" key={event.id}><span className={`event-icon event-${event.severity.toLowerCase()}`}>{event.severity === 'INFO' ? <Info size={17} /> : <AlertTriangle size={17} />}</span><div><strong>{event.message}</strong><small>{event.eventType.replace(/_/g, ' ')} · {new Date(event.occurredAt).toLocaleTimeString()}</small></div><span className="event-severity">{event.severity}</span></div>)}</div> : <div className="empty-state">No proctoring events have been recorded.</div>}
  </section>;
}
