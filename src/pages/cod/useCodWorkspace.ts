import { useCallback, useEffect, useState } from 'react';
import {
  codService,
  type CODDashboardData,
  type CODPerformanceData,
  type LecturerVerdict,
  type UnitPerformanceTier,
} from '../../services/cod';

export function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

export function tierBadge(tier: UnitPerformanceTier): { label: string; className: string } {
  switch (tier) {
    case 'CRITICAL_INTERVENTION':
      return { label: 'Reassignment advised', className: 'status-pill status-red' };
    case 'NEEDS_REVIEW':
      return { label: 'Needs review', className: 'status-pill status-amber' };
    case 'EXCELLING':
      return { label: 'Excelling', className: 'status-pill status-green' };
    case 'SATISFACTORY':
      return { label: 'Satisfactory', className: 'status-pill status-blue' };
    case 'UNASSIGNED':
      return { label: 'Unassigned', className: 'status-pill status-red' };
    default:
      return { label: 'Awaiting exams', className: 'status-pill status-muted' };
  }
}

export function verdictBadge(verdict: LecturerVerdict): { label: string; className: string } {
  switch (verdict) {
    case 'REASSIGNMENT_RECOMMENDED':
      return { label: 'Action: Reassign unit(s)', className: 'status-pill status-red' };
    case 'COACHING_REQUIRED':
      return { label: 'Action: Academic review', className: 'status-pill status-amber' };
    case 'RETAIN_AND_RECOGNIZE':
      return { label: 'Retain & recognize', className: 'status-pill status-green' };
    case 'ON_TRACK':
      return { label: 'On track', className: 'status-pill status-blue' };
    default:
      return { label: 'No graded exams yet', className: 'status-pill status-muted' };
  }
}

export function useCodWorkspace() {
  const [data, setData] = useState<CODDashboardData | null>(null);
  const [perf, setPerf] = useState<CODPerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [dashboardResult, performanceResult] = await Promise.all([
        codService.dashboard(),
        codService.performance(),
      ]);
      setData(dashboardResult);
      setPerf(performanceResult);
      setError('');
      return { dashboardResult, performanceResult };
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, perf, loading, error, setError, refresh };
}
