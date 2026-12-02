import { useCallback, useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, ArrowRight, Check, Cpu, RotateCcw, Save, ShieldAlert } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog, ErrorPanel, LoadingSkeleton, StaleDataBanner } from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../hooks/useAuth'
import { useMockApi } from '../../services/api/apiConfig'
import {
  changeDeviceEnrollment,
  deactivateDevice,
  getDevice,
  releaseDeviceAssignment,
  reactivateDevice,
  updateDevice,
} from '../../services/deviceService'

const detailsSchema = z.object({
  modelName: z.string().trim().max(100, 'Model name must be 100 characters or fewer.'),
  serialNumber: z.string().trim().max(100, 'Serial number must be 100 characters or fewer.'),
})

const enrollmentSchema = z.object({
  enrollmentStatus: z.enum(['PENDING', 'ENROLLED', 'SETUP_REQUIRED'], {
    error: 'Select a supported enrollment status.',
  }),
})

const editableDetailsFields = new Set(['modelName', 'serialNumber'])

function formatLastSeen(value) {
  if (!value) return 'Never reported'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function DeviceDetailsPage() {
  const { deviceId } = useParams()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const mockMode = useMockApi
  const requestController = useRef(null)
  const [device, setDevice] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionPending, setActionPending] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)
  const [saved, setSaved] = useState(false)

  const {
    register: registerDetails,
    handleSubmit: handleDetailsSubmit,
    reset: resetDetails,
    setError: setDetailsError,
    clearErrors: clearDetailsErrors,
    formState: { errors: detailsErrors, isSubmitting: savingDetails },
  } = useForm({
    resolver: zodResolver(detailsSchema),
    defaultValues: { modelName: '', serialNumber: '' },
  })

  const {
    register: registerEnrollment,
    handleSubmit: handleEnrollmentSubmit,
    reset: resetEnrollment,
    setError: setEnrollmentError,
    clearErrors: clearEnrollmentErrors,
    formState: { errors: enrollmentErrors, isSubmitting: savingEnrollment },
  } = useForm({
    resolver: zodResolver(enrollmentSchema),
    defaultValues: { enrollmentStatus: 'PENDING' },
  })

  const loadDevice = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setLoadError('')
    try {
      const response = await getDevice(deviceId, { signal: controller.signal })
      if (!controller.signal.aborted) setDevice(response)
    } catch (error) {
      if (!controller.signal.aborted && error?.code !== 'ERR_CANCELED' && error?.name !== 'AbortError') {
        setLoadError(error.message || 'The device details could not be loaded.')
      }
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [deviceId])

  useEffect(() => {
    const timer = window.setTimeout(() => loadDevice(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [loadDevice])

  useEffect(() => {
    if (!device) return
    resetDetails({
      modelName: device.modelName || '',
      serialNumber: device.serialNumber || '',
    })
    resetEnrollment({ enrollmentStatus: device.enrollmentStatus })
  }, [device, resetDetails, resetEnrollment])

  async function saveDetails(values) {
    setSaved(false)
    clearDetailsErrors()
    try {
      const updatedDevice = await updateDevice(deviceId, values)
      setDevice(updatedDevice)
      setSaved(true)
    } catch (error) {
      if (Array.isArray(error.fieldErrors)) {
        for (const item of error.fieldErrors) {
          if (editableDetailsFields.has(item?.field)) {
            setDetailsError(item.field, { type: 'server', message: item.message })
          }
        }
      }
      setDetailsError('root.server', {
        type: 'server',
        message: error.message || 'The device details could not be saved.',
      })
    }
  }

  async function saveEnrollment(values) {
    clearEnrollmentErrors()
    try {
      const updatedDevice = await changeDeviceEnrollment(deviceId, values.enrollmentStatus)
      setDevice(updatedDevice)
      toast.success('Enrollment status updated.')
    } catch (error) {
      const fieldError = error.fieldErrors?.find((item) => item?.field === 'enrollmentStatus')
      if (fieldError) {
        setEnrollmentError('enrollmentStatus', { type: 'server', message: fieldError.message })
      }
      setEnrollmentError('root.server', {
        type: 'server',
        message: error.message || 'Enrollment status could not be updated.',
      })
    }
  }

  async function confirmLifecycleAction() {
    if (!pendingAction) return
    setActionPending(true)
    setActionError('')
    try {
      if (pendingAction === 'release') {
        await releaseDeviceAssignment(device.currentAssignment.assignmentId)
        setPendingAction(null)
        await loadDevice()
        toast.success('Device assignment released.')
        return
      }
      const updatedDevice = pendingAction === 'deactivate'
        ? await deactivateDevice(deviceId)
        : await reactivateDevice(deviceId)
      setDevice(updatedDevice)
      setPendingAction(null)
      toast.success(pendingAction === 'deactivate' ? 'Device deactivated.' : 'Device reactivated.')
    } catch (error) {
      setActionError(error.message || 'The device status could not be changed.')
      setPendingAction(null)
    } finally {
      setActionPending(false)
    }
  }

  if (loading && !device) {
    return <LoadingSkeleton rows={5} className="panel p-6" />
  }

  if (!device) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="DEVICE DETAILS" title="Device unavailable" />
        <ErrorPanel
          title="Device details could not be loaded"
          message={loadError || 'The device was not found.'}
          onRetry={() => loadDevice()}
          retryLabel="Try again"
        />
        <Link className="button button-outline w-fit" to="/devices"><ArrowLeft size={16} /> Back to devices</Link>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="DEVICE DETAILS"
        title={device.deviceCode}
        description="Review device metadata and manage the states supported by the device service."
        actions={<Link className="button button-outline" to="/devices"><ArrowLeft size={16} /> Back to devices</Link>}
      />
      {loadError && <StaleDataBanner message={loadError} onRetry={() => loadDevice()} />}
      {actionError && <div className="error-state" role="alert"><div><strong>Device action was not completed</strong><p>{actionError}</p></div></div>}
      {saved && <div className="success-inline" role="status"><Check size={18} /><div><strong>Device details saved</strong><span>{mockMode ? 'Changes are stored in mock data only.' : 'Spring Boot confirmed the update.'}</span></div></div>}

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="device-table-icon"><Cpu size={18} /></div>
            <div>
              <h2 className="text-lg font-semibold">{device.modelName || 'Device model not provided'}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{device.serialNumber || 'Serial number not provided'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SourceBadge sourceType={device.deviceType} />
            <StatusBadge status={device.active ? 'ACTIVE' : 'INACTIVE'} />
            <StatusBadge status={device.enrollmentStatus} />
            <StatusBadge status={device.connectivityStatus} />
          </div>
        </div>
        <dl className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Last seen</dt><dd className="mt-1 text-sm">{formatLastSeen(device.lastSeenAt)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Registered</dt><dd className="mt-1 text-sm">{formatLastSeen(device.createdAt)}</dd></div>
          <div>
            <dt className="text-xs text-muted-foreground">Current assignment</dt>
            <dd className="mt-1 text-sm">
              {device.currentAssignment
                ? <Link className="text-link" to={`/patients/${device.currentAssignment.patientId}`}>{device.currentAssignment.patientCode}</Link>
                : 'Unassigned'}
            </dd>
          </div>
          <div><dt className="text-xs text-muted-foreground">Connectivity meaning</dt><dd className="mt-1 text-sm">Recent data only; not a medical-safety status.</dd></div>
        </dl>
        {device.currentAssignment && (
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              className="button button-outline"
              to={`/patients/${encodeURIComponent(device.currentAssignment.patientId)}`}
            >
              Open patient <ArrowRight size={16} />
            </Link>
            <button
              type="button"
              className="button button-outline"
              disabled={actionPending}
              onClick={() => setPendingAction('release')}
            >
              Release assignment
            </button>
          </div>
        )}
        {!device.currentAssignment && device.active && device.enrollmentStatus === 'ENROLLED' && (
          <Link className="button button-outline mt-5" to={`/devices?deviceId=${encodeURIComponent(device.id)}`}>
            Assign device <ArrowRight size={16} />
          </Link>
        )}
        {!device.currentAssignment && (!device.active || device.enrollmentStatus !== 'ENROLLED') && (
          <p className="mt-4 text-sm text-muted-foreground">An active, enrolled device is required before it can be assigned.</p>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <form className="panel form-panel" onSubmit={handleDetailsSubmit(saveDetails)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><Save size={18} /></div>
            <div><h2>Edit device metadata</h2><p>Only model name and serial number can be changed.</p></div>
          </div>
          <div className="form-grid">
            <label className="form-field">
              <span>Model name <small>Optional</small></span>
              <input
                className="form-input"
                maxLength={100}
                aria-invalid={Boolean(detailsErrors.modelName)}
                aria-describedby={detailsErrors.modelName ? 'detail-model-error' : undefined}
                {...registerDetails('modelName')}
              />
              {detailsErrors.modelName && <small id="detail-model-error" className="field-error" role="alert">{detailsErrors.modelName.message}</small>}
            </label>
            <label className="form-field">
              <span>Serial number <small>Optional</small></span>
              <input
                className="form-input"
                maxLength={100}
                aria-invalid={Boolean(detailsErrors.serialNumber)}
                aria-describedby={detailsErrors.serialNumber ? 'detail-serial-error' : undefined}
                {...registerDetails('serialNumber')}
              />
              {detailsErrors.serialNumber && <small id="detail-serial-error" className="field-error" role="alert">{detailsErrors.serialNumber.message}</small>}
            </label>
          </div>
          {detailsErrors.root?.server && <div className="form-error" role="alert">{detailsErrors.root.server.message}</div>}
          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={savingDetails}>
              {savingDetails ? <><span className="spinner" /> Saving...</> : <>Save metadata <Check size={16} /></>}
            </button>
          </div>
        </form>

        <section className="panel form-panel">
          <div className="form-panel-title">
            <div className="form-panel-icon"><RotateCcw size={18} /></div>
            <div><h2>Enrollment</h2><p>Enrollment is separate from connectivity and active status.</p></div>
          </div>
          <form onSubmit={handleEnrollmentSubmit(saveEnrollment)} noValidate>
            <label className="form-field">
              <span>Enrollment status</span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(enrollmentErrors.enrollmentStatus)}
                aria-describedby={enrollmentErrors.enrollmentStatus ? 'enrollment-status-error' : undefined}
                {...registerEnrollment('enrollmentStatus')}
              >
                <option value="PENDING">Pending</option>
                <option value="ENROLLED">Enrolled</option>
                <option value="SETUP_REQUIRED">Setup required</option>
              </select>
              {enrollmentErrors.enrollmentStatus && <small id="enrollment-status-error" className="field-error" role="alert">{enrollmentErrors.enrollmentStatus.message}</small>}
            </label>
            {enrollmentErrors.root?.server && <div className="form-error" role="alert">{enrollmentErrors.root.server.message}</div>}
            <div className="form-actions">
              <button type="submit" className="button button-primary" disabled={savingEnrollment}>
                {savingEnrollment ? <><span className="spinner" /> Updating...</> : <>Update enrollment <ArrowRight size={16} /></>}
              </button>
            </div>
          </form>
        </section>
      </div>

      {isAdmin ? (
        <section className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Device service status</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Deactivation is blocked while this device has an active patient assignment.
              </p>
            </div>
            <button
              type="button"
              className={`button ${device.active ? 'button-outline' : 'button-primary'}`}
              onClick={() => setPendingAction(device.active ? 'deactivate' : 'reactivate')}
            >
              <ShieldAlert size={16} /> {device.active ? 'Deactivate device' : 'Reactivate device'}
            </button>
          </div>
        </section>
      ) : (
        <p className="subtle-note">Only ADMIN staff can deactivate or reactivate devices.</p>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction === 'release'
          ? 'Release this device assignment?'
          : pendingAction === 'deactivate'
            ? 'Deactivate this device?'
            : 'Reactivate this device?'}
        description={pendingAction === 'release'
          ? `This unassigns ${device.deviceCode} from ${device.currentAssignment?.patientCode || 'the patient'}. An active monitoring session must be ended first.`
          : pendingAction === 'deactivate'
            ? `This removes ${device.deviceCode} from service. The server will reject deactivation if it is currently assigned.`
            : `This returns ${device.deviceCode} to active service. Its enrollment and connectivity states are unchanged.`}
        confirmLabel={pendingAction === 'release'
          ? 'Release assignment'
          : pendingAction === 'deactivate'
            ? 'Deactivate device'
            : 'Reactivate device'}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmLifecycleAction}
        pending={actionPending}
      />
    </div>
  )
}
