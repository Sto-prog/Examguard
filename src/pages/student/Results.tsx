import { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CalendarCheck2, Clock3, Eye, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { examService, type StudentResult } from '../../services/exams';

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function StudentResults() {
  const [results, setResults] = useState<StudentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'PUBLISHED' | 'PENDING'>('ALL');

  useEffect(() => {
    let active = true;
    examService.studentResults()
      .then((rows) => { if (active) setResults(rows); })
      .catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const published = results.filter((result) => result.resultPublished);
  const average = published.length
    ? published.reduce((sum, result) => sum + (result.percentage ?? 0), 0) / published.length
    : null;
  const visible = useMemo(() => results.filter((result) => {
    if (filter === 'PUBLISHED') return result.resultPublished;
    if (filter === 'PENDING') return !result.resultPublished;
    return true;
  }), [results, filter]);

  return <AppShell title="My results" subtitle="Your completed examinations, marking progress and published scores.">
    <section className="results-hero">
      <div className="results-hero-copy">
        <span className="section-kicker"><Award size={14} /> ACADEMIC PERFORMANCE</span>
        <h2>Your progress, clearly presented.</h2>
        <p>Scores appear once marking is complete. Written responses remain pending until your lecturer has reviewed them.</p>
      </div>
      <div className="results-hero-art" aria-hidden="true"><div className="results-ring"><Award size={42} /><span>RESULTS</span></div><i className="results-spark results-spark-one"/><i className="results-spark results-spark-two"/></div>
    </section>

    <div className="results-stats-grid">
      <article className="results-stat"><span className="results-stat-icon"><BookOpen size={19}/></span><small>Completed papers</small><strong>{results.length}</strong></article>
      <article className="results-stat"><span className="results-stat-icon results-stat-green"><CalendarCheck2 size={19}/></span><small>Published results</small><strong>{published.length}</strong></article>
      <article className="results-stat"><span className="results-stat-icon results-stat-amber"><Clock3 size={19}/></span><small>Awaiting marking</small><strong>{results.length - published.length}</strong></article>
      <article className="results-stat"><span className="results-stat-icon results-stat-violet"><TrendingUp size={19}/></span><small>Average percentage</small><strong>{average === null ? '—' : `${average.toFixed(1)}%`}</strong></article>
    </div>

    <section className="content-card results-list-card">
      <div className="section-heading results-section-heading"><div><h2>Examination history</h2><p>Each result is private to your student account.</p></div>
        <div className="results-filters" role="group" aria-label="Filter results">
          <button className={filter === 'ALL' ? 'is-active' : ''} onClick={() => setFilter('ALL')}>All</button>
          <button className={filter === 'PUBLISHED' ? 'is-active' : ''} onClick={() => setFilter('PUBLISHED')}>Published</button>
          <button className={filter === 'PENDING' ? 'is-active' : ''} onClick={() => setFilter('PENDING')}>Pending</button>
        </div>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <div className="results-loading"><span className="spinner"/> Loading your results…</div>
        : visible.length ? <div className="results-list">{visible.map((result) => <article className="result-row" key={result.attemptId}>
          <div className="result-course-mark"><BookOpen size={19}/></div>
          <div className="result-main"><strong>{result.examTitle}</strong><span>{result.unit.code} · {result.unit.name}</span><small>Submitted {dateLabel(result.submittedAt)}</small></div>
          <div className="result-outcome">
            {result.resultPublished ? <><strong>{Number(result.totalMarks ?? 0).toFixed(2)} <small>/ {Number(result.maximumMarks).toFixed(2)}</small></strong><span className="result-percentage">{result.percentage?.toFixed(1)}%</span></>
              : <><span className={`status-pill ${result.markingStatus === 'PENDING_MARKING' ? 'status-amber' : 'status-blue'}`}>{result.markingStatus === 'PENDING_MARKING' ? 'Awaiting marking' : 'Processing result'}</span><small>{result.pendingWrittenQuestions ? `${result.pendingWrittenQuestions} written question(s) left` : 'Your result is being prepared'}</small></>}
          </div>
          <span className={`result-status ${result.status === 'TERMINATED' ? 'result-status-ended' : ''}`}>{result.status === 'AUTO_SUBMITTED' ? 'Auto-submitted' : result.status === 'TERMINATED' ? 'Terminated' : result.status === 'UNDER_REVIEW' ? 'Under review' : 'Submitted'}</span>
          {result.resultPublished ? <Link className="small-button" to={`/student/results/${result.attemptId}/review`}><Eye size={14} /> Review script</Link> : <small>Review unlocks once marked</small>}
        </article>)}</div>
        : <div className="results-empty"><span><Award size={25}/></span><h3>{filter === 'ALL' ? 'No completed examinations yet' : `No ${filter.toLowerCase()} results`}</h3><p>When you submit an examination, its marking progress and final score will appear here.</p></div>}
    </section>
  </AppShell>;
}
