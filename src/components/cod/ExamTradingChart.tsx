import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart2,
  BarChart3,
  Clock,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { GradeDistribution, UnitPerformanceTier } from '../../services/cod';

export interface LecturerComparisonSeriesItem {
  id: string;
  lecturerId: string | null;
  lecturerName: string;
  staffNumber: string;
  roleTag: string;
  programmeLabel: string;
  passRate: number | null;
  meanScore: number | null;
  gradedAttempts: number;
  enrolledStudents: number;
  pendingMarking: number;
  turnaroundHours: number | null;
  alertRate: number;
  statusTier: UnitPerformanceTier;
  gradeDistribution: GradeDistribution;
  isPrimaryOffering?: boolean;
}

interface ExamTradingChartProps {
  unitCode: string;
  unitName: string;
  programmeName: string;
  passMarkPercent: number;
  schoolMeanScore: number | null;
  schoolPassRate: number | null;
  series: LecturerComparisonSeriesItem[];
  selectedLecturerId: string | null;
  onSelectLecturer: (item: LecturerComparisonSeriesItem) => void;
}

type ChartMode = 'BENCHMARK' | 'TREND' | 'GRADES';
type MetricMode = 'PASS_RATE' | 'MEAN_SCORE';

function clampPct(val: number): number {
  return Math.max(0, Math.min(100, val));
}

export default function ExamTradingChart({
  unitCode,
  unitName,
  programmeName,
  passMarkPercent,
  schoolMeanScore,
  schoolPassRate,
  series,
  selectedLecturerId,
  onSelectLecturer,
}: ExamTradingChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('BENCHMARK');
  const [metricMode, setMetricMode] = useState<MetricMode>('PASS_RATE');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const baseline = useMemo(() => {
    if (metricMode === 'PASS_RATE') {
      return schoolPassRate ?? passMarkPercent;
    }
    return schoolMeanScore ?? passMarkPercent;
  }, [metricMode, schoolPassRate, schoolMeanScore, passMarkPercent]);

  const bars = useMemo(() => {
    const assessedOnly = series.filter(
      (s) => s.gradedAttempts > 0 && (s.passRate !== null || s.meanScore !== null),
    );
    const runningAssessed: number[] = [];

    return series.map((item) => {
      const rawMetric =
        metricMode === 'PASS_RATE'
          ? (item.passRate ?? item.meanScore)
          : (item.meanScore ?? item.passRate);

      const hasData = item.gradedAttempts > 0 && rawMetric !== null;
      const value = hasData ? clampPct(rawMetric) : 0;

      if (hasData) {
        runningAssessed.push(value);
      }

      const totalGrades =
        item.gradeDistribution.distinction +
        item.gradeDistribution.credit +
        item.gradeDistribution.pass +
        item.gradeDistribution.barePass +
        item.gradeDistribution.fail;

      const topSpread =
        hasData && totalGrades > 0
          ? ((item.gradeDistribution.distinction * 20 + item.gradeDistribution.credit * 10) /
              totalGrades)
          : 0;
      const lowSpread =
        hasData && totalGrades > 0
          ? ((item.gradeDistribution.fail * 20 + item.gradeDistribution.barePass * 10) /
              totalGrades)
          : 0;

      const high = hasData ? clampPct(value + topSpread) : 0;
      const low = hasData ? clampPct(value - lowSpread) : 0;
      const meetsBenchmark = hasData && value >= baseline;

      const avgSoFar =
        runningAssessed.length > 0
          ? runningAssessed.reduce((sum, v) => sum + v, 0) / runningAssessed.length
          : assessedOnly.length > 0
            ? baseline
            : passMarkPercent;

      return {
        ...item,
        hasData,
        value,
        high,
        low,
        avgLine: clampPct(avgSoFar),
        meetsBenchmark,
        deltaFromBenchmark: hasData ? value - baseline : null,
      };
    });
  }, [series, metricMode, baseline, passMarkPercent]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx < bars.length
      ? hoveredIdx
      : Math.max(
          0,
          bars.findIndex((b) => b.id === selectedLecturerId || b.isPrimaryOffering),
        );

  const activeBar = bars[activeIdx] ?? bars[0] ?? null;

  // SVG coordinate space
  const width = 880;
  const height = 340;
  const padLeft = 24;
  const padRight = 76;
  const padTop = 24;
  const mainBottom = 235;
  const volTop = 252;
  const volBottom = 304;
  const plotWidth = width - padLeft - padRight;
  const mainHeight = mainBottom - padTop;
  const volHeight = volBottom - volTop;

  const yForPct = (pct: number) => padTop + ((100 - clampPct(pct)) / 100) * mainHeight;
  const maxScripts = Math.max(
    1,
    ...bars.map((b) => Math.max(b.gradedAttempts, b.enrolledStudents, 1)),
  );
  const slotWidth = plotWidth / Math.max(1, bars.length);

  const assessedPoints = bars
    .map((b, idx) => ({ b, idx }))
    .filter(({ b }) => b.hasData);

  const primaryTrendPolyline = assessedPoints
    .map(({ b, idx }) => {
      const cx = padLeft + slotWidth * idx + slotWidth / 2;
      const cy = yForPct(b.value);
      return `${cx},${cy}`;
    })
    .join(' ');

  const meanTrendPolyline = assessedPoints
    .map(({ b, idx }) => {
      const cx = padLeft + slotWidth * idx + slotWidth / 2;
      const cy = yForPct(b.meanScore ?? b.value);
      return `${cx},${cy}`;
    })
    .join(' ');

  const trendAreaPath =
    assessedPoints.length > 1
      ? `M ${padLeft + slotWidth * assessedPoints[0].idx + slotWidth / 2},${mainBottom} ` +
        assessedPoints
          .map(
            ({ b, idx }) =>
              `L ${padLeft + slotWidth * idx + slotWidth / 2},${yForPct(b.value)}`,
          )
          .join(' ') +
        ` L ${
          padLeft +
          slotWidth * assessedPoints[assessedPoints.length - 1].idx +
          slotWidth / 2
        },${mainBottom} Z`
      : '';

  const gradeRows = useMemo(() => {
    const target = activeBar?.gradeDistribution ?? {
      distinction: 0,
      credit: 0,
      pass: 0,
      barePass: 0,
      fail: 0,
    };
    const rows = [
      {
        key: 'distinction',
        label: 'A · Distinction (70–100%)',
        count: target.distinction,
        tone: 'bull',
      },
      { key: 'credit', label: 'B · Credit (60–69%)', count: target.credit, tone: 'bull' },
      { key: 'pass', label: 'C · Pass (50–59%)', count: target.pass, tone: 'neutral' },
      { key: 'barePass', label: 'D · Bare Pass (40–49%)', count: target.barePass, tone: 'warn' },
      { key: 'fail', label: 'E/F · Fail (<40%)', count: target.fail, tone: 'bear' },
    ];
    const total = Math.max(1, rows.reduce((sum, r) => sum + r.count, 0));
    const maxRow = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => ({
      ...r,
      pctOfCohort: (r.count / total) * 100,
      barWidthPct: (r.count / maxRow) * 100,
    }));
  }, [activeBar]);

  return (
    <div className="eg-trading-terminal">
      {/* Top Unit & Programme Header */}
      <div className="eg-trading-topbar">
        <div className="eg-trading-symbol">
          <div className="eg-trading-pair">
            <span className="eg-trading-ticker">{unitCode}</span>
            <span className="eg-trading-exchange">{programmeName}</span>
          </div>
          <div className="eg-trading-title">{unitName}</div>
        </div>

        <div className="eg-trading-controls">
          <div className="eg-trading-seg" role="group" aria-label="Performance metric">
            <button
              type="button"
              className={metricMode === 'PASS_RATE' ? 'is-active' : ''}
              onClick={() => setMetricMode('PASS_RATE')}
            >
              Pass Rate %
            </button>
            <button
              type="button"
              className={metricMode === 'MEAN_SCORE' ? 'is-active' : ''}
              onClick={() => setMetricMode('MEAN_SCORE')}
            >
              Mean Score %
            </button>
          </div>

          <div className="eg-trading-seg" role="group" aria-label="Chart view">
            <button
              type="button"
              className={chartMode === 'BENCHMARK' ? 'is-active' : ''}
              onClick={() => setChartMode('BENCHMARK')}
              title="Compare lecturer pass rates and mean scores"
            >
              <BarChart3 size={14} /> Benchmark Bars
            </button>
            <button
              type="button"
              className={chartMode === 'TREND' ? 'is-active' : ''}
              onClick={() => setChartMode('TREND')}
              title="Pass rate vs. mean score comparison curve"
            >
              <Activity size={14} /> Score Trend
            </button>
            <button
              type="button"
              className={chartMode === 'GRADES' ? 'is-active' : ''}
              onClick={() => setChartMode('GRADES')}
              title="Student grade distribution (A to E/F)"
            >
              <BarChart2 size={14} /> Grade Breakdown
            </button>
          </div>
        </div>
      </div>

      {/* Selected Cohort / Lecturer Academic Readout */}
      {activeBar && (
        <div className="eg-trading-ohlc-strip">
          <div className="eg-ohlc-entity">
            <strong>{activeBar.lecturerName}</strong>
            <span>{activeBar.roleTag}</span>
          </div>
          <div className="eg-ohlc-metrics">
            <span>
              Pass Rate:{' '}
              {activeBar.hasData && activeBar.passRate !== null ? (
                <b className={activeBar.meetsBenchmark ? 'txt-bull' : 'txt-bear'}>
                  {activeBar.passRate.toFixed(1)}%
                </b>
              ) : (
                <b>Not yet graded</b>
              )}
            </span>
            <span>
              Mean Score:{' '}
              {activeBar.hasData && activeBar.meanScore !== null ? (
                <b>{activeBar.meanScore.toFixed(1)}%</b>
              ) : (
                <b>—</b>
              )}
            </span>
            <span>
              vs. School Avg:{' '}
              {activeBar.deltaFromBenchmark !== null ? (
                <b className={activeBar.deltaFromBenchmark >= 0 ? 'txt-bull' : 'txt-bear'}>
                  {activeBar.deltaFromBenchmark >= 0 ? '+' : ''}
                  {activeBar.deltaFromBenchmark.toFixed(1)}%
                </b>
              ) : (
                <b>—</b>
              )}
            </span>
            <span>
              Scripts Graded:{' '}
              <b>
                {activeBar.gradedAttempts}
                {activeBar.enrolledStudents > 0 ? ` / ${activeBar.enrolledStudents}` : ''}
              </b>
            </span>
          </div>
        </div>
      )}

      {/* Main Chart Viewport */}
      {chartMode === 'GRADES' ? (
        <div className="eg-depth-book">
          <div className="eg-depth-header">
            <span>GRADE DISTRIBUTION — {activeBar?.lecturerName ?? unitCode}</span>
            <span>{activeBar?.gradedAttempts ?? 0} GRADED SCRIPT(S)</span>
          </div>
          {activeBar && activeBar.gradedAttempts > 0 ? (
            <div className="eg-depth-rows">
              {gradeRows.map((row) => (
                <div className="eg-depth-row" key={row.key}>
                  <div className="eg-depth-label">{row.label}</div>
                  <div className="eg-depth-track">
                    <div
                      className={`eg-depth-fill tone-${row.tone}`}
                      style={{
                        width: `${Math.max(row.count > 0 ? 4 : 0, row.barWidthPct)}%`,
                      }}
                    />
                  </div>
                  <div className="eg-depth-val">
                    <strong>{row.count}</strong>
                    <small>({row.pctOfCohort.toFixed(1)}%)</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="eg-ungraded-panel">
              <Clock size={18} />
              <div>
                <strong>No graded examination scripts yet</strong>
                <p>
                  Grade distribution bars (A–E/F) will appear automatically once exam marks are submitted and graded for this cohort.
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="eg-trading-canvas-wrap">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="eg-trading-svg"
            role="img"
            aria-label={`Academic performance comparison chart for ${unitCode}`}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="egBlueArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Percentage Grid Lines */}
            {[0, 25, 50, 75, 100].map((pct) => {
              const y = yForPct(pct);
              return (
                <g key={pct}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    className="eg-grid-line"
                  />
                  <text x={width - padRight + 8} y={y + 4} className="eg-axis-text">
                    {pct}%
                  </text>
                </g>
              );
            })}

            {/* Scripts Volume Separator Line */}
            <line
              x1={padLeft}
              y1={volTop - 6}
              x2={width - padRight}
              y2={volTop - 6}
              className="eg-grid-line"
            />
            <text x={width - padRight + 8} y={volTop + 10} className="eg-axis-subtext">
              SCRIPTS
            </text>

            {/* Department Pass Mark Threshold Line */}
            <g>
              <line
                x1={padLeft}
                y1={yForPct(passMarkPercent)}
                x2={width - padRight}
                y2={yForPct(passMarkPercent)}
                className="eg-passmark-line"
              />
              <rect
                x={width - padRight + 4}
                y={yForPct(passMarkPercent) - 9}
                width={66}
                height={18}
                rx={4}
                className="eg-passmark-tag"
              />
              <text
                x={width - padRight + 37}
                y={yForPct(passMarkPercent) + 3}
                textAnchor="middle"
                className="eg-passmark-tag-text"
              >
                PASS {passMarkPercent}%
              </text>
            </g>

            {/* School Benchmark Line */}
            <line
              x1={padLeft}
              y1={yForPct(baseline)}
              x2={width - padRight}
              y2={yForPct(baseline)}
              className="eg-benchmark-line"
            />

            {/* Score Trend Mode */}
            {chartMode === 'TREND' && assessedPoints.length > 0 && (
              <>
                {trendAreaPath && <path d={trendAreaPath} fill="url(#egBlueArea)" />}
                {assessedPoints.length > 1 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={primaryTrendPolyline}
                    />
                    <polyline
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={meanTrendPolyline}
                    />
                  </>
                )}
              </>
            )}

            {/* Active Horizontal Reference Line (only when selected offering has graded marks) */}
            {activeBar && activeBar.hasData && (
              <g>
                <line
                  x1={padLeft + slotWidth * activeIdx + slotWidth / 2}
                  y1={padTop}
                  x2={padLeft + slotWidth * activeIdx + slotWidth / 2}
                  y2={volBottom}
                  className="eg-crosshair-line"
                />
                <line
                  x1={padLeft}
                  y1={yForPct(activeBar.value)}
                  x2={width - padRight}
                  y2={yForPct(activeBar.value)}
                  className="eg-crosshair-line"
                />
                <rect
                  x={width - padRight + 4}
                  y={yForPct(activeBar.value) - 9}
                  width={66}
                  height={18}
                  rx={4}
                  fill={activeBar.meetsBenchmark ? '#059669' : '#dc2626'}
                />
                <text
                  x={width - padRight + 37}
                  y={yForPct(activeBar.value) + 3}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10"
                  fontWeight="700"
                >
                  {activeBar.value.toFixed(1)}%
                </text>
              </g>
            )}

            {/* Benchmark Bars, Score Range Whiskers & Script Volume Bars */}
            {bars.map((b, idx) => {
              const cx = padLeft + slotWidth * idx + slotWidth / 2;
              const barW = Math.min(44, Math.max(18, slotWidth * 0.38));
              const yVal = yForPct(b.value);
              const yHigh = yForPct(b.high);
              const yLow = yForPct(b.low);
              const barHeight = Math.max(6, mainBottom - yVal);
              const volUnits = Math.max(b.gradedAttempts, b.enrolledStudents > 0 ? 1 : 0);
              const vBarH = Math.max(3, (volUnits / maxScripts) * volHeight);
              const isSelected = idx === activeIdx;
              const color = !b.hasData ? '#64748b' : b.meetsBenchmark ? '#10b981' : '#ef4444';

              const shortName =
                b.lecturerName.length > 16
                  ? `${b.lecturerName.slice(0, 15)}…`
                  : b.lecturerName;

              return (
                <g
                  key={b.id}
                  className="eg-candle-slot"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => onSelectLecturer(b)}
                >
                  {/* Hover hit area */}
                  <rect
                    x={padLeft + slotWidth * idx}
                    y={padTop}
                    width={slotWidth}
                    height={height - padTop}
                    fill={isSelected ? 'rgba(56, 189, 248, 0.06)' : 'transparent'}
                  />

                  {!b.hasData ? (
                    <>
                      {/* Honest placeholder for ungraded / unassessed cohorts */}
                      <rect
                        x={cx - barW / 2}
                        y={mainBottom - 34}
                        width={barW}
                        height={34}
                        rx={5}
                        fill="rgba(100, 116, 139, 0.14)"
                        stroke={isSelected ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'}
                        strokeDasharray="3 3"
                        strokeWidth={1.2}
                      />
                      <text
                        x={cx}
                        y={mainBottom - 40}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="9.5"
                        fontWeight="600"
                      >
                        Ungraded
                      </text>
                    </>
                  ) : chartMode === 'BENCHMARK' ? (
                    <>
                      {/* Grade-bracket spread whisker */}
                      <line
                        x1={cx}
                        y1={yHigh}
                        x2={cx}
                        y2={yLow}
                        stroke={color}
                        strokeWidth={isSelected ? 2.4 : 1.8}
                        strokeOpacity={0.75}
                      />
                      {/* Primary Metric Column Bar */}
                      <rect
                        x={cx - barW / 2}
                        y={yVal}
                        width={barW}
                        height={barHeight}
                        rx={5}
                        fill={color}
                        fillOpacity={isSelected ? 0.92 : 0.72}
                        stroke={isSelected ? '#ffffff' : color}
                        strokeWidth={isSelected ? 1.5 : 0}
                      />
                      <text
                        x={cx}
                        y={Math.max(padTop + 11, yVal - 6)}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="10"
                        fontWeight="700"
                      >
                        {b.value.toFixed(0)}%
                      </text>
                    </>
                  ) : (
                    <>
                      <circle
                        cx={cx}
                        cy={yVal}
                        r={isSelected ? 6.5 : 4.8}
                        fill={color}
                        stroke="#0f172a"
                        strokeWidth={2}
                      />
                    </>
                  )}

                  {/* Script Count Bar */}
                  <rect
                    x={cx - barW / 2}
                    y={volBottom - vBarH}
                    width={barW}
                    height={vBarH}
                    rx={2}
                    fill={color}
                    fillOpacity={b.hasData ? (isSelected ? 0.85 : 0.45) : 0.25}
                  />

                  {/* X-Axis Lecturer Label */}
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={`eg-xaxis-text ${isSelected ? 'is-selected' : ''}`}
                  >
                    {shortName}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="eg-trading-legend">
            <span>
              <i className="leg-dot bull" /> Meets / Exceeds School Benchmark (≥{baseline.toFixed(1)}%)
            </span>
            <span>
              <i className="leg-dot bear" /> Below School Benchmark (&lt;{baseline.toFixed(1)}%)
            </span>
            <span>
              <i className="leg-dot ungraded" /> Not Yet Graded
            </span>
            <span>
              <i className="leg-line pass" /> Department Pass Mark ({passMarkPercent}%)
            </span>
            <span className="eg-legend-hint">
              {activeBar && activeBar.deltaFromBenchmark !== null && activeBar.deltaFromBenchmark >= 0 ? (
                <>
                  <TrendingUp size={13} /> Click any bar to inspect lecturer breakdown
                </>
              ) : (
                <>
                  <TrendingDown size={13} /> Click any bar to inspect lecturer breakdown
                </>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
