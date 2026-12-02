import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CheckCheck, ClipboardCheck, RefreshCw } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  EmptyState,
  ErrorPanel,
  LoadingSkeleton,
  NoResultsState,
  StaleDataBanner,
} from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useMockApi } from '../../services/api/apiConfig'
import { getReviewQueue, reviewPrediction } from '../../services/reviewService'

const PAGE_SIZE = 20
const AUTO_REFRESH_MS = 15_000
const FILTERS = [
  { value: 'PENDING', label: 'Needs review' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'ALL', label: 'All flagged windows' },
]

function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value))
}

function formatScore(score) {
  return score == null ? '—' : `${(Number(score) * 100).toFixed(1)}%`
}

function ReviewDialog({ item, pending, onCancel, onConfirm }) {
  const [note, setNote] = useState('')
  const titleId = useId()
  const noteId = useId()
  const noteRef = useRef(null)

  useEffect(() => {
    noteRef.current?.focus()
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel()
      }}
    >
      <section
        className="w-full max-w-lg rounded-lg border border-border bg-card p-5 text-card-foreground shadow-xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !pending) onCancel()
        }}
      >
        <h2 id={titleId} className="text-base font-semibold text-foreground">Mark this window as reviewed?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {item.patientCode} · {item.sessionCode} · window ending {formatDateTime(item.windowEnd)}. Your name and the time are
          recorded by the server. The model output is not changed, and this is not a diagnosis.
        </p>
        <label className="form-field mt-4" htmlFor={noteId}>
          <span>Note (optional)</span>
          <textarea
            id={noteId}
            ref={noteRef}
            className="form-input min-h-24"
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <small className="text-xs text-muted-foreground">{note.length} / 1000</small>
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="button button-outline" disabled={pending} onClick={onCancel}>Cancel</button>
          <button type="button" className="button button-primary" disabled={pending} onClick={() => onConfirm(note)}>
            <CheckCheck size={16} /> {pending ? 'Saving...' : 'Mark as reviewed'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default function EventReviewPage() {
  const mockMode = useMockApi
  const [searchParams, setSearchParams] = useSearchParams()
  const status = FILTERS.some((filter) => filter.value === searchParams.get('status')) ? searchParams.get('status') : 'PENDING'
  const patientId = searchParams.get('patientId') || ''
  const requestController = useRef(null)
  const [data, setData] = useState({ content: [], page: 0, size: PAGE_SIZE, totalElements: 0, totalPages: 0 })
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(!mockMode)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [reviewing, setReviewing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')

  const load = useCallback(async ({ silent = false } = {}) => {
    if (mockMode) return
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    if (!silent) setLoading(true)
    try {
      const response = await getReviewQueue({ status, patientId, page, size: PAGE_SIZE, signal: controller.signal })
      if (controller.signal.aborted) return
      setData(response)
      setLoadError('')
      setHasLoaded(true)
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setLoadError(error?.message || 'The review queue could not be loaded.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [mockMode, status, patientId, page])

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [load])

  useEffect(() => {
    if (mockMode) return undefined
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true })
    }, AUTO_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [mockMode, load])

  function changeStatus(next) {
    const params = new URLSearchParams(searchParams)
    params.set('status', next)
    setSearchParams(params, { replace: true })
    setPage(0)
  }

  function clearPatient() {
    const params = new URLSearchParams(searchParams)
    params.delete('patientId')
    setSearchParams(params, { replace: true })
    setPage(0)
  }

  async function confirmReview(note) {
    setSaving(true)
    setActionError('')
    try {
      await reviewPrediction(reviewing.sessionId, reviewing.predictionId, note)
      toast.success('Window marked as reviewed')
      setReviewing(null)
      await load()
    } catch (error) {
      setActionError(error?.message || 'The review could not be saved.')
      setReviewing(null)
    } finally {
      setSaving(false)
    }
  }

  const items = data.content || []
  const first = data.totalElements ? page * PAGE_SIZE + 1 : 0
  const last = Math.min((page + 1) * PAGE_SIZE, data.totalElements || 0)
  const hasFilters = status !== 'PENDING' || Boolean(patientId)

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="MODEL OUTPUT"
        title="Event Review"
        description="Windows the model flagged for a person to look at. Marking one as reviewed records who looked and when; it does not change the model output and is not a diagnosis."
        actions={(
          <button type="button" className="button button-outline" onClick={() => load()} disabled={loading || mockMode}>
            <RefreshCw size={16} /> Refresh
          </button>
        )}
      />

      {mockMode && (
        <div className="info-banner" role="status">
          <ClipboardCheck size={17} />
          <div><strong>Review is not available in mock mode.</strong><span>Run against the live API to review model-flagged windows.</span></div>
        </div>
      )}
      {actionError && <div className="error-state" role="alert"><div><strong>The review was not saved</strong><p>{actionError}</p></div></div>}
      {loadError && !hasLoaded && <ErrorPanel title="Review queue unavailable" message={loadError} onRetry={() => load()} retryLabel="Retry" />}
      {loadError && hasLoaded && <StaleDataBanner message={loadError} onRetry={() => load()} />}

      {!mockMode && (
        <section className="panel overflow-hidden">
          <div className="table-toolbar">
            <div>
              <h2>Flagged windows</h2>
              <p>{loading && !hasLoaded ? 'Loading...' : `${data.totalElements} window${data.totalElements === 1 ? '' : 's'}`}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3 border-t border-border px-4 py-4">
            <label className="form-field min-w-[200px]">
              <span>Show</span>
              <select className="select-control form-select" value={status} onChange={(event) => changeStatus(event.target.value)}>
                {FILTERS.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
              </select>
            </label>
            {patientId && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Filtered to one patient</span>
                <button type="button" className="button button-outline button-small" onClick={clearPatient}>Show all patients</button>
              </div>
            )}
          </div>

          {loading && !hasLoaded ? (
            <LoadingSkeleton rows={5} className="p-5" />
          ) : !items.length ? (
            hasFilters
              ? <NoResultsState title="No windows match" description="Change the filter to see other windows." onClear={() => { setSearchParams({}, { replace: true }); setPage(0) }} />
              : <EmptyState
                  title="Nothing needs review"
                  description="Windows the model flags will appear here while monitoring sessions run."
                  icon={ClipboardCheck}
                />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1040px] text-left text-sm">
                  <thead className="border-y border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Patient</th>
                      <th className="px-4 py-3 font-medium">Session</th>
                      <th className="px-4 py-3 font-medium">Window</th>
                      <th className="px-4 py-3 font-medium">Model output</th>
                      <th className="px-4 py-3 font-medium">Input quality</th>
                      <th className="px-4 py-3 font-medium">Review</th>
                      <th className="px-4 py-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.predictionId} className="border-b border-border last:border-0 align-top">
                        <td className="px-4 py-3">
                          <Link className="text-link" to={`/patients/${encodeURIComponent(item.patientId)}`}>{item.patientCode}</Link>
                          <span className="block text-xs text-muted-foreground">{item.patientAlias || item.patientName}</span>
                          <SourceBadge sourceType={item.sourceType} />
                        </td>
                        <td className="px-4 py-3">
                          <strong className="block font-medium text-foreground">{item.sessionCode}</strong>
                          <StatusBadge status={item.sessionStatus} />
                        </td>
                        <td className="px-4 py-3">
                          <span className="block">{formatDateTime(item.windowEnd)}</span>
                          <span className="text-xs text-muted-foreground">60 s window</span>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={item.predictedClass} />
                          <span className="block text-xs text-muted-foreground">Model score {formatScore(item.confidenceScore)}</span>
                        </td>
                        <td className="px-4 py-3">{item.inputQualityStatus ? <StatusBadge status={item.inputQualityStatus} /> : '—'}</td>
                        <td className="px-4 py-3">
                          {item.reviewStatus === 'REVIEWED' ? (
                            <>
                              <StatusBadge status="REVIEWED" />
                              <span className="block text-xs text-muted-foreground">
                                {item.reviewedBy?.username || 'Unknown'} · {formatDateTime(item.reviewedAt)}
                              </span>
                              {item.reviewNote && <span className="mt-1 block max-w-xs whitespace-pre-wrap break-words text-xs text-foreground">{item.reviewNote}</span>}
                            </>
                          ) : (
                            <StatusBadge status="NEEDS_REVIEW" />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.reviewStatus !== 'REVIEWED' && (
                              <button
                                type="button"
                                className="button button-primary button-small"
                                onClick={() => setReviewing(item)}
                                aria-label={`Review window ending ${formatDateTime(item.windowEnd)} for ${item.patientCode}`}
                              >
                                Mark as reviewed
                              </button>
                            )}
                            <Link className="button button-outline button-small" to={`/sessions/${encodeURIComponent(item.sessionId)}/report`}>Report</Link>
                            {item.sessionStatus === 'ACTIVE' && (
                              <Link className="button button-outline button-small" to={`/patients/${encodeURIComponent(item.patientId)}/monitoring`}>Open workspace</Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-muted-foreground">
                <span>Showing {first}–{last} of {data.totalElements}</span>
                <div className="flex items-center gap-2">
                  <button type="button" className="button button-outline button-small" disabled={loading || page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</button>
                  <span>Page {page + 1} of {Math.max(1, data.totalPages)}</span>
                  <button type="button" className="button button-outline button-small" disabled={loading || page + 1 >= data.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {reviewing && (
        <ReviewDialog item={reviewing} pending={saving} onCancel={() => setReviewing(null)} onConfirm={confirmReview} />
      )}
    </div>
  )
}
