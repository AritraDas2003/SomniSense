import { useMemo, useState } from 'react'
import { ArrowUpRight, BedDouble, Search, SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SourceBadge, StatusBadge } from './StatusBadge'

function formatTime(value) {
  if (!value) return 'No readings yet'
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function getPatientInitials(fullName) {
  return (fullName || '?')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export default function PatientsTable({
  patients = [],
  compact = false,
  pageInfo = null,
  onPageChange = null,
  filters = null,
  onFiltersChange = null,
  sort = 'createdAt',
  direction = 'desc',
  onSortChange = null,
  totalCount = null,
  workspaceLabel = 'in workspace',
}) {
  const [localQuery, setLocalQuery] = useState('')
  const [localSource, setLocalSource] = useState('ALL')
  const [localStatus, setLocalStatus] = useState('ALL')

  const isServerDriven = Boolean(pageInfo && onFiltersChange)
  const query = isServerDriven ? filters?.q ?? '' : localQuery
  const sourceFilter = isServerDriven ? filters?.sourceType ?? 'ALL' : localSource
  const statusFilter = isServerDriven ? filters?.status ?? 'ALL' : localStatus

  const visiblePatients = useMemo(() => {
    if (isServerDriven) return patients
    return patients.filter((patient) => {
      const searchText = `${patient.patientCode} ${patient.fullName} ${patient.alias || ''}`.toLowerCase()
      const matchesQuery = searchText.includes(query.trim().toLowerCase())
      const matchesSource = sourceFilter === 'ALL' || patient.sourceType === sourceFilter
      const matchesStatus = statusFilter === 'ALL' || patient.status === statusFilter
      return matchesQuery && matchesSource && matchesStatus
    })
  }, [isServerDriven, patients, query, sourceFilter, statusFilter])

  const totalElements = isServerDriven ? pageInfo.totalElements : visiblePatients.length
  const currentPage = isServerDriven ? pageInfo.page : 0
  const pageSize = isServerDriven ? pageInfo.size : Math.max(1, visiblePatients.length)
  const totalPages = isServerDriven ? Math.max(1, pageInfo.totalPages || 1) : 1
  const displayedRows = compact ? visiblePatients.slice(0, 4) : visiblePatients
  const hasActiveFilters = Boolean(query.trim() || sourceFilter !== 'ALL' || statusFilter !== 'ALL')
  const allPatientCount = totalCount ?? pageInfo?.totalElements ?? patients.length
  const isEmptyDatabase = allPatientCount === 0 && !hasActiveFilters

  function handleQueryChange(nextQuery) {
    if (isServerDriven) {
      onFiltersChange({ q: nextQuery, sourceType: sourceFilter, status: statusFilter })
    } else {
      setLocalQuery(nextQuery)
    }
  }

  function handleSourceChange(nextSource) {
    if (isServerDriven) {
      onFiltersChange({ q: query, sourceType: nextSource, status: statusFilter })
    } else {
      setLocalSource(nextSource)
    }
  }

  function handleStatusChange(nextStatus) {
    if (isServerDriven) {
      onFiltersChange({ q: query, sourceType: sourceFilter, status: nextStatus })
    } else {
      setLocalStatus(nextStatus)
    }
  }

  function clearFilters() {
    if (isServerDriven) {
      onFiltersChange({ q: '', sourceType: 'ALL', status: 'ALL' })
      return
    }

    setLocalQuery('')
    setLocalSource('ALL')
    setLocalStatus('ALL')
  }

  function handleSortChange(event) {
    const [nextSort, nextDirection] = event.target.value.split(':')
    onSortChange(nextSort, nextDirection)
  }

  return (
    <section className="panel patient-table-panel">
      <div className="table-toolbar max-[1120px]:!flex-col max-[1120px]:!items-start">
        <div className="table-toolbar-title">
          <div>
            <h2>{compact ? 'Patients at a glance' : 'Patient directory'}</h2>
            <p>{totalElements} records {workspaceLabel}</p>
          </div>
        </div>
        <div className="table-filters max-[1120px]:!w-full max-[1120px]:!flex-wrap max-[1120px]:!justify-start">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label="Search patients"
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              placeholder="Search patients..."
            />
          </label>
          <select
            aria-label="Filter by source"
            className="select-control filter-select"
            value={sourceFilter}
            onChange={(event) => handleSourceChange(event.target.value)}
          >
            <option value="ALL">All sources</option>
            <option value="SIMULATED">Simulated</option>
            <option value="PHYSICAL">Physical</option>
          </select>
          <select
            aria-label="Filter by patient status"
            className="select-control filter-select"
            value={statusFilter}
            onChange={(event) => handleStatusChange(event.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          {onSortChange && (
            <select
              aria-label="Sort patients"
              className="select-control filter-select"
              value={`${sort}:${direction}`}
              onChange={handleSortChange}
            >
              <option value="createdAt:desc">Newest first</option>
              <option value="createdAt:asc">Oldest first</option>
              <option value="patientCode:asc">Patient code A–Z</option>
              <option value="fullName:asc">Name A–Z</option>
            </select>
          )}
        </div>
      </div>

      {displayedRows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          {isEmptyDatabase ? (
            <>
              <BedDouble className="size-6 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">No patients yet</h3>
                <p className="max-w-xl text-sm text-muted-foreground">
                  Add a patient to start monitoring, or review the device inventory for available equipment.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Link className="button button-primary button-small" to="/patients/new">Add patient</Link>
                <Link className="button button-outline button-small" to="/devices">View devices</Link>
              </div>
            </>
          ) : hasActiveFilters ? (
            <>
              <SearchX className="size-6 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">No patients match these filters</h3>
                <p className="text-sm text-muted-foreground">Try a different search or clear the current filters.</p>
              </div>
              <button type="button" className="button button-outline button-small" onClick={clearFilters}>
                Clear filters
              </button>
            </>
          ) : (
            <>
              <SearchX className="size-6 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">No patients on this page</h3>
                <p className="text-sm text-muted-foreground">Use pagination to choose another page.</p>
              </div>
            </>
          )}
        </div>
      ) : (
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Patient</th>
              <th>Source</th>
              <th>Device / session</th>
              <th>SpO₂</th>
              <th>Heart rate</th>
              <th>Latest reading / link</th>
              <th>Model status</th>
              <th><span className="sr-only">Open patient</span></th>
            </tr>
          </thead>
          <tbody>
            {displayedRows.map((patient) => (
              <tr key={patient.id}>
                <td>
                  <Link className="patient-cell-link" to={`/patients/${patient.id}`}>
                    <span className="patient-avatar">{getPatientInitials(patient.fullName)}</span>
                    <span className="patient-cell-copy">
                      <strong>{patient.alias || patient.fullName}</strong>
                      <small>{patient.patientCode}{patient.status === 'INACTIVE' ? ' · Inactive' : ''}</small>
                    </span>
                  </Link>
                </td>
                <td><SourceBadge sourceType={patient.sourceType} /></td>
                <td>
                  <span className="table-main">{patient.currentDevice?.deviceCode || 'Not assigned'}</span>
                  <small className="table-sub">
                    {patient.activeSession
                      ? `Session active (${patient.activeSession.sessionCode})`
                      : patient.currentDevice
                        ? 'No active session'
                        : '—'}
                  </small>
                </td>
                <td>
                  <span className="metric-value">
                    {patient.latestReading?.spo2 == null ? '—' : `${patient.latestReading.spo2}%`}
                  </span>
                </td>
                <td>
                  <span className="metric-value">
                    {patient.latestReading?.heartRate == null ? '—' : `${patient.latestReading.heartRate} bpm`}
                  </span>
                </td>
                <td>
                  <span className="table-main">{formatTime(patient.latestReading?.measuredAt)}</span>
                  <StatusBadge
                    status={patient.currentDevice?.connectivityStatus || 'UNKNOWN'}
                    className="table-freshness"
                  />
                </td>
                <td>
                  {patient.reviewStatus
                    ? <StatusBadge status={patient.reviewStatus} />
                    : <span className="table-sub">Unavailable</span>}
                </td>
                <td>
                  <Link
                    className="table-open-link"
                    to={`/patients/${patient.id}`}
                    aria-label={`Open ${patient.alias || patient.fullName}`}
                  >
                    <ArrowUpRight size={17} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {!compact && isServerDriven && (
        <div className="table-footer">
          <span>
            Showing {totalElements ? currentPage * pageSize + 1 : 0}–{Math.min((currentPage + 1) * pageSize, totalElements)} of {totalElements}
          </span>
          <div className="pagination">
            <button
              className="button button-outline button-small"
              disabled={currentPage <= 0}
              onClick={() => onPageChange(currentPage - 1)}
            >
              Previous
            </button>
            <span>Page {totalElements === 0 ? 1 : currentPage + 1} of {totalPages}</span>
            <button
              className="button button-outline button-small"
              disabled={currentPage + 1 >= totalPages || totalElements === 0}
              onClick={() => onPageChange(currentPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
