import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, HeartPulse, Radio } from 'lucide-react'
import { CLASS_CONFIG, WINDOW_SETTINGS } from '../monitoringConfig'
import { toAvailabilitySegments, toChartSeries } from '../monitoringData'

const timeLabel = (timestamp) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(timestamp)
const fullTimeLabel = (timestamp) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(timestamp)

function ReadingTooltip({ active, payload, label, unit, dataKey }) {
  if (!active || !payload?.length) return null
  const reading = payload[0]?.payload
  const value = reading?.[dataKey]
  return (
    <div className="monitor-chart-tooltip">
      <span>{label ? fullTimeLabel(Number(label)) : 'Selected timestamp'}</span>
      <strong>{value == null ? 'No reading' : `${value} ${unit}`}</strong>
      <small>{reading?.source === 'SIMULATED' ? 'SIMULATED measurement' : 'Device measurement'}</small>
    </div>
  )
}

function VitalChart({ type, data, range, selectedTimestamp, selectedPrediction, onSelectTime, height = 270 }) {
  const isSpo2 = type === 'spo2'
  const color = isSpo2 ? 'var(--success)' : 'var(--danger)'
  const Icon = isSpo2 ? Activity : HeartPulse
  const title = isSpo2 ? 'SpO₂ trend' : 'Heart-rate trend'
  const unit = isSpo2 ? '%' : 'bpm'
  const dataKey = isSpo2 ? 'spo2' : 'heartRate'
  const series = toChartSeries(data)
  const values = series.map((point) => point[dataKey]).filter((value) => value != null)
  // The usual clinical scale, widened only when a reading falls outside it.
  const domain = isSpo2
    ? [Math.floor(Math.min(88, ...values)), 100]
    : [Math.floor(Math.min(45, ...values)), Math.ceil(Math.max(115, ...values))]

  return (
    <section className="monitor-card monitor-chart-card">
      <header className="monitor-card-heading">
        <div className="monitor-card-title">
          <span className={`monitor-vital-icon ${isSpo2 ? 'vital-oxygen' : 'vital-heart'}`}><Icon size={17} /></span>
          <div><h3>{title}</h3><p>{isSpo2 ? 'Peripheral oxygen saturation' : 'Beats per minute'}</p></div>
        </div>
        <span className="monitor-chart-unit">{unit}</span>
      </header>
      <div className="monitor-chart-wrap" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={series}
            syncId="somnisense-trends"
            margin={{ top: 16, right: 12, bottom: 3, left: -12 }}
            onClick={(event) => {
              const label = event?.activeLabel
              if (label != null) onSelectTime(Number(label))
            }}
          >
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
            <XAxis
              dataKey="timestamp"
              type="number"
              scale="time"
              domain={[range.start, range.end]}
              tickFormatter={timeLabel}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={30}
              allowDataOverflow
            />
            <YAxis
              domain={domain}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={38}
              tickCount={5}
            />
            <Tooltip content={<ReadingTooltip unit={unit} dataKey={dataKey} />} />
            {selectedPrediction && (
              <ReferenceArea
                x1={selectedPrediction.start}
                x2={selectedPrediction.end}
                fill="var(--primary)"
                fillOpacity={0.14}
                stroke="var(--primary)"
                strokeOpacity={0.65}
                label={selectedPrediction.status === 'NEEDS_REVIEW' ? 'Possible event — review' : undefined}
              />
            )}
            {selectedTimestamp != null && (
              <ReferenceLine x={selectedTimestamp} stroke="var(--foreground)" strokeDasharray="4 4" strokeOpacity={0.65} />
            )}
            <Line
              type="monotone"
              dataKey={dataKey}
              name={title}
              stroke={color}
              strokeWidth={2.2}
              dot={false}
              activeDot={{ r: 4, fill: color, stroke: 'var(--card)', strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
              unit={unit}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <footer className="monitor-chart-footer">
        <span><i style={{ background: color }} /> {values.length ? (isSpo2 ? 'Sensor readings' : 'Pulse readings') : 'No readings in this range'}</span>
        <span className="monitor-chart-gap"><i /> Missing values remain as visible gaps</span>
      </footer>
    </section>
  )
}

export function SynchronizedTrends(props) {
  const { expanded = false } = props
  return (
    <div className={`monitor-chart-grid ${expanded ? 'monitor-chart-grid-expanded' : ''}`}>
      <VitalChart {...props} type="spo2" height={expanded ? 320 : 245} />
      <VitalChart {...props} type="heart" height={expanded ? 320 : 245} />
    </div>
  )
}

export function ClassificationTimeline({ predictions, selectedPredictionId, onSelect, range }) {
  const width = Math.max(100, predictions.length * 22)
  const tickStep = range.end - range.start <= 20 * 60_000 ? 60_000 : 5 * 60_000
  const ticks = []
  for (let timestamp = Math.ceil(range.start / tickStep) * tickStep; timestamp < range.end; timestamp += tickStep) {
    ticks.push({ timestamp, left: `${((timestamp - range.start) / (range.end - range.start)) * 100}%` })
  }

  return (
    <section className="monitor-card monitor-timeline-card">
      <header className="monitor-section-heading">
        <div>
          <span className="monitor-eyebrow">MODEL OUTPUT · NOT A DIAGNOSIS</span>
          <h2>AI classification timeline</h2>
          <p>Each tile is one prediction window. Adjacent windows overlap; they are not separate confirmed events.</p>
        </div>
        <span className="monitor-window-config">{WINDOW_SETTINGS.windowLengthSeconds}s window · {WINDOW_SETTINGS.strideSeconds}s stride</span>
      </header>
      <div className="monitor-class-legend">
        {Object.entries(CLASS_CONFIG).map(([key, config]) => (
          <span key={key}><i style={{ background: config.color }} />{config.label}</span>
        ))}
      </div>
      <div className="monitor-timeline-scroll" tabIndex={0} aria-label="Scrollable AI prediction windows">
        <div className="monitor-timeline-track" style={{ width }}>
          <div className="monitor-timeline-axis">
            {ticks.map(({ timestamp, left }) => <span key={timestamp} style={{ left }}>{timeLabel(timestamp)}</span>)}
          </div>
          <div className="monitor-window-track">
            {predictions.map((prediction) => {
              const config = CLASS_CONFIG[prediction.classKey]
              const score = prediction.score == null ? '' : ` · model score ${(prediction.score * 100).toFixed(0)}%`
              const selected = prediction.id === selectedPredictionId
              return (
                <button
                  type="button"
                  key={prediction.id}
                  className={`monitor-window-segment ${selected ? 'is-selected' : ''}`}
                  style={{ background: config.color }}
                  title={`${prediction.shortId} · ${config.label} · ${fullTimeLabel(prediction.start)} – ${fullTimeLabel(prediction.end)}${score}`}
                  aria-label={`Select ${prediction.shortId}: ${config.label}, ${fullTimeLabel(prediction.start)} to ${fullTimeLabel(prediction.end)}`}
                  aria-pressed={selected}
                  onClick={() => onSelect(prediction)}
                />
              )
            })}
          </div>
          <div className="monitor-timeline-start-end"><span>{timeLabel(range.start)}</span><span>{timeLabel(range.end)}</span></div>
        </div>
      </div>
      <div className="monitor-timeline-caption">
        <span>{predictions.length} model windows in selected interval</span>
        <span>Select a window to inspect its prediction and corresponding sensor interval.</span>
      </div>
    </section>
  )
}

export function DataAvailabilityTimeline({ readings, range }) {
  const points = readings.filter((reading) => reading.timestamp >= range.start && reading.timestamp <= range.end)
  const groups = toAvailabilitySegments(points, range)

  return (
    <section className="monitor-card monitor-availability-card">
      <div className="monitor-section-heading monitor-section-heading-compact">
        <div><span className="monitor-eyebrow">SIGNAL COVERAGE</span><h2>Data availability</h2></div>
        <span className="monitor-mini-note">Blank chart areas indicate missing readings</span>
      </div>
      <div className="monitor-availability-track" role="img" aria-label="Data availability timeline showing available, delayed, and missing reading periods">
        {groups.map((group) => (
          <span
            key={`${group.start}-${group.status}`}
            className={`availability-${group.status}`}
            style={{ left: `${Math.max(0, ((group.start - range.start) / (range.end - range.start)) * 100)}%`, width: `${Math.max(0.35, ((group.end - group.start) / (range.end - range.start)) * 100)}%` }}
            title={`${group.status === 'available' ? 'Readings received' : group.status === 'delayed' ? 'Delayed readings' : 'Missing readings'} · ${timeLabel(group.start)}`}
          />
        ))}
      </div>
      <div className="monitor-availability-legend">
        <span><i className="availability-available" /> Readings received</span>
        <span><i className="availability-delayed" /> Delayed</span>
        <span><i className="availability-missing" /> Missing</span>
        <span><Radio size={12} /> Source: {(readings[0]?.source || 'unknown').toLowerCase()}</span>
      </div>
    </section>
  )
}

export function ClassDistribution({ predictions }) {
  const counts = Object.keys(CLASS_CONFIG).map((classId) => ({
    id: classId,
    count: predictions.filter((prediction) => prediction.classKey === classId).length,
    ...CLASS_CONFIG[classId],
  }))
  const total = predictions.length || 1

  return (
    <section className="monitor-card monitor-distribution-card">
      <div className="monitor-section-heading monitor-section-heading-compact">
        <div><span className="monitor-eyebrow">SELECTED INTERVAL</span><h2>Predicted-window distribution</h2></div>
        <span className="monitor-mini-note">{predictions.length} windows · not event counts</span>
      </div>
      <div className="monitor-distribution-bar" aria-label="Distribution of model-predicted windows">
        {counts.map((item) => item.count > 0 && (
          <span key={item.id} style={{ width: `${(item.count / total) * 100}%`, background: item.color }} title={`${item.label}: ${item.count} windows`} />
        ))}
      </div>
      <div className="monitor-distribution-legend">
        {counts.map((item) => (
          <div key={item.id}>
            <span><i style={{ background: item.color }} />{item.label}</span>
            <strong>{item.count} <small>({((item.count / total) * 100).toFixed(0)}%)</small></strong>
          </div>
        ))}
      </div>
      <p className="monitor-disclaimer">Distribution of model-predicted windows only. Overlapping windows are not apnea event counts or a clinical severity measure.</p>
    </section>
  )
}
