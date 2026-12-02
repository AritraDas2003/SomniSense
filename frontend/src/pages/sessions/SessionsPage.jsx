import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, ArrowRight, CalendarClock, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  EmptyState,
  ErrorPanel,
  LoadingSkeleton,
  NoResultsState,
  StaleDataBanner,
} from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useMockApi } from '../../services/api/apiConfig'
import { cancelSession, endSession, getPatients, getSessions } from '../../services/patientService'

const SESSION_PAGE_SIZE = 20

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

function dateBoundary(value, exclusiveEnd = false) {
  if (!value) return undefined
  const date = new Date(`${value}T00:00:00`)
  if (exclusiveEnd) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

export default function SessionsPage() {
  const mockMode = useMockApi
  const requestController = useRef(null)
  const patientSearchController = useRef(null)
  const [sessionsPage, setSessionsPage] = useState({
    content: [],
    page: 0,
    size: SESSION_PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [filters, setFilters] = useState({ patientId: '', status: 'ALL', startedFrom: '', startedTo: '' })
  const [patientSearch, setPatientSearch] = useState('')
  const [patientResults, setPatientResults] = useState([])
  const [selectedPatient, setSelectedPatient] = useState(null)
  const [patientSearchError, setPatientSearchError] = useState('')
  const [patientSearchLoading, setPatientSearchLoading] = useState(false)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pendingAction, setPendingAction] = useState(null)
  const [actionPending, setActionPending] = useState(false)

  const dateRangeError = filters.startedFrom
    && filters.startedTo
    && filters.startedFrom > filters.startedTo
    ? 'The start date must be on or before the end date.'
    : ''

  const loadSessions = useCallback(async () => {
    requestController.current?.abort()
    if (dateRangeError) {
      setLoading(false)
      setLoadError(dateRangeError)
      return
    }

    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setLoadError('')
    try {
      const response = await getSessions({
        page,
        size: SESSION_PAGE_SIZE,
        patientId: filters.patientId,
        status: filters.status,
        startedFrom: dateBoundary(filters.startedFrom),
        startedTo: dateBoundary(filters.startedTo, true),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setSessionsPage(response)
      setHasLoaded(true)
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setLoadError(error.message || 'Monitoring sessions could not be loaded.')
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [dateRangeError, filters, page])

  useEffect(() => {
    const timer = window.setTimeout(() => loadSessions(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [loadSessions])

  useEffect(() => () => patientSearchController.current?.abort(), [])

  async function findPatients() {
    const query = patientSearch.trim()
    if (!query) {
      setPatientResults([])
      setPatientSearchError('Enter a patient name or code to search.')
      return
    }

    patientSearchController.current?.abort()
    const controller = new AbortController()
    patientSearchController.current = controller
    setPatientSearchLoading(true)
    setPatientSearchError('')
    try {
      const response = await getPatients({ q: query, page: 0, size: 20, signal: controller.signal })
      if (controller.signal.aborted) return
      const results = response?.content || []
      setPatientResults(results)
      setPatientSearchError(results.length ? '' : 'No patients matched that search.')
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setPatientResults([])
      setPatientSearchError(error.message || 'Patients could not be searched.')
    } finally {
      if (!controller.signal.aborted && patientSearchController.current === controller) {
        setPatientSearchLoading(false)
        patientSearchController.current = null
      }
    }
  }

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
    setPage(0)
  }

  function clearFilters() {
    patientSearchController.current?.abort()
    setFilters({ patientId: '', status: 'ALL', startedFrom: '', startedTo: '' })
    setPatientSearch('')
    setPatientResults([])
    setSelectedPatient(null)
    setPatientSearchError('')
    setPatientSearchLoading(false)
    setPage(0)
  }

  async function confirmSessionAction() {
    if (!pendingAction) return
    setActionPending(true)
    setActionError('')
    try {
      if (pendingAction.type === 'end') {
        await endSession(pendingAction.session.id)
        toast.success('Monitoring session ended.')
      } else {
        await cancelSession(pendingAction.session.id)
        toast.success('Monitoring session cancelled.')
      }
      setPendingAction(null)
      await loadSessions()
    } catch (error) {
      setActionError(error.message || 'The monitoring session could not be updated.')
      setPendingAction(null)
    } finally {
      setActionPending(false)
    }
  }

  const sessions = sessionsPage.content || []
  const totalElements = sessionsPage.totalElements || 0
  const totalPages = Math.max(1, sessionsPage.totalPages || 0)
  const hasFilters = Boolean(filters.patientId)
    || filters.status !== 'ALL'
    || Boolean(filters.startedFrom || filters.startedTo)
  const firstResult = totalElements ? page * SESSION_PAGE_SIZE + 1 : 0
  const lastResult = Math.min((page + 1) * SESSION_PAGE_SIZE, totalElements)

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="MONITORING"
        title="Monitoring Sessions"
        description="Review session status and lifecycle. Start a session from a patient’s monitoring workspace after confirming an active device assignment."
        actions={(
          <>
            <button type="button" className="button button-outline" onClick={() => loadSessions()} disabled={loading}>
              <RefreshCw size={16} /> Refresh
            </button>
            <Link className="button button-primary" to="/patients">
              Choose patient <ArrowRight size={16} />
            </Link>
          </>
        )}
      />

      <div className="panel flex items-start gap-3 p-4 text-sm text-muted-foreground" role="note">
        <Activity className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>Starting a monitoring session does not start the simulator. Simulator controls remain a separate action.</span>
      </div>

      <div className="panel flex items-start gap-3 p-4 text-sm text-muted-foreground" role="note">
        <Activity className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span><strong className="text-foreground">Open a session's report for the complete record.</strong> The report is built by the server from every stored reading and model window, and can be printed or saved as PDF. This list shows session details only.</span>
      </div>

      {actionError && <div className="error-state" role="alert"><div><strong>Session action was not completed</strong><p>{actionError}</p></div></div>}
      {loadError && !hasLoaded && (
        <ErrorPanel
          title="Monitoring sessions unavailable"
          message={loadError}
          onRetry={() => loadSessions()}
          retryLabel="Retry"
        />
      )}
      {loadError && hasLoaded && <StaleDataBanner message={loadError} onRetry={() => loadSessions()} />}

      <section className="panel overflow-hidden">
        <div className="table-toolbar">
          <div>
            <h2>Session history</h2>
            <p>{loading ? 'Loading sessions...' : `${totalElements} session${totalElements === 1 ? '' : 's'}${mockMode ? ' in mock data' : ''}`}</p>
          </div>
          {mockMode && <span className="mock-pill">MOCK SESSIONS</span>}
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-border px-4 py-4">
          <label className="form-field min-w-[220px]">
            <span>Find patient by name or code</span>
            <input
              className="form-input"
              type="search"
              value={patientSearch}
              onChange={(event) => setPatientSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  findPatients()
                }
              }}
              placeholder="Name or patient code"
            />
          </label>
          <button
            type="button"
            className="button button-outline button-small"
            onClick={() => findPatients()}
            disabled={patientSearchLoading}
          >
            <Search size={15} /> {patientSearchLoading ? 'Searching...' : 'Find patient'}
          </button>
          {(patientResults.length > 0 || selectedPatient) && (
            <label className="form-field min-w-[220px]">
              <span>Filter by patient</span>
              <select
                className="select-control form-select"
                value={filters.patientId}
                onChange={(event) => {
                  const patient = patientResults.find((result) => result.id === event.target.value)
                    || (selectedPatient?.id === event.target.value ? selectedPatient : null)
                  setSelectedPatient(patient)
                  updateFilter('patientId', patient?.id || '')
                }}
              >
                <option value="">All patients</option>
                {selectedPatient && !patientResults.some((result) => result.id === selectedPatient.id) && (
                  <option value={selectedPatient.id}>{selectedPatient.patientCode} — {selectedPatient.fullName}</option>
                )}
                {patientResults.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.patientCode} — {patient.fullName}
                  </option>
                ))}
              </select>
            </label>
          )}
          {patientSearchError && <p className="field-error w-full" role="alert">{patientSearchError}</p>}
          <label className="form-field min-w-[170px]">
            <span>Status</span>
            <select
              className="select-control form-select"
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ENDED">Ended</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </label>
          <label className="form-field min-w-[170px]">
            <span>Started from</span>
            <input
              className="form-input"
              type="date"
              value={filters.startedFrom}
              onChange={(event) => updateFilter('startedFrom', event.target.value)}
            />
          </label>
          <label className="form-field min-w-[170px]">
            <span>Started through</span>
            <input
              className="form-input"
              type="date"
              value={filters.startedTo}
              onChange={(event) => updateFilter('startedTo', event.target.value)}
            />
          </label>
          {hasFilters && (
            <button type="button" className="button button-outline button-small" onClick={clearFilters}>
              Clear filters
            </button>
          )}
          {dateRangeError && <p className="field-error w-full" role="alert">{dateRangeError}</p>}
        </div>

        {loading && !hasLoaded ? (
          <LoadingSkeleton rows={5} className="p-5" />
        ) : !sessions.length ? (
          hasFilters
            ? <NoResultsState title="No sessions match these filters" description="Change the status or date range and try again." onClear={clearFilters} />
            : <EmptyState
                title="No monitoring sessions yet"
                description="Choose an active patient, confirm the assigned device, then start monitoring from that patient’s workspace."
                icon={CalendarClock}
                action={<Link className="button button-primary" to="/patients">Choose patient <ArrowRight size={16} /></Link>}
              />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-y border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Session</th>
                    <th className="px-4 py-3 font-medium">Patient</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                    <th className="px-4 py-3 font-medium">Device</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Started</th>
                    <th className="px-4 py-3 font-medium">Ended</th>
                    <th className="px-4 py-3 font-medium">Duration</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => (
                    <tr key={session.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-3">
                        <strong className="block font-medium text-foreground">{session.sessionCode}</strong>
                        <span className="text-xs text-muted-foreground">{session.id}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Link className="text-link" to={`/patients/${encodeURIComponent(session.patientId)}`}>
                          {session.patientCode || 'Patient'}
                        </Link>
                      </td>
                      <td className="px-4 py-3"><SourceBadge sourceType={session.sourceType} /></td>
                      <td className="px-4 py-3">{session.deviceCode || '—'}</td>
                      <td className="px-4 py-3"><StatusBadge status={session.status} /></td>
                      <td className="px-4 py-3">{formatDateTime(session.startedAt)}</td>
                      <td className="px-4 py-3">{formatDateTime(session.endedAt)}</td>
                      <td className="px-4 py-3">{formatDuration(session.durationSeconds)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link className="button button-outline button-small" to={`/sessions/${encodeURIComponent(session.id)}`}>
                            View
                          </Link>
                          <Link className="button button-outline button-small" to={`/sessions/${encodeURIComponent(session.id)}/report`}>
                            Report
                          </Link>
                          {session.status === 'ACTIVE' && (
                            <Link
                              className="button button-outline button-small"
                              to={`/patients/${encodeURIComponent(session.patientId)}/monitoring`}
                            >
                              Open workspace
                            </Link>
                          )}
                          {session.status === 'ACTIVE' && (
                            <>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={actionPending}
                                onClick={() => setPendingAction({ type: 'end', session })}
                                aria-label={`End ${session.sessionCode}`}
                              >
                                End
                              </button>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={actionPending}
                                onClick={() => setPendingAction({ type: 'cancel', session })}
                                aria-label={`Cancel ${session.sessionCode}`}
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-muted-foreground">
              <span>Showing {firstResult}–{lastResult} of {totalElements}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={loading || page === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </button>
                <span>Page {page + 1} of {totalPages}</span>
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={loading || page + 1 >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.type === 'end' ? 'End this monitoring session?' : 'Cancel this monitoring session?'}
        description={pendingAction?.type === 'end'
          ? `${pendingAction?.session.sessionCode} will be marked ENDED. Recorded readings are retained, and any simulator run is stopped separately by the backend.`
          : `${pendingAction?.session.sessionCode} will be marked CANCELLED. Use this when the session was started by mistake; recorded readings are retained.`}
        confirmLabel={pendingAction?.type === 'end' ? 'End session' : 'Confirm cancel'}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmSessionAction}
        pending={actionPending}
      />
    </div>
  )
}