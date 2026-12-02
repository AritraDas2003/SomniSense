import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Link, useParams } from 'react-router-dom'
import { ErrorPanel, LoadingSkeleton } from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { CLASS_CONFIG } from '../../features/monitoring/monitoringConfig'
import { getSessionReport } from '../../services/reportService'

const WINDOW_ROWS_STEP = 200
// A minute bucket missing between two others is a gap in the data, drawn as a break in the line.
const GAP_AFTER_MS = 90_000

function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value))
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remaining = total % 60
  return `${hours ? `${hours}h ` : ''}${String(minutes).padStart(2, '0')}m ${String(remaining).padStart(2, '0')}s`
}

const formatNumber = (value, unit = '') => (value == null ? '—' : `${Number(value).toFixed(1)}${unit}`)

function classKeyOf(window) {
  return window.predictedClass || (window.predictionStatus === 'ERROR' ? 'ERROR' : 'REJECTED')
}

/** One point per minute that has a value; null points are added across gaps so the line breaks. */
function toSeries(buckets, averageKey, minKey, maxKey, countKey) {
  const points = []
  buckets.forEach((bucket, index) => {
    const timestamp = new Date(bucket.minute).getTime()
    const previous = buckets[index - 1]
    if (previous && timestamp - new Date(previous.minute).getTime() > GAP_AFTER_MS) {
      points.push({ timestamp: timestamp - 1, average: null, min: null, max: null })
    }
    points.push(bucket[countKey] > 0
      ? { timestamp, average: bucket[averageKey], min: bucket[minKey], max: bucket[maxKey] }
      : { timestamp, average: null, min: null, max: null })
  })
  return points
}

function timeTick(value) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(value)
}

function TrendChart({ title, unit, data, color, domain }) {
  const hasValues = data.some((point) => point.average != null)
  return (
    <section className="panel p-4 break-inside-avoid" aria-label={`${title} over the session`}>
      <h3 className="text-sm font-semibold text-foreground">{title} <span className="font-normal text-muted-foreground">({unit}, one-minute averages with minimum and maximum)</span></h3>
      {hasValues ? (
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
              <XAxis dataKey="timestamp" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={timeTick} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} tickLine={false} minTickGap={40} />
              <YAxis domain={domain} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} tickLine={false} axisLine={false} width={38} />
              <Tooltip
                labelFormatter={(value) => formatDateTime(value)}
                formatter={(value, name) => [value == null ? 'No reading' : `${Number(value).toFixed(1)} ${unit}`, name]}
              />
              <Line type="monotone" dataKey="max" name="Maximum" stroke={color} strokeOpacity={0.35} strokeWidth={1} dot={false} isAnimationActive={false} connectNulls={false} />
              <Line type="monotone" dataKey="min" name="Minimum" stroke={color} strokeOpacity={0.35} strokeWidth={1} dot={false} isAnimationActive={false} connectNulls={false} />
              <Line type="monotone" dataKey="average" name="Average" stroke={color} strokeWidth={2.2} dot={false} isAnimationActive={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No {title} readings were stored for this session.</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Minutes without readings stay as gaps; missing values are never drawn as zero.</p>
    </section>
  )
}

function Field({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">{children ?? '—'}</dd>
    </div>
  )
}

function downloadJson(report) {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${report.session.sessionCode}-report.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function SessionReportPage() {
  const { sessionId } = useParams()
  const requestController = useRef(null)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [visibleRows, setVisibleRows] = useState(WINDOW_ROWS_STEP)

  const load = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setLoadError('')
    setReport(null)
    try {
      const response = await getSessionReport(sessionId, { signal: controller.signal })
      if (!controller.signal.aborted) setReport(response)
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setLoadError(error?.message || 'The report could not be loaded.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [sessionId])

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [load])

  const spo2Series = useMemo(() => (report
    ? toSeries(report.readingSeries, 'spo2Average', 'spo2Min', 'spo2Max', 'spo2Count') : []), [report])
  const heartRateSeries = useMemo(() => (report
    ? toSeries(report.readingSeries, 'heartRateAverage', 'heartRateMin', 'heartRateMax', 'heartRateCount') : []), [report])

  // The screen shows the first rows only; a printout must contain every window.
  function printReport() {
    setVisibleRows(Number.MAX_SAFE_INTEGER)
    window.setTimeout(() => window.print(), 200)
  }

  if (loading) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="SESSION REPORT" title="Preparing report" description="Gathering every stored reading and model window for this session." />
        <LoadingSkeleton rows={6} className="panel p-5" />
      </div>
    )
  }

  if (loadError || !report) {
    return (
      <div className="page-stack">
        <ErrorPanel title="Report unavailable" message={loadError || 'The report was not returned.'} onRetry={load} retryLabel="Try again" />
        <Link className="text-link" to="/sessions"><ArrowLeft size={15} /> Back to history</Link>
      </div>
    )
  }

  const { session, patient, device, simulation, readings, predictionSummary: summary, predictions } = report
  const missingSpo2 = readings.totalReadings - readings.spo2Readings
  const missingHeartRate = readings.totalReadings - readings.heartRateReadings
  const orderedWindows = predictions
  const shownWindows = orderedWindows.slice(0, visibleRows)

  return (
    <div className="page-stack report-page">
      <PageHeader
        eyebrow="SESSION REPORT"
        title={session.sessionCode}
        description={`Complete record generated ${formatDateTime(report.generatedAt)}. ${patient.patientCode} · ${device.deviceCode}`}
        actions={(
          <div className="report-no-print flex flex-wrap gap-2">
            <Link className="button button-outline" to={`/sessions/${encodeURIComponent(session.id)}`}><ArrowLeft size={15} /> Session</Link>
            <button type="button" className="button button-outline" onClick={() => downloadJson(report)}><Download size={15} /> Download JSON</button>
            <button type="button" className="button button-primary" onClick={printReport}><Printer size={15} /> Print / Save as PDF</button>
          </div>
        )}
      />

      <div className="info-banner" role="note">
        <div><strong>Model output only. This is not a diagnosis.</strong><span>{report.disclaimer}</span></div>
      </div>

      <section className="panel p-5 break-inside-avoid" aria-labelledby="report-overview">
        <h2 id="report-overview" className="mb-4 text-base font-semibold text-foreground">Session, patient and device</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Session status"><StatusBadge status={session.status} /></Field>
          <Field label="Source"><SourceBadge sourceType={session.sourceType} /></Field>
          <Field label="Started">{formatDateTime(session.startedAt)}</Field>
          <Field label="Ended">{formatDateTime(session.endedAt)}</Field>
          <Field label="Duration">{formatDuration(session.durationSeconds)}</Field>
          <Field label="Patient">{patient.patientCode} · {patient.alias || patient.fullName}</Field>
          <Field label="Device">{device.deviceCode}</Field>
          <Field label="Device model">{device.modelName}</Field>
          {simulation && (
            <>
              <Field label="Simulator scenario">{simulation.scenarioId}</Field>
              <Field label="Simulator seed">{String(simulation.seed)}</Field>
              <Field label="Cadence / playback">{`${simulation.cadenceHz} Hz · x${simulation.playbackSpeed}`}</Field>
              <Field label="Quality preset">{simulation.qualityPreset}</Field>
            </>
          )}
        </dl>
      </section>

      <section className="panel p-5 break-inside-avoid" aria-labelledby="report-readings">
        <h2 id="report-readings" className="mb-4 text-base font-semibold text-foreground">Stored readings</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Total readings">{readings.totalReadings}</Field>
          <Field label="First reading">{formatDateTime(readings.firstMeasuredAt)}</Field>
          <Field label="Last reading">{formatDateTime(readings.lastMeasuredAt)}</Field>
          <Field label="Chart points">{`${report.readingSeries.length} one-minute buckets${report.readingSeriesTruncated ? ' (truncated)' : ''}`}</Field>
          <Field label="SpO₂ readings">{`${readings.spo2Readings} (${missingSpo2} missing)`}</Field>
          <Field label="SpO₂ min / avg / max">{readings.spo2 ? `${formatNumber(readings.spo2.min)} / ${formatNumber(readings.spo2.average)} / ${formatNumber(readings.spo2.max)} %` : '—'}</Field>
          <Field label="Heart-rate readings">{`${readings.heartRateReadings} (${missingHeartRate} missing)`}</Field>
          <Field label="Heart rate min / avg / max">{readings.heartRate ? `${formatNumber(readings.heartRate.min)} / ${formatNumber(readings.heartRate.average)} / ${formatNumber(readings.heartRate.max)} bpm` : '—'}</Field>
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <TrendChart title="SpO₂" unit="%" data={spo2Series} color="var(--success)" domain={[80, 100]} />
        <TrendChart title="Heart rate" unit="bpm" data={heartRateSeries} color="var(--danger)" domain={['dataMin - 5', 'dataMax + 5']} />
      </div>

      <section className="panel p-5 break-inside-avoid" aria-labelledby="report-model">
        <h2 id="report-model" className="mb-1 text-base font-semibold text-foreground">Model windows</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Each window is 60 seconds and windows overlap, so these are counts of <strong>windows</strong>, not events. No clinical index is calculated from them.
        </p>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Total windows">{summary.totalWindows}</Field>
          <Field label="Model version">{summary.modelVersions.join(', ') || '—'}</Field>
          <Field label="First window starts">{formatDateTime(summary.firstWindowStart)}</Field>
          <Field label="Last window ends">{formatDateTime(summary.lastWindowEnd)}</Field>
          {Object.entries(summary.byStatus).map(([name, count]) => (
            <Field key={name} label={`Status: ${name.replaceAll('_', ' ').toLowerCase()}`}>{count}</Field>
          ))}
          {Object.entries(summary.byClass).map(([name, count]) => (
            <Field key={name} label={`Class: ${CLASS_CONFIG[name]?.label || name}`}>{count}</Field>
          ))}
          <Field label="Flagged, not yet reviewed">{summary.reviewPending}</Field>
          <Field label="Flagged and reviewed">{summary.reviewed}</Field>
        </dl>

        {orderedWindows.length > 0 && (
          <div className="mt-5" role="img" aria-label="Timeline of model windows in order">
            <div className="flex h-5 w-full overflow-hidden rounded border border-border">
              {orderedWindows.map((window) => (
                <span
                  key={window.id}
                  className="h-full min-w-px flex-1"
                  style={{ background: CLASS_CONFIG[classKeyOf(window)].color }}
                  title={`${formatDateTime(window.windowEnd)} · ${CLASS_CONFIG[classKeyOf(window)].label}`}
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {Object.entries(CLASS_CONFIG).map(([key, config]) => (
                <span key={key} className="inline-flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm" style={{ background: config.color }} />{config.label}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="panel overflow-hidden" aria-labelledby="report-windows">
        <h2 id="report-windows" className="px-5 pt-5 text-base font-semibold text-foreground">Window list</h2>
        {orderedWindows.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No model windows were recorded for this session.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="mt-3 w-full min-w-[820px] text-left text-sm">
                <thead className="border-y border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Window ends</th>
                    <th className="px-4 py-2 font-medium">Model output</th>
                    <th className="px-4 py-2 font-medium">Score</th>
                    <th className="px-4 py-2 font-medium">Input quality</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Review</th>
                  </tr>
                </thead>
                <tbody>
                  {shownWindows.map((window) => (
                    <tr key={window.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2">{formatDateTime(window.windowEnd)}</td>
                      <td className="px-4 py-2">{CLASS_CONFIG[classKeyOf(window)].label}</td>
                      <td className="px-4 py-2">{window.confidenceScore == null ? '—' : `${(Number(window.confidenceScore) * 100).toFixed(1)}%`}</td>
                      <td className="px-4 py-2">{window.inputQualityStatus || '—'}</td>
                      <td className="px-4 py-2"><StatusBadge status={window.predictionStatus} /></td>
                      <td className="px-4 py-2">
                        {window.reviewStatus === 'REVIEWED'
                          ? `Reviewed by ${window.reviewedBy?.username || 'unknown'} · ${formatDateTime(window.reviewedAt)}${window.reviewNote ? ` · ${window.reviewNote}` : ''}`
                          : window.reviewStatus === 'PENDING' ? 'Needs review' : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="report-no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm text-muted-foreground">
              <span>Showing {shownWindows.length} of {orderedWindows.length} windows{report.predictionsTruncated ? ' (the server limit was reached)' : ''}</span>
              {shownWindows.length < orderedWindows.length && (
                <button type="button" className="button button-outline button-small" onClick={() => setVisibleRows((count) => count + WINDOW_ROWS_STEP)}>Show more windows</button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
