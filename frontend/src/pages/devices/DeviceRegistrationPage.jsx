import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, ArrowRight, Check, Cpu } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useMockApi } from '../../services/api/apiConfig'
import { registerDevice } from '../../services/deviceService'

const deviceRegistrationSchema = z.object({
  deviceType: z.enum(['PHYSICAL', 'SIMULATED'], { error: 'Select a supported device type.' }),
  deviceCode: z.string()
    .trim()
    .max(50, 'Device code must be 50 characters or fewer.')
    .refine((value) => !value || /^[A-Za-z0-9_-]{3,50}$/.test(value), {
      message: "Use 3–50 letters, numbers, '-' or '_'.",
    }),
  modelName: z.string().trim().max(100, 'Model name must be 100 characters or fewer.'),
  serialNumber: z.string().trim().max(100, 'Serial number must be 100 characters or fewer.'),
})

const editableRegistrationFields = new Set(['deviceCode', 'deviceType', 'modelName', 'serialNumber'])

export default function DeviceRegistrationPage() {
  const navigate = useNavigate()
  const mockMode = useMockApi
  const [createdDevice, setCreatedDevice] = useState(null)
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(deviceRegistrationSchema),
    defaultValues: { deviceType: 'SIMULATED', deviceCode: '', modelName: '', serialNumber: '' },
  })

  async function submitRegistration(values) {
    const payload = {
      deviceType: values.deviceType,
      deviceCode: values.deviceCode || undefined,
      modelName: values.modelName || undefined,
      serialNumber: values.serialNumber || undefined,
    }

    try {
      clearErrors()
      setCreatedDevice(await registerDevice(payload))
    } catch (submitError) {
      if (Array.isArray(submitError.fieldErrors)) {
        for (const item of submitError.fieldErrors) {
          if (editableRegistrationFields.has(item?.field)) {
            setError(item.field, { type: 'server', message: item.message })
          }
        }
      }
      setError('root.server', {
        type: 'server',
        message: submitError.message || 'The device could not be registered.',
      })
    }
  }

  if (createdDevice) {
    return (
      <div className="page-stack">
        <PageHeader
          eyebrow="DEVICE REGISTRATION"
          title="Device registered"
          description={mockMode ? 'The mock service created this device record.' : 'Spring Boot registered the device and returned its device code.'}
        />
        <section className="panel success-panel">
          <div className="success-check"><Check size={24} /></div>
          <span className="section-kicker">DEVICE READY</span>
          <h2>{createdDevice.modelName || createdDevice.deviceCode}</h2>
          <div className="created-patient-meta">
            <span>Device code</span>
            <strong>{createdDevice.deviceCode}</strong>
            <SourceBadge sourceType={createdDevice.deviceType} />
          </div>
          <p>
            Enrollment: <StatusBadge status={createdDevice.enrollmentStatus} />. Connectivity is reported by the service from device data; registration does not start a simulator.
          </p>
          <div className="success-actions">
            {createdDevice.active && createdDevice.enrollmentStatus === 'ENROLLED'
              ? (
                <button
                  className="button button-primary"
                  onClick={() => navigate(`/devices?deviceId=${encodeURIComponent(createdDevice.id)}`)}
                >
                  Assign device <ArrowRight size={16} />
                </button>
              )
              : <Link className="button button-primary" to={`/devices/${createdDevice.id}`}>Complete enrollment <ArrowRight size={16} /></Link>}
            <Link className="button button-outline" to={`/devices/${createdDevice.id}`}>View device</Link>
            <Link className="button button-ghost" to="/devices">Back to inventory</Link>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="DEVICE REGISTRATION"
        title="Register a device"
        description="Add a physical or simulated device to the inventory. Device type and code cannot be changed later."
        actions={<Link className="button button-outline" to="/devices"><ArrowLeft size={16} /> Back to devices</Link>}
      />
      <div className="form-page-grid">
        <form className="panel form-panel" onSubmit={handleSubmit(submitRegistration)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><Cpu size={19} /></div>
            <div><h2>Device details</h2><p>Only enter the inventory metadata accepted by the service.</p></div>
          </div>
          <div className="form-grid">
            <label className="form-field form-field-wide">
              <span>Device type <b>*</b></span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(errors.deviceType)}
                aria-describedby={errors.deviceType ? 'device-type-error' : undefined}
                {...register('deviceType')}
              >
                <option value="SIMULATED">Simulated — generated by the simulator worker</option>
                <option value="PHYSICAL">Physical — connected through supported hardware</option>
              </select>
              {errors.deviceType && <small id="device-type-error" className="field-error" role="alert">{errors.deviceType.message}</small>}
              <small className="field-help">Type is fixed after registration. Simulated devices start enrolled; physical devices start pending.</small>
            </label>
            <label className="form-field form-field-wide">
              <span>Device code <small>Optional</small></span>
              <input
                className="form-input"
                autoComplete="off"
                maxLength={50}
                placeholder="Leave blank to generate a code"
                aria-invalid={Boolean(errors.deviceCode)}
                aria-describedby={errors.deviceCode ? 'device-code-error' : 'device-code-help'}
                {...register('deviceCode')}
              />
              {errors.deviceCode
                ? <small id="device-code-error" className="field-error" role="alert">{errors.deviceCode.message}</small>
                : <small id="device-code-help" className="field-help">3–50 letters, numbers, hyphens, or underscores. The service stores it uppercase.</small>}
            </label>
            <label className="form-field">
              <span>Model name <small>Optional</small></span>
              <input
                className="form-input"
                maxLength={100}
                aria-invalid={Boolean(errors.modelName)}
                aria-describedby={errors.modelName ? 'device-model-error' : undefined}
                {...register('modelName')}
              />
              {errors.modelName && <small id="device-model-error" className="field-error" role="alert">{errors.modelName.message}</small>}
            </label>
            <label className="form-field">
              <span>Serial number <small>Optional</small></span>
              <input
                className="form-input"
                maxLength={100}
                aria-invalid={Boolean(errors.serialNumber)}
                aria-describedby={errors.serialNumber ? 'device-serial-error' : undefined}
                {...register('serialNumber')}
              />
              {errors.serialNumber && <small id="device-serial-error" className="field-error" role="alert">{errors.serialNumber.message}</small>}
            </label>
          </div>
          {errors.root?.server && <div className="form-error" role="alert">{errors.root.server.message}</div>}
          <div className="form-actions">
            <Link className="button button-ghost" to="/devices">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? <><span className="spinner" /> Registering...</> : <>Register device <ArrowRight size={16} /></>}
            </button>
          </div>
        </form>
        <aside className="form-aside">
          <span className="section-kicker">DEVICE LIFECYCLE</span>
          <h3>Registration does not activate data generation.</h3>
          <p>Enrollment and connectivity are independent states. Connectivity is set by incoming data, never by staff.</p>
          <div className="form-aside-line"><span className="aside-number">01</span><span>Device codes identify inventory records; they do not authenticate a sender.</span></div>
          <div className="form-aside-line"><span className="aside-number">02</span><span>Device type is permanent after registration.</span></div>
          <div className="form-aside-line"><span className="aside-number">03</span><span>{mockMode ? 'This registration writes mock data only.' : 'The configured Spring Boot service is authoritative.'}</span></div>
        </aside>
      </div>
    </div>
  )
}
