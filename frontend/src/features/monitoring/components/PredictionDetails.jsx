import { useState } from 'react'
import { Check, Clock3, Eye, Sparkles } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { CLASS_CONFIG } from '../monitoringConfig'

const HISTORY_PAGE_SIZE = 120

const formatTime = (timestamp) => (timestamp
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(timestamp)
  : '—')

const formatDuration = (start, end) => `${Math.round((end - start) / 1_000)} sec`

const STATUS_TEXT = {
  NEEDS_REVIEW: 'Needs review',
  COMPLETED: 'No flag',
  REJECTED: 'Skipped',
  ERROR: 'Error',
}

function ReviewBadge({ status }) {
  const flagged = status === 'NEEDS_REVIEW' || status === 'ERROR'
  return (
    <span className={`monitor-review-badge ${flagged ? 'needs-review' : 'is-reviewed'}`}>
      {flagged ? <Clock3 size={12} /> : <Check size={12} />}
      {STATUS_TEXT[status] || status}
    </span>
  )
}

export default function PredictionDetails({ prediction, predictions, onSelect }) {
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE)
  const classConfig = prediction ? CLASS_CONFIG[prediction.classKey] : null
  const history = [...predictions].reverse()
  const visibleHistory = history.slice(0, visibleCount)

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
                <span className={`monitor-history-review ${item.status === 'NEEDS_REVIEW' ? '' : 'is-reviewed'}`} title={STATUS_TEXT[item.status] || item.status}>
                  {item.status === 'NEEDS_REVIEW' ? <Clock3 size={12} /> : <Check size={12} />}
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
