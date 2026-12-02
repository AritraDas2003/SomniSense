import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  ChevronRight,
  Clock3,
  HeartPulse,
  Info,
  Play,
  Radio,
  RefreshCw,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { cancelSession, endSession, startSession } from '../../services/patientService'
import { reviewPrediction } from '../../services/reviewService'
import MonitoringInfoSheet from './components/MonitoringInfoSheet'
import {
  ClassDistribution,
  ClassificationTimeline,
  DataAvailabilityTimeline,
  SynchronizedTrends,
} from './components/MonitoringCharts'
import PredictionDetails from './components/PredictionDetails'
import SimulatorControls from './components/SimulatorControls'
import { CLASS_CONFIG, POLL_INTERVAL_MS, STALE_AFTER_MS, TIME_RANGES } from './monitoringConfig'
import { useLiveMonitoring } from './useLiveMonitoring'
import './monitoring.css'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'trends', label: 'Trends & Signals' },
  { id: 'ai', label: 'AI Analysis' },
  { id: 'session', label: 'Session & Device' },
]

const timeLabel = (timestamp) => (timestamp == null
  ? '—'
  : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(timestamp))
const dateTimeLabel = (value) => (value ? new Date(value).toLocaleString() : '—')
const localInputTime = (timestamp) => {
  const date = new Date(timestamp)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}
const durationLabel = (milliseconds) => {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000))
  const hours = Math.floor(totalSeconds / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60
  return `${hours ? `${hours}h ` : ''}${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
}
const timeSince = (timestamp, now) => {
  if (timestamp == null) return '—'
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`
}

const connectivityTone = (status) => (status === 'CONNECTED' ? 'success' : status === 'UNKNOWN' ? 'muted' : 'warning')
const freshnessTone = (freshness) => (freshness === 'FRESH' ? 'success' : freshness === 'STALE' ? 'warning' : 'muted')

function StatusPill({ children, tone = 'neutral', dot = false }) {
  return <span className={`monitor-status-pill tone-${tone}`}>{dot && <i />}{children}</span>
}

function MonitorHeader({ patient, device, session, elapsed, lastReading, freshness, dataMode, canControl, busyAction, refreshing, onRefresh, onOpen, onStart, onEnd, onCancel }) {
  const initials = patient.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  const active = session.status === 'ACTIVE'
  const sourceNote = dataMode === 'MOCK'
    ? 'DEMO DATA · MOCK MODE'
    : patient.sourceType === 'SIMULATED' ? 'SIMULATED SOURCE · LIVE FEED' : 'PHYSICAL SOURCE · LIVE FEED'
  return (
    <header className="monitor-patient-header">
      <div className="monitor-header-topline">
        <Link to="/patients" className="monitor-back-link"><ArrowLeft size={15} /> Patient list</Link>
        <span className="monitor-demo-note"><span /> {sourceNote}</span>
      </div>
      <div className="monitor-patient-identity">
        <div className="monitor-patient-avatar">{initials}</div>
        <div className="monitor-patient-primary">
          <div className="monitor-name-line">
            <button type="button" className="monitor-patient-name" onClick={() => onOpen('patient')}>{patient.name}</button>
            <button type="button" className="monitor-info-trigger" aria-label="Open patient information" onClick={() => onOpen('patient')}><Info size={15} /></button>
            <span className="monitor-patient-meta">{patient.code} <i /> {patient.age == null ? 'Age —' : `${patient.age} yrs`} <i /> {patient.sex || 'Sex —'}</span>
          </div>
          <div className="monitor-badges">
            <StatusPill tone={patient.status === 'ACTIVE' ? 'success' : 'muted'} dot>{patient.status}</StatusPill>
            <StatusPill tone={active ? 'success' : 'muted'} dot>{session.status || 'NOT MONITORING'}</StatusPill>
            <StatusPill tone="info">{patient.sourceType}</StatusPill>
            {device.code && <StatusPill tone={connectivityTone(device.connectivity)} dot>{device.connectivity}</StatusPill>}
            <StatusPill tone={freshnessTone(freshness)} dot>{freshness}</StatusPill>
          </div>
        </div>
        <div className="monitor-session-summary">
          <span className="monitor-eyebrow">{active ? 'CURRENT SESSION' : 'LAST SESSION'}</span>
          <strong>{session.code || 'No session'}</strong>
          <span><Clock3 size={13} /> {elapsed ? `${elapsed} elapsed` : '—'}</span>
        </div>
      </div>
      <div className="monitor-context-row">
        <div><Radio size={14} /><span>Device</span><strong>{device.code || 'Not assigned'}</strong><i className="monitor-context-divider" /><span>Last received</span><strong>{timeLabel(lastReading?.receivedAt)}</strong></div>
        <div className="monitor-header-actions">
          <Button type="button" variant="outline" size="sm" aria-label="Refresh monitoring data" disabled={refreshing} onClick={onRefresh}>
            <RefreshCw className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('patient')}><UserRound /> Patient info</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('medical')}><HeartPulse /> Medical</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('device')}><Radio /> Device</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('session')}><CalendarClock /> Session</Button>
          {!device.assigned && (
            <Link className="text-link" to={`/devices?patientId=${encodeURIComponent(patient.id)}`}>Assign device <ChevronRight size={14} /></Link>
          )}
          {canControl && !active && device.assigned && patient.status === 'ACTIVE' && (
            <Button type="button" size="sm" disabled={Boolean(busyAction)} onClick={onStart}><Play /> {busyAction === 'Start monitoring session' ? 'Starting...' : 'Start monitoring session'}</Button>
          )}
          {canControl && active && <Button type="button" variant="ghost" size="sm" disabled={Boolean(busyAction)} onClick={onCancel}>Cancel session</Button>}
          {canControl && active && <Button type="button" variant="destructive" size="sm" disabled={Boolean(busyAction)} onClick={onEnd}>End monitoring</Button>}
        </div>
      </div>
    </header>
  )
}

function VitalCard({ title, value, unit, timestamp, receivedAt, now, tone, icon: Icon, readings, dataKey, freshness }) {
  const recent = readings.slice(-16).map((reading) => reading[dataKey])
  const valid = recent.filter((reading) => reading != null)
  const trend = valid.slice(-10)
  const min = trend.length ? Math.min(...trend) : 0
  const max = trend.length ? Math.max(...trend) : 1
  const points = trend.map((number, index) => {
    const x = trend.length < 2 ? 50 : (index / (trend.length - 1)) * 100
    const y = 30 - ((number - min) / (max - min || 1)) * 23
    return `${x},${y}`
  }).join(' ')

  return (
    <section className={`monitor-card monitor-vital-card vital-${tone}`}>
      <div className="monitor-vital-top">
        <div className="monitor-card-title">
          <span className={`monitor-vital-icon vital-${tone}`}><Icon size={18} /></span>
          <div><span className="monitor-eyebrow">LATEST READING</span><h2>{title}</h2></div>
        </div>
        <StatusPill tone={freshness === 'FRESH' ? 'success' : 'warning'} dot>{freshness}</StatusPill>
      </div>
      <div className="monitor-vital-reading">
        <strong>{value == null ? '—' : value}<small>{value == null ? '' : unit}</small></strong>
        <svg viewBox="0 0 100 34" preserveAspectRatio="none" role="img" aria-label={`${title} recent trend`}>
          {points && <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        </svg>
      </div>
      <div className="monitor-vital-footer"><span><Clock3 size={12} /> Measured {timeLabel(timestamp)}</span><span>Received {timeSince(receivedAt, now)}</span></div>
    </section>
  )
}

function RangeControls({ timeRange, onRangeChange, customStart, customEnd, onCustomChange, onApply, selectedRangeLabel }) {
  return (
    <div className="monitor-range-toolbar">
      <div className="monitor-range-label"><Clock3 size={14} /><span>Time range</span><strong>{selectedRangeLabel}</strong></div>
      <div className="monitor-range-buttons" role="group" aria-label="Select chart time range">
        {TIME_RANGES.map((range) => (
          <button key={range.id} type="button" className={timeRange === range.id ? 'is-selected' : ''} aria-pressed={timeRange === range.id} onClick={() => onRangeChange(range.id)}>
            {range.label}
          </button>
        ))}
        <button type="button" className={timeRange === 'custom' ? 'is-selected' : ''} aria-pressed={timeRange === 'custom'} onClick={() => onRangeChange('custom')}>Custom</button>
      </div>
      {timeRange === 'custom' && (
        <form className="monitor-custom-range" onSubmit={(event) => { event.preventDefault(); onApply() }}>
          <label>From <input type="datetime-local" value={customStart} onChange={(event) => onCustomChange('start', event.target.value)} /></label>
          <label>To <input type="datetime-local" value={customEnd} onChange={(event) => onCustomChange('end', event.target.value)} /></label>
          <Button size="sm" type="submit">Apply</Button>
        </form>
      )}
    </div>
  )
}

function describeWindow(prediction, session) {
  if (prediction) {
    const label = CLASS_CONFIG[prediction.classKey].label
    const score = prediction.score == null ? '' : ` · model score ${(prediction.score * 100).toFixed(1)}%`
    const review = prediction.status !== 'NEEDS_REVIEW' ? ''
      : prediction.reviewStatus === 'REVIEWED' ? ' · reviewed' : ' · needs review'
    return `${label}${score}${review}`
  }
  return session.status === 'ACTIVE'
    ? 'Evaluating the first 60-second window...'
    : 'No model windows recorded'
}

function OverviewTab({ readings, predictions, selectedPrediction, session, device, onSelectPrediction, range, selectedTimestamp, onSelectTime, onOpenAi, latest, freshness, now }) {
  return (
    <>
      <div className="monitor-vital-grid">
        <VitalCard title="SpO₂" value={latest.spo2} unit="%" timestamp={latest.spo2At} receivedAt={latest.receivedAt} now={now} tone="oxygen" icon={Activity} readings={readings} dataKey="spo2" freshness={freshness} />
        <VitalCard title="Heart rate" value={latest.heartRate} unit="bpm" timestamp={latest.heartRateAt} receivedAt={latest.receivedAt} now={now} tone="heart" icon={HeartPulse} readings={readings} dataKey="heartRate" freshness={freshness} />
        <section className="monitor-card monitor-source-card">
          <div className="monitor-card-title"><span className="monitor-vital-icon vital-source"><Radio size={18} /></span><div><span className="monitor-eyebrow">DEVICE SOURCE</span><h2>Connection status</h2></div></div>
          <div className="monitor-source-state"><span className={`monitor-connection-light tone-${connectivityTone(device.connectivity)}`} /><strong>{device.code ? device.connectivity.charAt(0) + device.connectivity.slice(1).toLowerCase() : 'No device'}</strong><StatusPill tone="info">{session.sourceType}</StatusPill></div>
          <p>Signal quality {latest.signalQuality == null ? '—' : `${latest.signalQuality}%`}. Connectivity reflects data arrival only, not clinical status.</p>
        </section>
      </div>
      <SynchronizedTrends data={readings} range={range} selectedTimestamp={selectedTimestamp} selectedPrediction={selectedPrediction} onSelectTime={onSelectTime} />
      <div className="monitor-overview-lower">
        <ClassificationTimeline predictions={predictions} selectedPredictionId={selectedPrediction?.id} onSelect={onSelectPrediction} range={range} />
        <div className="monitor-compact-selection">
          <div><span className="monitor-eyebrow">SELECTED MODEL WINDOW</span><strong>{describeWindow(selectedPrediction, session)}</strong><small>Model output only. This is not a diagnosis.</small></div>
          <Button type="button" variant="outline" size="sm" onClick={onOpenAi}>Open AI analysis <ChevronRight /></Button>
        </div>
      </div>
    </>
  )
}

function TrendsTab({ readings, predictions, selectedPrediction, range, selectedTimestamp, onSelectTime, onSelectPrediction }) {
  const target = selectedTimestamp ?? range.end
  const selectedReading = readings.reduce((nearest, reading) => (
    !nearest || Math.abs(reading.timestamp - target) < Math.abs(nearest.timestamp - target) ? reading : nearest
  ), null)
  return (
    <>
      <div className="monitor-view-intro">
        <div><span className="monitor-eyebrow">SYNCHRONISED SIGNALS</span><h2>Sensor trends & availability</h2><p>Hover either chart for readings. Click a time point to synchronise the crosshair.</p></div>
        <StatusPill tone="info">{selectedTimestamp == null ? 'Following latest' : `Selected ${timeLabel(selectedTimestamp)}`}</StatusPill>
      </div>
      <SynchronizedTrends expanded data={readings} range={range} selectedTimestamp={selectedTimestamp} selectedPrediction={selectedPrediction} onSelectTime={onSelectTime} />
      <DataAvailabilityTimeline readings={readings} range={range} />
      {selectedReading && (
        <div className="monitor-reading-inspector">
          <div><span className="monitor-eyebrow">READING NEAREST TO SELECTED TIME</span><strong>{timeLabel(selectedReading.timestamp)}</strong></div>
          <div><span>SpO₂</span><strong>{selectedReading.spo2 == null ? '—' : `${selectedReading.spo2}%`}</strong></div>
          <div><span>Heart rate</span><strong>{selectedReading.heartRate == null ? '—' : `${selectedReading.heartRate} bpm`}</strong></div>
          <div><span>Reading status</span><strong>{selectedReading.spo2 == null && selectedReading.heartRate == null ? 'Missing' : 'Available'}</strong></div>
        </div>
      )}
      <ClassificationTimeline predictions={predictions} selectedPredictionId={selectedPrediction?.id} onSelect={onSelectPrediction} range={range} />
    </>
  )
}

function SessionDeviceTab({ session, device, simulation, onOpen }) {
  return (
    <>
      <div className="monitor-view-intro">
        <div><span className="monitor-eyebrow">SESSION CONTEXT</span><h2>Session & device</h2><p>Device assignment and recorded session events.</p></div>
      </div>
      <div className="monitor-session-grid">
        <section className="monitor-card monitor-context-card">
          <div className="monitor-section-heading monitor-section-heading-compact"><div><span className="monitor-eyebrow">MONITORING SESSION</span><h2>{session.code || 'No session'}</h2></div><StatusPill tone={session.status === 'ACTIVE' ? 'success' : 'muted'} dot>{session.status || 'NONE'}</StatusPill></div>
          <div className="monitor-info-grid">
            <div className="monitor-info-field"><span>Session ID</span><strong>{session.id || '—'}</strong></div>
            <div className="monitor-info-field"><span>Source type</span><strong>{session.sourceType}</strong></div>
            <div className="monitor-info-field"><span>Started</span><strong>{dateTimeLabel(session.startedAt)}</strong></div>
            <div className="monitor-info-field"><span>Ended</span><strong>{dateTimeLabel(session.endedAt)}</strong></div>
            <div className="monitor-info-field"><span>Associated device</span><strong>{device.code || '—'}</strong></div>
            <div className="monitor-info-field"><span>Simulator scenario</span><strong>{simulation?.scenarioId || '—'}</strong></div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('session')}>Open session details <ChevronRight /></Button>
        </section>
        <section className="monitor-card monitor-context-card">
          <div className="monitor-section-heading monitor-section-heading-compact"><div><span className="monitor-eyebrow">ASSIGNED DEVICE</span><h2>{device.name}</h2></div>{device.code && <StatusPill tone={connectivityTone(device.connectivity)} dot>{device.connectivity}</StatusPill>}</div>
          <div className="monitor-info-grid">
            <div className="monitor-info-field"><span>Device code</span><strong>{device.code || '—'}</strong></div>
            <div className="monitor-info-field"><span>Device type</span><strong>{device.type || '—'}</strong></div>
            <div className="monitor-info-field"><span>Enrollment status</span><strong>{device.enrollmentStatus || '—'}</strong></div>
            <div className="monitor-info-field"><span>Last seen</span><strong>{dateTimeLabel(device.lastSeenAt)}</strong></div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpen('device')}>Open device details <ChevronRight /></Button>
        </section>
      </div>
      <section className="monitor-card monitor-connectivity-card">
        <div className="monitor-section-heading monitor-section-heading-compact"><div><span className="monitor-eyebrow">RECORDED HISTORY</span><h2>Session events</h2></div><StatusPill tone="info">{session.sourceType}</StatusPill></div>
        <div className="monitor-event-list">
          {session.events.map((event) => (
            <div className="monitor-event-row" key={`${event.time}-${event.label}`}>
              <span className={`monitor-event-dot monitor-event-${event.kind}`} />
              <strong>{event.label}</strong>
              <time>{dateTimeLabel(event.time)}</time>
            </div>
          ))}
          {!session.events.length && <p>No events recorded yet.</p>}
        </div>
      </section>
    </>
  )
}

const DIALOGS = {
  end: {
    title: 'End this monitoring session?',
    description: 'The session is closed in the backend and the simulator stops. Recorded readings are kept.',
    confirm: 'End session',
    keep: 'Keep monitoring',
    label: 'End session',
    done: 'Monitoring session ended',
    run: endSession,
  },
  cancel: {
    title: 'Cancel this monitoring session?',
    description: 'Use this for a session started by mistake. It is marked CANCELLED instead of ENDED.',
    confirm: 'Confirm cancel',
    keep: 'Keep session',
    label: 'Cancel session',
    done: 'Monitoring session cancelled',
    run: cancelSession,
  },
}

function SessionDialog({ dialog, busy, onClose, onConfirm }) {
  if (!dialog) return null
  return (
    <div className="monitor-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="monitor-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="end-session-title" aria-describedby="end-session-description">
        <span className="monitor-confirm-icon"><Clock3 size={20} /></span>
        <h2 id="end-session-title">{dialog.title}</h2>
        <p id="end-session-description">{dialog.description}</p>
        <div className="monitor-dialog-actions">
          <Button type="button" variant="outline" onClick={onClose}>{dialog.keep}</Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>{dialog.confirm}</Button>
        </div>
      </section>
    </div>
  )
}

function MonitoringView({ data }) {
  const { overview, patient, device, session, readings, predictions, staleWarning, aiError, refreshing, reload, sessionExpired, refresh, applyPrediction } = data
  const [now, setNow] = useState(() => Date.now())
  // null = follow the newest window / reading as data arrives.
  const [pinnedPredictionId, setPinnedPredictionId] = useState(null)
  const [selectedTimestamp, setSelectedTimestamp] = useState(null)
  const [activeTab, setActiveTab] = useState('overview')
  const [timeRange, setTimeRange] = useState('15m')
  const [customStart, setCustomStart] = useState(() => localInputTime(Date.now() - 15 * 60_000))
  const [customEnd, setCustomEnd] = useState(() => localInputTime(Date.now()))
  const [customBounds, setCustomBounds] = useState(null)
  const [sheetType, setSheetType] = useState(null)
  const [dialogType, setDialogType] = useState(null)
  const [busyAction, setBusyAction] = useState('')
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!dialogType) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setDialogType(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dialogType])

  const { latestReadings, simulation, dataMode } = overview
  const canControlSessions = !sessionExpired
  const canControlSimulator = dataMode === 'LIVE' && !sessionExpired
  const active = session.status === 'ACTIVE'
  const startedAt = session.startedAt ? new Date(session.startedAt).getTime() : null
  const endedAt = session.endedAt ? new Date(session.endedAt).getTime() : null
  const elapsed = startedAt == null ? null : durationLabel((endedAt ?? now) - startedAt)

  const lastReading = readings[readings.length - 1] || null
  const latestRaw = latestReadings?.latest || null
  const spo2At = latestRaw?.spo2 != null ? latestRaw.measuredAt : latestReadings?.lastSpo2?.measuredAt
  const heartRateAt = latestRaw?.heartRate != null ? latestRaw.measuredAt : latestReadings?.lastHeartRate?.measuredAt
  const latest = {
    spo2: latestRaw?.spo2 ?? latestReadings?.lastSpo2?.value ?? null,
    heartRate: latestRaw?.heartRate ?? latestReadings?.lastHeartRate?.value ?? null,
    spo2At: spo2At ? new Date(spo2At).getTime() : null,
    heartRateAt: heartRateAt ? new Date(heartRateAt).getTime() : null,
    receivedAt: lastReading?.receivedAt ?? null,
    signalQuality: latestRaw?.signalQuality ?? null,
  }
  let freshness = 'NO READINGS'
  if (lastReading) {
    if (!active) freshness = 'SESSION CLOSED'
    else freshness = now - lastReading.timestamp < STALE_AFTER_MS ? 'FRESH' : 'STALE'
  }

  // A closed session is viewed up to its end; an active one follows the clock.
  const rangeEnd = endedAt ?? now
  const earliest = startedAt ?? readings[0]?.timestamp ?? rangeEnd - 15 * 60_000
  const selectedRange = TIME_RANGES.find((item) => item.id === timeRange)
  // A brand new session still needs a readable axis, so show at least one minute.
  const presetStart = Math.min(rangeEnd - 60_000, Math.max(earliest, rangeEnd - (selectedRange?.milliseconds ?? 15 * 60_000)))
  const custom = timeRange === 'custom' && customBounds
  const start = custom ? customBounds.start : presetStart
  const end = custom ? customBounds.end : rangeEnd
  const range = useMemo(() => ({ start, end }), [start, end])
  const selectedRangeLabel = timeRange === 'custom'
    ? `${new Date(range.start).toLocaleString()} – ${new Date(range.end).toLocaleTimeString()}`
    : selectedRange?.label || 'Custom'

  const rangedReadings = useMemo(() => readings.filter((reading) =>
    reading.timestamp >= range.start && reading.timestamp <= range.end,
  ), [readings, range])
  const rangedPredictions = useMemo(() => predictions.filter((prediction) =>
    prediction.start <= range.end && prediction.end >= range.start,
  ), [predictions, range])
  const selectedPrediction = predictions.find((prediction) => prediction.id === pinnedPredictionId)
    || predictions[predictions.length - 1] || null
  const needsReview = predictions.filter((prediction) => prediction.status === 'NEEDS_REVIEW' && prediction.reviewStatus !== 'REVIEWED').length

  const openSheet = useCallback((type) => setSheetType(type), [])
  const closeSheet = useCallback(() => setSheetType(null), [])

  const [reviewing, setReviewing] = useState(false)

  async function markReviewed(prediction, note) {
    setReviewing(true)
    try {
      const saved = await reviewPrediction(session.id, prediction.id, note)
      applyPrediction(saved)
      toast.success('Window marked as reviewed')
    } catch (error) {
      toast.error(error?.message || 'The review could not be saved.')
    } finally {
      setReviewing(false)
    }
  }

  async function runAction(label, action, successMessage) {
    setBusyAction(label)
    setActionError('')
    try {
      await action()
      if (successMessage) toast.success(successMessage)
      await refresh()
    } catch (error) {
      setActionError(error?.message || `${label} failed.`)
    } finally {
      setBusyAction('')
    }
  }

  function confirmDialog() {
    const dialog = DIALOGS[dialogType]
    setDialogType(null)
    runAction(dialog.label, () => dialog.run(session.id), dialog.done)
  }

  function startMonitoring() {
    runAction('Start monitoring session', () => startSession({
      patientId: patient.id,
      deviceAssignmentId: overview.patient.currentDevice.assignmentId,
    }), 'Monitoring session started')
  }

  function updateRange(nextRange) {
    if (nextRange === 'custom') {
      setCustomStart(localInputTime(range.start))
      setCustomEnd(localInputTime(range.end))
      setCustomBounds({ start: range.start, end: range.end })
    } else {
      // Choosing a preset range returns to the live view.
      setPinnedPredictionId(null)
      setSelectedTimestamp(null)
    }
    setTimeRange(nextRange)
  }

  function applyCustomRange() {
    const from = new Date(customStart).getTime()
    const to = new Date(customEnd).getTime()
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      toast.error('Choose a valid custom range with an end time after the start time.')
      return
    }
    // The inputs have minute precision, so include the whole of the last minute.
    const boundedStart = Math.max(earliest, from)
    const boundedEnd = Math.min(rangeEnd, to + 59_999)
    if (boundedStart >= boundedEnd) {
      toast.error('Choose a custom range that overlaps this session.')
      return
    }
    setCustomBounds({ start: boundedStart, end: boundedEnd })
  }

  function selectPrediction(prediction) {
    setPinnedPredictionId(prediction.id)
    setSelectedTimestamp(prediction.start + (prediction.end - prediction.start) / 2)
    const from = Math.max(earliest, prediction.start - 2 * 60_000)
    const to = Math.min(rangeEnd, prediction.end + 2 * 60_000)
    setCustomStart(localInputTime(from))
    setCustomEnd(localInputTime(to))
    setCustomBounds({ start: from, end: to })
    setTimeRange('custom')
  }

  return (
    <main className="patient-monitoring-workspace">
      <MonitorHeader
        patient={patient}
        device={device}
        session={session}
        elapsed={elapsed}
        lastReading={lastReading}
        freshness={freshness}
        dataMode={dataMode}
        canControl={canControlSessions}
        busyAction={busyAction}
        refreshing={refreshing}
        onRefresh={reload}
        onOpen={openSheet}
        onStart={startMonitoring}
        onEnd={() => setDialogType('end')}
        onCancel={() => setDialogType('cancel')}
      />

      {actionError && <div className="monitor-alert is-error" role="alert">{actionError}</div>}
      {staleWarning && (
        <div className="monitor-alert" role="status"><Clock3 size={15} /><span><strong>Live update delayed — showing the last data received.</strong> {staleWarning}</span></div>
      )}
      {aiError && (
        <div className="monitor-alert" role="status">
          <Activity size={15} />
          <span>
            <strong>AI analysis update unavailable.</strong>{' '}
            {predictions.length
              ? 'Showing the last model windows received. '
              : 'No model output is available; sensor readings remain visible. '}
            {aiError}
          </span>
        </div>
      )}
      {active && (device.connectivity === 'STALE' || device.connectivity === 'DISCONNECTED') && (
        <div className="monitor-alert" role="status"><Radio size={15} /><span><strong>Device connectivity: {device.connectivity}.</strong> Last activity {dateTimeLabel(device.lastSeenAt)}. This reflects data arrival only, not clinical status.</span></div>
      )}

      {canControlSimulator && active && session.sourceType === 'SIMULATED' && (
        <SimulatorControls key={session.id} sessionId={session.id} simulation={simulation} busyAction={busyAction} onRun={runAction} />
      )}

      <div className="monitor-workspace-tabs" role="tablist" aria-label="Monitoring workspace views">
        {TABS.map((tab) => (
          <button
            type="button"
            role="tab"
            id={`monitor-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`monitor-panel-${tab.id}`}
            className={activeTab === tab.id ? 'is-active' : ''}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.id === 'ai' && needsReview > 0 && (
              <span className="monitor-tab-count">{needsReview}</span>
            )}
          </button>
        ))}
      </div>

      <RangeControls
        timeRange={timeRange}
        onRangeChange={updateRange}
        customStart={customStart}
        customEnd={customEnd}
        onCustomChange={(key, value) => key === 'start' ? setCustomStart(value) : setCustomEnd(value)}
        onApply={applyCustomRange}
        selectedRangeLabel={selectedRangeLabel}
      />

      <div className="monitor-demo-banner"><Info size={15} /><span>{patient.sourceType === 'SIMULATED' ? 'Readings on this page come from a software simulator, not from a real patient. ' : ''}Model predictions are for review only, not a medical diagnosis.</span></div>

      <section
        id={`monitor-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`monitor-tab-${activeTab}`}
        className="monitor-tab-panel"
      >
        {activeTab === 'overview' && (
          <OverviewTab
            readings={rangedReadings}
            predictions={rangedPredictions}
            selectedPrediction={selectedPrediction}
            session={session}
            device={device}
            onSelectPrediction={selectPrediction}
            range={range}
            selectedTimestamp={selectedTimestamp}
            onSelectTime={setSelectedTimestamp}
            onOpenAi={() => setActiveTab('ai')}
            latest={latest}
            freshness={freshness}
            now={now}
          />
        )}
        {activeTab === 'trends' && (
          <TrendsTab
            readings={rangedReadings}
            predictions={rangedPredictions}
            selectedPrediction={selectedPrediction}
            range={range}
            selectedTimestamp={selectedTimestamp}
            onSelectTime={setSelectedTimestamp}
            onSelectPrediction={selectPrediction}
          />
        )}
        {activeTab === 'ai' && (
          <>
            <div className="monitor-view-intro">
              <div><span className="monitor-eyebrow">MODEL OUTPUT · READ ONLY</span><h2>Prediction analysis</h2><p>Explore individual overlapping windows and their corresponding oxygen and pulse readings.</p></div>
              <StatusPill tone="info">{selectedPrediction?.modelVersion || 'No model output yet'}</StatusPill>
            </div>
            <ClassificationTimeline predictions={rangedPredictions} selectedPredictionId={selectedPrediction?.id} onSelect={selectPrediction} range={range} />
            <ClassDistribution predictions={rangedPredictions} />
            {selectedPrediction && (
              <section className="monitor-selected-window-chart">
                <div className="monitor-section-heading monitor-section-heading-compact">
                  <div><span className="monitor-eyebrow">SELECTED WINDOW COMPARISON</span><h2>Sensor readings around window {selectedPrediction.shortId}</h2></div>
                  <span className="monitor-mini-note">Highlighted interval = 60-second prediction window</span>
                </div>
                <SynchronizedTrends data={rangedReadings} range={range} selectedTimestamp={selectedTimestamp} selectedPrediction={selectedPrediction} onSelectTime={setSelectedTimestamp} />
              </section>
            )}
            <PredictionDetails
              prediction={selectedPrediction}
              predictions={predictions}
              onSelect={selectPrediction}
              canReview={canControlSimulator}
              reviewing={reviewing}
              onReview={markReviewed}
            />
          </>
        )}
        {activeTab === 'session' && <SessionDeviceTab session={session} device={device} simulation={simulation} onOpen={openSheet} />}
      </section>

      <footer className="monitor-workspace-footer">
        <span><Info size={13} /> {dataMode === 'MOCK'
          ? 'Mock mode: set VITE_USE_MOCK_API=false to connect to the backend.'
          : `Last updated ${timeLabel(new Date(overview.generatedAt).getTime())}${active ? ` · checks for new data every ${POLL_INTERVAL_MS / 1_000} s` : ''}`}</span>
        <span>Session {(session.status || 'none').toLowerCase()} · {session.sourceType.toLowerCase()} source</span>
      </footer>

      <MonitoringInfoSheet
        key={sheetType || 'closed'}
        type={sheetType}
        onClose={closeSheet}
        patient={patient}
        device={device}
        session={session}
        elapsed={elapsed}
      />
      <SessionDialog dialog={DIALOGS[dialogType]} busy={Boolean(busyAction)} onClose={() => setDialogType(null)} onConfirm={confirmDialog} />
    </main>
  )
}

export default function PatientMonitoringWorkspace({ patientId }) {
  const data = useLiveMonitoring(patientId)

  if (data.loading && !data.overview) {
    return (
      <div className="page-stack">
        <div className="panel loading-panel"><span className="spinner" /><span>Loading patient overview...</span></div>
      </div>
    )
  }

  if (!data.overview) {
    return (
      <div className="page-stack">
        <div className="error-state">
          <div>
            <strong>Unable to show this record.</strong>
            <p>{data.error || 'It may not exist or the service is temporarily unavailable.'}</p>
          </div>
          <Button type="button" variant="outline" onClick={data.reload}><RefreshCw /> Try again</Button>
        </div>
        <Link className="text-link" to="/patients"><ArrowLeft size={15} /> Back to patients</Link>
      </div>
    )
  }

  return <MonitoringView data={data} />
}
