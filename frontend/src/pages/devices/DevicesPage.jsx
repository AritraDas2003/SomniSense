import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertTriangle, ArrowRight, Check, Cpu, Link2, Plus, Radio } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorPanel, LoadingSkeleton, NoResultsState, StaleDataBanner } from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useMockApi } from '../../services/api/apiConfig'
import { assignDevice, getDevices } from '../../services/deviceService'
import { getPatients } from '../../services/patientService'

const INVENTORY_PAGE_SIZE = 20

function formatLastSeen(value) {
  if (!value) return 'No connection reported'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function DevicesPage() {
  const mockMode = useMockApi
  const [searchParams] = useSearchParams()
  const requestedPatientId = searchParams.get('patientId') || ''
  const requestedDeviceId = searchParams.get('deviceId') || ''

  const [devicesPage, setDevicesPage] = useState({
    content: [],
    page: 0,
    size: INVENTORY_PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [page, setPage] = useState(0)
  const [filters, setFilters] = useState({
    q: '',
    deviceType: 'ALL',
    enrollmentStatus: 'ALL',
    active: 'ALL',
    connectivity: 'ALL',
  })
  const [sort, setSort] = useState({ sort: 'createdAt', direction: 'desc' })
  const [selectableDevices, setSelectableDevices] = useState([])
  const [patients, setPatients] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hasLoaded, setHasLoaded] = useState(false)
  const [assignment, setAssignment] = useState(null)
  const [pendingReplacement, setPendingReplacement] = useState(null)
  const [replacing, setReplacing] = useState(false)
  const requestController = useRef(null)

  const {
    register,
    trigger,
    getValues,
    setError: setFormError,
    clearErrors,
    setValue,
    control,
    formState: { errors: formErrors, isSubmitting },
  } = useForm({ defaultValues: { patientId: requestedPatientId, deviceId: requestedDeviceId } })

  const selectedPatientId = useWatch({ control, name: 'patientId' })
  const selectedDeviceId = useWatch({ control, name: 'deviceId' })
  const eligibleDevices = useMemo(
    () => selectableDevices.filter((device) => device.active && device.enrollmentStatus === 'ENROLLED'),
    [selectableDevices],
  )
  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId)
  const compatibleDevices = useMemo(
    () => eligibleDevices.filter((device) => !selectedPatient || device.deviceType === selectedPatient.sourceType),
    [eligibleDevices, selectedPatient],
  )

  const loadData = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setError('')
    try {
      const active = filters.active === 'ALL' ? undefined : filters.active === 'true'
      const [inventoryResponse, enrolledDevicesResponse, activePatientsResponse] = await Promise.all([
        getDevices({
          page,
          size: INVENTORY_PAGE_SIZE,
          q: filters.q,
          deviceType: filters.deviceType,
          enrollmentStatus: filters.enrollmentStatus,
          active,
          connectivity: filters.connectivity,
          ...sort,
          signal: controller.signal,
        }),
        getDevices({ active: true, enrollmentStatus: 'ENROLLED', page: 0, size: 100, signal: controller.signal }),
        getPatients({ status: 'ACTIVE', page: 0, size: 100, signal: controller.signal }),
      ])
      if (controller.signal.aborted) return
      setDevicesPage(inventoryResponse)
      setSelectableDevices(enrolledDevicesResponse?.content || [])
      setPatients(activePatientsResponse?.content || [])
      setHasLoaded(true)
    } catch (loadError) {
      if (controller.signal.aborted || loadError?.code === 'ERR_CANCELED' || loadError?.name === 'AbortError') return
      setError(loadError.message || 'Device inventory could not be loaded.')
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [filters, page, sort])

  useEffect(() => {
    const timer = window.setTimeout(() => loadData(), filters.q ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [filters.q, loadData])

  function handlePageChange(nextPage) {
    setPage(nextPage)
  }

  useEffect(() => {
    if (patients.some((patient) => patient.id === requestedPatientId)) {
      setValue('patientId', requestedPatientId, { shouldValidate: true })
    }
  }, [patients, requestedPatientId, setValue])

  useEffect(() => {
    if (eligibleDevices.some((device) => device.id === requestedDeviceId)) {
      setValue('deviceId', requestedDeviceId)
    }
  }, [eligibleDevices, requestedDeviceId, setValue])

  useEffect(() => {
    if (
      selectableDevices.length > 0
      && selectedDeviceId
      && !compatibleDevices.some((device) => device.id === selectedDeviceId)
    ) {
      setValue('deviceId', '')
    }
  }, [compatibleDevices, selectableDevices.length, selectedDeviceId, setValue])

  function handleFilterChange(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
    setPage(0)
  }

  function clearFilters() {
    setFilters({
      q: '',
      deviceType: 'ALL',
      enrollmentStatus: 'ALL',
      active: 'ALL',
      connectivity: 'ALL',
    })
    setPage(0)
  }

  async function submitAssignment(values, replaceExisting) {
    clearErrors('root.server')
    setPendingReplacement(null)
    try {
      const result = await assignDevice({
        deviceId: values.deviceId,
        patientId: values.patientId,
        replaceExisting,
      })
      setAssignment(result)
      setValue('deviceId', '')
      await loadData()
    } catch (assignError) {
      if (
        !replaceExisting
        && assignError?.status === 409
        && (assignError?.code === 'DEVICE_ALREADY_ASSIGNED'
          || assignError?.code === 'PATIENT_ALREADY_HAS_DEVICE')
      ) {
        setPendingReplacement({
          deviceId: values.deviceId,
          patientId: values.patientId,
          code: assignError.code,
          message: assignError.message,
        })
        return
      }
      setFormError('root.server', {
        type: 'server',
        message: assignError.message || 'The device could not be assigned.',
      })
    }
  }

  async function handleAssign(values) {
    await submitAssignment(values, false)
  }

  async function handleAssignmentFormSubmit(event) {
    event.preventDefault()
    if (await trigger()) {
      await handleAssign(getValues())
    }
  }

  async function handleConfirmReplacement() {
    if (!pendingReplacement) return
    setReplacing(true)
    try {
      await submitAssignment(
        {
          deviceId: pendingReplacement.deviceId,
          patientId: pendingReplacement.patientId,
        },
        true,
      )
    } finally {
      setReplacing(false)
    }
  }

  const inventoryDevices = devicesPage.content || []
  const totalPages = Math.max(1, devicesPage.totalPages || 1)

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="DEVICE MANAGEMENT"
        title="Devices"
        description="Review enrollment and connectivity, then assign an active, enrolled device to a matching patient."
        actions={<Link className="button button-primary" to="/devices/new"><Plus size={17} /> Register device</Link>}
      />
      {assignment && (
        <div className="success-inline" role="status">
          <Check size={18} />
          <div>
            <strong>{assignment.deviceCode} assigned to {assignment.patientCode}</strong>
            <span>{mockMode ? 'Assignment is recorded in mock data only.' : 'The configured Spring Boot service confirmed this assignment.'}</span>
          </div>
          <Link className="text-link" to={`/patients/${assignment.patientId}`}>Open patient <ArrowRight size={15} /></Link>
        </div>
      )}
      {error && !hasLoaded && (
        <ErrorPanel
          title="Device inventory unavailable"
          message={error}
          onRetry={() => loadData()}
          retryLabel="Retry"
        />
      )}
      {error && hasLoaded && <StaleDataBanner message={error} onRetry={() => loadData()} />}

      <div className="device-page-grid">
        <section className="panel assign-panel">
          <div className="panel-heading"><div><span className="section-kicker">ASSIGNMENT</span><h2>Connect a device</h2></div><span className="panel-heading-icon"><Link2 size={18} /></span></div>
          <p>Only active, enrolled devices can be assigned, and device type must match the patient’s source type.</p>
          <form onSubmit={handleAssignmentFormSubmit} className="assign-form" noValidate>
            <label className="form-field">
              <span>Patient <b>*</b></span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(formErrors.patientId)}
                aria-describedby={formErrors.patientId ? 'assign-patient-error' : undefined}
                {...register('patientId', { required: 'Select a patient.' })}
              >
                <option value="">Select a patient</option>
                {patients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.patientCode} · {patient.alias || patient.fullName} ({patient.sourceType}
                    {patient.currentDevice ? `, has ${patient.currentDevice.deviceCode}` : ''})
                  </option>
                ))}
              </select>
              {formErrors.patientId && <small id="assign-patient-error" className="field-error" role="alert">{formErrors.patientId.message}</small>}
            </label>
            <label className="form-field">
              <span>Enrolled device <b>*</b></span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(formErrors.deviceId)}
                aria-describedby={formErrors.deviceId ? 'assign-device-error' : undefined}
                {...register('deviceId', { required: 'Select an enrolled device.' })}
                disabled={loading || compatibleDevices.length === 0}
              >
                <option value="">
                  {compatibleDevices.length
                    ? 'Select a device'
                    : selectedPatient
                      ? `No active enrolled ${selectedPatient.sourceType.toLowerCase()} devices`
                      : 'No active enrolled devices'}
                </option>
                {compatibleDevices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.deviceCode} · {device.deviceType}
                    {device.currentAssignment ? ` (Assigned to ${device.currentAssignment.patientCode})` : ' (Unassigned)'}
                  </option>
                ))}
              </select>
              {!compatibleDevices.length && !loading && (
                <small className="field-help">
                  {selectedPatient
                    ? `No active, enrolled devices match this ${selectedPatient.sourceType.toLowerCase()} patient.`
                    : 'No active, enrolled devices are available.'}
                </small>
              )}
              {formErrors.deviceId && <small id="assign-device-error" className="field-error" role="alert">{formErrors.deviceId.message}</small>}
            </label>
            <button
              type="submit"
              className="button button-primary assign-submit"
              disabled={isSubmitting || replacing || loading || !compatibleDevices.length || !selectedPatientId || !selectedDeviceId}
            >
              {isSubmitting ? <><span className="spinner" /> Assigning...</> : <>Assign device <ArrowRight size={16} /></>}
            </button>
            {formErrors.root?.server && <div className="form-error assign-form-error" role="alert">{formErrors.root.server.message}</div>}
          </form>

          {pendingReplacement && (
            <div className="stale-banner assign-form-error" role="alertdialog" aria-labelledby="reassign-confirm-title" style={{ marginTop: 14 }}>
              <AlertTriangle size={18} />
              <div style={{ flex: 1 }}>
                <strong id="reassign-confirm-title">Existing assignment conflict — confirmation required</strong>
                <span>{pendingReplacement.message}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={replacing}
                  onClick={() => setPendingReplacement(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button-primary button-small"
                  disabled={replacing}
                  onClick={handleConfirmReplacement}
                >
                  {replacing ? 'Reassigning...' : 'Confirm reassignment'}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="panel device-note-panel">
          <div className="device-note-icon"><Radio size={19} /></div>
          <span className="section-kicker">CONNECTION STATUS</span>
          <h2>Online isn't a safety signal.</h2>
          <p>Connected means only that the system reports recent data arrival. It does not indicate a patient's medical status.</p>
          <div className="device-note-foot"><span className="environment-dot" /> {mockMode ? 'Demo inventory · not live device telemetry' : 'Connectivity status is computed from lastSeenAt by Spring Boot'}</div>
        </section>
      </div>

      <section className="panel inventory-panel">
        <div className="table-toolbar">
          <div><h2>Device inventory</h2><p>{loading ? 'Loading inventory...' : `${devicesPage.totalElements} devices registered${mockMode ? ' in mock data' : ''}`}</p></div>
          {mockMode && <span className="mock-pill">MOCK INVENTORY</span>}
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-border px-4 py-4">
          <label className="form-field min-w-[220px] flex-1">
            <span>Search devices</span>
            <input
              className="form-input"
              type="search"
              maxLength={100}
              value={filters.q}
              onChange={(event) => handleFilterChange('q', event.target.value)}
              placeholder="Code, model, or serial number"
            />
          </label>
          <label className="form-field min-w-[145px]">
            <span>Type</span>
            <select className="select-control form-select" value={filters.deviceType} onChange={(event) => handleFilterChange('deviceType', event.target.value)}>
              <option value="ALL">All types</option>
              <option value="PHYSICAL">Physical</option>
              <option value="SIMULATED">Simulated</option>
            </select>
          </label>
          <label className="form-field min-w-[160px]">
            <span>Enrollment</span>
            <select className="select-control form-select" value={filters.enrollmentStatus} onChange={(event) => handleFilterChange('enrollmentStatus', event.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="ENROLLED">Enrolled</option>
              <option value="SETUP_REQUIRED">Setup required</option>
            </select>
          </label>
          <label className="form-field min-w-[135px]">
            <span>Active</span>
            <select className="select-control form-select" value={filters.active} onChange={(event) => handleFilterChange('active', event.target.value)}>
              <option value="ALL">All devices</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </label>
          <label className="form-field min-w-[160px]">
            <span>Connectivity</span>
            <select className="select-control form-select" value={filters.connectivity} onChange={(event) => handleFilterChange('connectivity', event.target.value)}>
              <option value="ALL">All connectivity</option>
              <option value="CONNECTED">Connected</option>
              <option value="STALE">Stale</option>
              <option value="DISCONNECTED">Disconnected</option>
              <option value="UNKNOWN">Unknown</option>
            </select>
          </label>
          <label className="form-field min-w-[145px]">
            <span>Sort by</span>
            <select className="select-control form-select" value={sort.sort} onChange={(event) => setSort((current) => ({ ...current, sort: event.target.value }))}>
              <option value="createdAt">Date added</option>
              <option value="deviceCode">Device code</option>
              <option value="lastSeenAt">Last seen</option>
            </select>
          </label>
          <label className="form-field min-w-[120px]">
            <span>Direction</span>
            <select className="select-control form-select" value={sort.direction} onChange={(event) => setSort((current) => ({ ...current, direction: event.target.value }))}>
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </label>
          <button type="button" className="button button-outline button-small" onClick={clearFilters}>Clear filters</button>
        </div>
        {error && !hasLoaded ? null : loading && !hasLoaded ? (
          <LoadingSkeleton rows={4} className="p-5" />
        ) : (
          <>
            {inventoryDevices.length === 0 ? (
              filters.q || filters.deviceType !== 'ALL' || filters.enrollmentStatus !== 'ALL' || filters.active !== 'ALL' || filters.connectivity !== 'ALL'
                ? <NoResultsState title="No devices match these filters" description="Try changing or clearing the current device filters." onClear={clearFilters} />
                : <EmptyState
                    title="No devices registered"
                    description="Register a physical device or a simulated device to begin the device workflow."
                    icon={Cpu}
                    action={<Link className="button button-primary" to="/devices/new"><Plus size={16} /> Register device</Link>}
                  />
            ) : (
          <div className="table-scroll">
            <table className="data-table device-table">
              <thead><tr><th>Device</th><th>Type</th><th>Connectivity</th><th>Enrollment</th><th>Assigned patient</th><th>Last seen</th><th>Actions</th></tr></thead>
              <tbody>
                {inventoryDevices.map((device) => (
                  <tr key={device.id}>
                    <td><span className="device-code"><span className="device-table-icon"><Cpu size={15} /></span><span><Link className="text-link" to={`/devices/${device.id}`}><strong>{device.deviceCode}</strong></Link><small>{device.modelName || '—'}{device.serialNumber ? ` · ${device.serialNumber}` : ''}</small></span></span></td>
                    <td><SourceBadge sourceType={device.deviceType} /></td>
                    <td><StatusBadge status={device.connectivityStatus} /></td>
                    <td>
                      <StatusBadge status={device.enrollmentStatus} />
                      <small className="table-sub" style={{ display: 'block', marginTop: 4 }}>{device.active ? 'Active' : 'Inactive'}</small>
                    </td>
                    <td>
                      {device.currentAssignment ? (
                        <Link className="text-link" to={`/patients/${device.currentAssignment.patientId}`}>
                          {device.currentAssignment.patientCode}
                        </Link>
                      ) : (
                        <span className="table-sub">Unassigned</span>
                      )}
                    </td>
                    <td><span className="table-main">{formatLastSeen(device.lastSeenAt)}</span></td>
                    <td><Link className="button button-outline button-small" to={`/devices/${device.id}`}>Manage</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
            <div className="table-footer">
              <span>
                Showing {devicesPage.totalElements ? devicesPage.page * devicesPage.size + 1 : 0}–{Math.min((devicesPage.page + 1) * devicesPage.size, devicesPage.totalElements)} of {devicesPage.totalElements}
              </span>
              <div className="pagination">
                <button
                  className="button button-outline button-small"
                  disabled={page <= 0}
                  onClick={() => handlePageChange(Math.max(0, page - 1))}
                >
                  Previous
                </button>
                <span>Page {devicesPage.totalElements === 0 ? 1 : devicesPage.page + 1} of {totalPages}</span>
                <button
                  className="button button-outline button-small"
                  disabled={page + 1 >= totalPages || devicesPage.totalElements === 0}
                  onClick={() => handlePageChange(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      <p className="subtle-note"><Activity size={14} /> Device codes identify inventory records; they do not authenticate a sender.</p>
    </div>
  )
}
