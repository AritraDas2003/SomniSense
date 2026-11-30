import { useState } from 'react'
import { AlertTriangle, Ban, Check, Clock3, Eye, Sparkles } from 'lucide-react'
import { StatusBadge } from '../../../components/common/StatusBadge'
import { Button } from '../../../components/ui/button'
import {
  formatConfidenceScore,
  formatQualityReasons,
  NON_DIAGNOSTIC_NOTICE,
  UNCALIBRATED_SCORE_NOTE,
} from '../../../lib/predictionDisplay'
import { CLASS_CONFIG } from '../monitoringConfig'

const HISTORY_PAGE_SIZE = 120

const formatTime = (timestamp) => (timestamp
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(timestamp)
  : '—')

const formatDuration = (start, end) => `${Math.round((end - start) / 1_000)} sec`

const STATUS_META = {
  COMPLETED: { label: 'Completed', badgeClass: 'is-reviewed', historyClass: 'is-reviewed', Icon: Check },
  NEEDS_REVIEW: { label: 'Needs review', badgeClass: 'needs-review', historyClass: 'needs-review', Icon: Clock3 },
  REJECTED: { label: 'Skipped (signal quality)', badgeClass: 'is-rejected', historyClass: 'is-rejected', Icon: Ban },
  ERROR: { label: 'Evaluation error', badgeClass: 'is-error', historyClass: 'is-error', Icon: AlertTriangle },
}

function ReviewBadge({ status }) {
  const meta = STATUS_META[status] || { label: status || '—', badgeClass: 'is-rejected', Icon: Clock3 }
  const { Icon, label, badgeClass } = meta
  return (
    <span className={`monitor-review-badge ${badgeClass}`}>
      <Icon size={12} />
      {label}
    </span>
  )
}

function formatQualityChannelSummary(sensorQuality, fallbackQuality) {
  if (!sensorQuality) return fallbackQuality || '—'
  const parts = []
  if (sensorQuality.spo2Status) parts.push(`SpO2: ${sensorQuality.spo2Status}`)
  if (sensorQuality.hrStatus) parts.push(`HR: ${sensorQuality.hrStatus}`)
  return parts.length
    ? `${sensorQuality.overallStatus || fallbackQuality || '—'} (${parts.join(', ')})`
    : sensorQuality.overallStatus || fallbackQuality || '—'
}

export default function PredictionDetails({ prediction, predictions, onSelect }) {
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE)
  const classConfig = prediction ? CLASS_CONFIG[prediction.classKey] : null
  const history = [...predictions].reverse()
  const visibleHistory = history.slice(0, visibleCount)
  const formattedScore = formatConfidenceScore(prediction?.score)
  const scoreDisplay = prediction?.score == null
    ? { value: '—', suffix: '' }
    : { value: formattedScore.slice(0, -1), suffix: '%' }
  const qualityReasons = prediction
    ? formatQualityReasons(prediction.sensorQuality, prediction.errorMessage)
    : ''
  const sq = prediction?.sensorQuality || null

  return (
    <div className="monitor-prediction-layout">
      <section className="monitor-card monitor-prediction-detail">
        <div className="monitor-section-heading monitor-section-heading-compact">
          <div><span className="monitor-eyebrow">MODEL PREDICTION — REVIEW</span><h2>Selected window</h2></div>
          {prediction && <ReviewBadge status={prediction.status} />}
        </div>
        {prediction ? (
          <>
            <div className="monitor-prediction-class" style={{ '--prediction-color': classConfig.color }}>
              <span className="monitor-prediction-symbol"><Sparkles size={16} /></span>
              <div><span>Predicted outcome</span><strong>{classConfig.label}</strong></div>
              <b title={UNCALIBRATED_SCORE_NOTE}>{scoreDisplay.value}<small>{scoreDisplay.suffix}</small></b>
            </div>

            {prediction.status === 'REJECTED' && (
              <div className="monitor-sqe-box is-rejected" role="status">
                <strong>
                  {prediction.quality === 'DEGRADED'
                    ? 'Signal quality degraded — inference skipped'
                    : 'Insufficient / invalid window — inference skipped'}
                </strong>
                <span>{qualityReasons || sq?.summary || 'Window did not satisfy signal-quality thresholds. Not a physiological apnea event.'}</span>
              </div>
            )}

            {prediction.status === 'ERROR' && (
              <div className="monitor-sqe-box is-error" role="status">
                <strong>Evaluation failed after retries</strong>
                <span>{prediction.errorMessage || 'Temporary model evaluation failure.'}</span>
              </div>
            )}

            {(prediction.quality || sq) && (
              <div className="monitor-sqe-badges" aria-label="Signal quality statuses">
                <StatusBadge status={prediction.status} />
                {prediction.quality && <StatusBadge status={prediction.quality} />}
                {sq?.overallStatus && <StatusBadge status={sq.overallStatus} />}
              </div>
            )}

            <div className="monitor-info-grid monitor-prediction-meta">
              <div className="monitor-info-field"><span>Prediction ID</span><strong title={prediction.id}>{prediction.shortId}</strong></div>
              <div className="monitor-info-field"><span>Window duration</span><strong>{formatDuration(prediction.start, prediction.end)}</strong></div>
              <div className="monitor-info-field"><span>Window start</span><strong>{formatTime(prediction.start)}</strong></div>
              <div className="monitor-info-field"><span>Window end</span><strong>{formatTime(prediction.end)}</strong></div>
              <div className="monitor-info-field"><span>Model version</span><strong>{prediction.modelVersion || '—'}</strong></div>
              <div className="monitor-info-field"><span>Input quality</span><strong>{formatQualityChannelSummary(sq, prediction.quality)}</strong></div>
              {sq?.qualityEngineVersion && (
                <div className="monitor-info-field"><span>Quality engine</span><strong>{sq.qualityEngineVersion}</strong></div>
              )}
              <div className="monitor-info-field"><span>Generated</span><strong>{formatTime(prediction.createdAt)}</strong></div>
            </div>

            {sq && (qualityReasons || sq.reasonCodes?.length > 0 || sq.summary) && (
              <div className="monitor-sqe-reasons">
                <span className="monitor-eyebrow">SENSOR QUALITY DETAILS</span>
                {qualityReasons && <p>{qualityReasons}</p>}
                {sq.summary && sq.summary !== qualityReasons && <small>{sq.summary}</small>}
                {sq.reasonCodes?.length > 0 && (
                  <small className="monitor-reason-codes">Codes: {sq.reasonCodes.join('; ')}</small>
                )}
              </div>
            )}

            <div className="monitor-probability-section">
              <div className="monitor-subheading"><h3>Model score (uncalibrated)</h3><span>Not a calibrated probability</span></div>
              {prediction.score != null ? (
                <div className="monitor-probability-row">
                  <span>{classConfig.label}</span>
                  <div className="monitor-probability-track"><i style={{ width: `${prediction.score * 100}%`, background: classConfig.color }} /></div>
                  <strong title={UNCALIBRATED_SCORE_NOTE}>{formattedScore}</strong>
                </div>
              ) : (
                <p className="monitor-disclaimer">
                  {prediction.status === 'ERROR'
                    ? 'Window evaluation failed before a model score could be produced.'
                    : 'This window did not pass signal-quality thresholds, so no model score was generated.'}
                </p>
              )}
            </div>
            <p className="monitor-disclaimer">{UNCALIBRATED_SCORE_NOTE} {NON_DIAGNOSTIC_NOTICE}</p>
          </>
        ) : (
          <div className="monitor-empty-selection"><Eye size={18} /><span>Select a prediction window to review its details.</span></div>
        )}
      </section>

      <section className="monitor-card monitor-prediction-history">
        <div className="monitor-section-heading monitor-section-heading-compact">
          <div><span className="monitor-eyebrow">WINDOW-BY-WINDOW</span><h2>Prediction history</h2></div>
          <span className="monitor-history-count">{predictions.length}</span>
        </div>
        <div className="monitor-history-list" aria-label="Prediction history">
          {visibleHistory.map((item) => {
            const config = CLASS_CONFIG[item.classKey]
            const active = item.id === prediction?.id
            const statusMeta = STATUS_META[item.status] || STATUS_META.REJECTED
            const HistoryIcon = statusMeta.Icon
            const itemScore = item.score != null ? ` · ${formatConfidenceScore(item.score)}` : ''
            return (
              <button
                type="button"
                key={item.id}
                className={`monitor-history-item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(item)}
              >
                <i className="monitor-history-class" style={{ background: config.color }} />
                <span className="monitor-history-copy">
                  <strong>{config.label}{itemScore}</strong>
                  <small>{item.shortId} · {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(item.start)}</small>
                </span>
                <span
                  className={`monitor-history-review ${statusMeta.historyClass}`}
                  title={statusMeta.label}
                  aria-label={statusMeta.label}
                >
                  <HistoryIcon size={12} />
                </span>
              </button>
            )
          })}
        </div>
        <div className="monitor-history-footer">
          <p className="monitor-history-note">Showing {visibleHistory.length} of {predictions.length} windows. Every overlapping window is independent.</p>
          {visibleHistory.length < predictions.length && (
            <Button type="button" variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + HISTORY_PAGE_SIZE)}>
              Load older windows
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}
