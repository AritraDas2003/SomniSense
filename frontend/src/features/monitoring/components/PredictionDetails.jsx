import { useState } from 'react'
import { Check, CircleAlert, Clock3, Eye, Sparkles } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { CLASS_CONFIG } from '../monitoringConfig'

const HISTORY_PAGE_SIZE = 120

const formatTime = (timestamp) => (timestamp
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(timestamp)
  : '—')

const formatDuration = (start, end) => `${Math.round((end - start) / 1_000)} sec`

const PREDICTION_STATUS = {
  NEEDS_REVIEW: { label: 'Needs review', Icon: Clock3, className: 'needs-review' },
  REVIEWED: { label: 'Reviewed', Icon: Check, className: 'is-completed' },
  COMPLETED: { label: 'Prediction complete', Icon: Check, className: 'is-completed' },
  REJECTED: { label: 'Data quality issue', Icon: CircleAlert, className: 'is-data-quality' },
  ERROR: { label: 'Evaluation error', Icon: CircleAlert, className: 'is-error' },
}

function getStatusDetails(status) {
  return PREDICTION_STATUS[status] || {
    label: status || 'Unknown status',
    Icon: CircleAlert,
    className: 'is-unknown',
  }
}

function PredictionStatusBadge({ status }) {
  const { label, Icon, className } = getStatusDetails(status)
  return (
    <span className={`monitor-prediction-status-badge ${className}`}>
      <Icon size={12} />
      {label}
    </span>
  )
}

/** The status shown for a window: reviewed windows say so instead of "Needs review". */
const displayStatus = (item) => (item.reviewStatus === 'REVIEWED' ? 'REVIEWED' : item.status)

/** Staff review of a model-flagged window. The server records who and when; the model output is unchanged. */
function ReviewBlock({ prediction, canReview, reviewing, onReview }) {
  const [note, setNote] = useState('')
  if (prediction.status !== 'NEEDS_REVIEW') return null

  if (prediction.reviewStatus === 'REVIEWED') {
    return (
      <div className="monitor-review-record">
        <Check size={15} />
        <span>
          Reviewed by <strong>{prediction.reviewedBy || 'unknown'}</strong> · {formatTime(prediction.reviewedAt)}
          {prediction.reviewNote && <em className="block whitespace-pre-wrap break-words"> Note: {prediction.reviewNote}</em>}
        </span>
      </div>
    )
  }

  if (!canReview) {
    return <p className="monitor-disclaimer">Marking a window as reviewed is available with the live API.</p>
  }

  return (
    <div className="mt-3 space-y-2">
      <label className="form-field">
        <span>Review note (optional)</span>
        <textarea
          className="form-input min-h-20"
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <Button type="button" className="monitor-review-action" disabled={reviewing} onClick={() => onReview(prediction, note)}>
        <Check size={15} /> {reviewing ? 'Saving review...' : 'Mark as reviewed'}
      </Button>
      <p className="monitor-disclaimer">Your name and the time are recorded. The model output is not changed.</p>
    </div>
  )
}

export default function PredictionDetails({ prediction, predictions, onSelect, canReview = false, reviewing = false, onReview }) {
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE)
  const classConfig = prediction ? CLASS_CONFIG[prediction.classKey] : null
  const history = [...predictions].reverse()
  const visibleHistory = history.slice(0, visibleCount)

  return (
    <div className="monitor-prediction-layout">
      <section className="monitor-card monitor-prediction-detail">
        <div className="monitor-section-heading monitor-section-heading-compact">
          <div><span className="monitor-eyebrow">MODEL PREDICTION · READ ONLY</span><h2>Selected window</h2></div>
          {prediction && <PredictionStatusBadge status={displayStatus(prediction)} />}
        </div>
        {prediction ? (
          <>
            <div className="monitor-prediction-class" style={{ '--prediction-color': classConfig.color }}>
              <span className="monitor-prediction-symbol"><Sparkles size={16} /></span>
              <div><span>Predicted class</span><strong>{classConfig.label}</strong></div>
              <b>{prediction.score == null ? '—' : (prediction.score * 100).toFixed(0)}<small>{prediction.score == null ? '' : '%'}</small></b>
            </div>
            <div className="monitor-info-grid monitor-prediction-meta">
              <div className="monitor-info-field"><span>Prediction ID</span><strong title={prediction.id}>{prediction.shortId}</strong></div>
              <div className="monitor-info-field"><span>Window duration</span><strong>{formatDuration(prediction.start, prediction.end)}</strong></div>
              <div className="monitor-info-field"><span>Window start</span><strong>{formatTime(prediction.start)}</strong></div>
              <div className="monitor-info-field"><span>Window end</span><strong>{formatTime(prediction.end)}</strong></div>
              <div className="monitor-info-field"><span>Model version</span><strong>{prediction.modelVersion || '—'}</strong></div>
              <div className="monitor-info-field"><span>Input quality</span><strong>{prediction.quality || '—'}</strong></div>
              <div className="monitor-info-field"><span>Generated</span><strong>{formatTime(prediction.createdAt)}</strong></div>
            </div>
            <div className="monitor-probability-section">
              <div className="monitor-subheading"><h3>Model score</h3><span>Model output for this window</span></div>
              {prediction.score != null ? (
                <div className="monitor-probability-row">
                  <span>{classConfig.label}</span>
                  <div className="monitor-probability-track"><i style={{ width: `${prediction.score * 100}%`, background: classConfig.color }} /></div>
                  <strong>{(prediction.score * 100).toFixed(1)}%</strong>
                </div>
              ) : (
                <p className="monitor-disclaimer">{prediction.errorMessage || 'This window was not classified, so it has no score.'}</p>
              )}
            </div>
            <p className="monitor-disclaimer">Model output only. This is not a diagnosis.</p>
            <ReviewBlock key={prediction.id} prediction={prediction} canReview={canReview} reviewing={reviewing} onReview={onReview} />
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
            const statusDetails = getStatusDetails(displayStatus(item))
            const active = item.id === prediction?.id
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
                  <strong>{config.label}</strong>
                  <small>{item.shortId} · {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(item.start)}</small>
                </span>
                <span
                  className={`monitor-history-status ${statusDetails.className}`}
                  role="img"
                  aria-label={statusDetails.label}
                  title={statusDetails.label}
                >
                  <statusDetails.Icon size={12} />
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
