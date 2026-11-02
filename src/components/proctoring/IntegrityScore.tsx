import { ShieldCheck } from 'lucide-react';
import type { ProctoringEvent } from '../../services/proctoring';
export default function IntegrityScore({ events }: { events: ProctoringEvent[] }) {
  const deductions = events.reduce((total, event) => total + (event.severity === 'CRITICAL' ? 12 : event.severity === 'HIGH' ? 8 : event.severity === 'WARNING' ? 3 : 0), 0);
  const indicator = Math.max(0, 100 - deductions);
  const label = indicator >= 85 ? 'Low alert activity' : indicator >= 60 ? 'Review recommended' : 'Immediate review recommended';
  return <div className="integrity-card"><div className="integrity-ring" style={{ ['--score' as string]: `${indicator}%` }}><strong>{indicator}</strong><small>/100</small></div><div><span className="section-kicker"><ShieldCheck size={15} /> MONITORING INDICATOR</span><h3>{label}</h3><p>Event-weighted indicator for lecturer review. It is not proof of misconduct or an automated exam result.</p></div></div>;
}
