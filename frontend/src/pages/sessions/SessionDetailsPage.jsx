import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ErrorPanel, LoadingSkeleton } from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { getSession } from '../../services/patientService'

function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remainingSeconds = total % 60
  return `${hours ? `${hours}h ` : ''}${String(minutes).padStart(2, '0')}m ${String(remainingSeconds).padStart(2, '0')}s`
}

export default function SessionDetailsPage() {
  const { sessionId } = useParams()
  const requestController = useRef(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadSession = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setSession(null)
    setLoading(true)
    setLoadError('')
    try {
      const response = await getSession(sessionId, { signal: controller.signal })
      if (!controller.signal.aborted) setSession(response)
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setLoadError(error.message || 'Session details could not be loaded.')
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [sessionId])

  useEffect(() => {
    const timer = window.setTimeout(() => loadSession(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [loadSession])

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="SESSION HISTORY"
        title={session?.sessionCode || 'Session details'}
        description="Read-only details for this monitoring session."
        actions={<Link className="button button-outline" to="/sessions"><ArrowLeft size={16} /> Back to history</Link>}
      />

      {loading && !session ? <LoadingSkeleton rows={5} className="panel p-5" /> : null}
      {loadError && !session && (
        <ErrorPanel
          title="Session details unavailable"
          message={loadError}
          onRetry={() => loadSession()}
          retryLabel="Retry"
        />
      )}
      {loadError && session && <div className="error-state" role="alert">{loadError}</div>}
      {session && (
        <>
          <section className="panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow">SESSION RECORD</p>
                <h2 className="text-lg font-semibold text-foreground">Session overview</h2>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={session.status} />
                <SourceBadge sourceType={session.sourceType} />
              </div>
            </div>
            <dl className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Patient</dt>
                <dd className="mt-1">
                  <Link className="text-link" to={`/patients/${encodeURIComponent(session.patientId)}`}>
                    {session.patientCode || 'View patient'}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Device</dt>
                <dd className="mt-1 text-sm text-foreground">{session.deviceCode || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Started</dt>
                <dd className="mt-1 text-sm text-foreground">{formatDateTime(session.startedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Ended</dt>
                <dd className="mt-1 text-sm text-foreground">{formatDateTime(session.endedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Duration</dt>
                <dd className="mt-1 text-sm text-foreground">{formatDuration(session.durationSeconds)}</dd>
              </div>
              <div className="flex items-end">
                <Link className="button button-primary button-small" to={`/sessions/${encodeURIComponent(session.id)}/report`}>
                  Open full report
                </Link>
              </div>
              {session.status === 'ACTIVE' && (
                <div className="flex items-end">
                  <Link className="button button-outline button-small" to={`/patients/${encodeURIComponent(session.patientId)}/monitoring`}>
                    Open active workspace
                  </Link>
                </div>
              )}
            </dl>
          </section>

          <div className="panel flex items-start gap-3 p-4 text-sm text-muted-foreground" role="note">
            <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>This page shows session details only. The full report (all stored readings, every model window and review notes) is built by the server and can be printed or saved as PDF.</span>
          </div>
        </>
      )}
    </div>
  )
}
