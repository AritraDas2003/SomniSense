import { useCallback, useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, Check, Clock3, Save, ShieldAlert, UserRound } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog, ErrorPanel, LoadingSkeleton, StaleDataBanner } from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../hooks/useAuth'
import { useMockApi } from '../../services/api/apiConfig'
import {
  changePatientStatus,
  getPatient,
  updatePatientContact,
  updatePatientMedicalDetails,
  updatePatientProfile,
} from '../../services/patientService'
import {
  getTodayDateInputValue,
  patientContactSchema,
  patientMedicalDetailsSchema,
  patientProfileSchema,
} from './patientSchemas'

const contactFields = new Set([
  'phone',
  'email',
  'addressLine',
  'city',
  'state',
  'postalCode',
  'emergencyContactName',
  'emergencyContactPhone',
  'emergencyContactRelationship',
])
const medicalFields = new Set(['medicalHistory', 'sleepDisorder', 'medications', 'notes'])
const profileFields = new Set(['fullName', 'alias', 'dateOfBirth', 'gender'])

const emptyContact = {
  phone: '',
  email: '',
  addressLine: '',
  city: '',
  state: '',
  postalCode: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
}

const emptyMedicalDetails = {
  medicalHistory: '',
  sleepDisorder: '',
  medications: '',
  notes: '',
}

function FieldError({ error }) {
  return error ? <small className="field-error" role="alert">{error.message}</small> : null
}

function InputField({ label, optional = true, error, className = '', children }) {
  return (
    <label className={`form-field ${className}`}>
      <span>{label}{optional ? <small>Optional</small> : <b>*</b>}</span>
      {children}
      <FieldError error={error} />
    </label>
  )
}

function emptyStrings(values, defaults) {
  return Object.fromEntries(Object.keys(defaults).map((key) => [key, values?.[key] || '']))
}

function profileFormValues(patient) {
  return {
    fullName: patient.fullName || '',
    alias: patient.alias || '',
    dateOfBirth: patient.dateOfBirth || '',
    gender: patient.gender || '',
  }
}

function formatDate(value) {
  if (!value) return 'Not provided'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`))
}

function formatDateTime(value) {
  if (!value) return 'Not available'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function applyFieldErrors(fieldErrors, allowedFields, setError) {
  if (!Array.isArray(fieldErrors)) return
  for (const item of fieldErrors) {
    if (allowedFields.has(item?.field)) {
      setError(item.field, { type: 'server', message: item.message })
    }
  }
}

export default function PatientProfilePage() {
  const { patientId } = useParams()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const mockMode = useMockApi
  const requestController = useRef(null)
  const [patient, setPatient] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pendingStatus, setPendingStatus] = useState(null)
  const [statusPending, setStatusPending] = useState(false)

  const profileForm = useForm({
    resolver: zodResolver(patientProfileSchema),
    defaultValues: { fullName: '', alias: '', dateOfBirth: '', gender: '' },
  })
  const contactForm = useForm({
    resolver: zodResolver(patientContactSchema),
    defaultValues: emptyContact,
  })
  const medicalForm = useForm({
    resolver: zodResolver(patientMedicalDetailsSchema),
    defaultValues: emptyMedicalDetails,
  })
  const resetProfile = profileForm.reset
  const resetContact = contactForm.reset
  const resetMedical = medicalForm.reset

  const loadPatient = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setLoadError('')
    try {
      const response = await getPatient(patientId, { signal: controller.signal })
      if (!controller.signal.aborted) {
        resetProfile(profileFormValues(response))
        resetContact(emptyStrings(response.contact, emptyContact))
        resetMedical(emptyStrings(response.medicalDetails, emptyMedicalDetails))
        setPatient(response)
      }
    } catch (error) {
      if (!controller.signal.aborted && error?.code !== 'ERR_CANCELED' && error?.name !== 'AbortError') {
        setLoadError(error.message || 'The patient details could not be loaded.')
      }
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [patientId, resetProfile, resetContact, resetMedical])

  useEffect(() => {
    const timer = window.setTimeout(() => loadPatient(), 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [loadPatient])

  async function saveProfile(values) {
    profileForm.clearErrors()
    try {
      const updated = await updatePatientProfile(patientId, values)
      resetProfile(profileFormValues(updated))
      setPatient(updated)
      toast.success('Patient profile saved.')
    } catch (error) {
      applyFieldErrors(error.fieldErrors, profileFields, profileForm.setError)
      profileForm.setError('root.server', {
        type: 'server',
        message: error.message || 'The patient profile could not be saved.',
      })
    }
  }

  async function saveContact(values) {
    contactForm.clearErrors()
    try {
      const updated = await updatePatientContact(patientId, values)
      resetContact(emptyStrings(updated.contact, emptyContact))
      setPatient(updated)
      toast.success('Contact details saved.')
    } catch (error) {
      applyFieldErrors(error.fieldErrors, contactFields, contactForm.setError)
      contactForm.setError('root.server', {
        type: 'server',
        message: error.message || 'Contact details could not be saved.',
      })
    }
  }

  async function saveMedicalDetails(values) {
    medicalForm.clearErrors()
    try {
      const updated = await updatePatientMedicalDetails(patientId, values)
      resetMedical(emptyStrings(updated.medicalDetails, emptyMedicalDetails))
      setPatient(updated)
      toast.success('Medical details saved.')
    } catch (error) {
      applyFieldErrors(error.fieldErrors, medicalFields, medicalForm.setError)
      medicalForm.setError('root.server', {
        type: 'server',
        message: error.message || 'Medical details could not be saved.',
      })
    }
  }

  async function confirmStatusChange() {
    if (!pendingStatus) return
    setStatusPending(true)
    setActionError('')
    try {
      const updated = await changePatientStatus(patientId, pendingStatus)
      setPatient(updated)
      setPendingStatus(null)
      toast.success(pendingStatus === 'INACTIVE' ? 'Patient set to inactive.' : 'Patient reactivated.')
    } catch (error) {
      setActionError(error.message || 'The patient status could not be changed.')
      setPendingStatus(null)
    } finally {
      setStatusPending(false)
    }
  }

  if (loading && !patient) return <LoadingSkeleton rows={5} className="panel p-6" />

  if (!patient) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="PATIENT PROFILE" title="Patient unavailable" />
        <ErrorPanel
          title="Patient details could not be loaded"
          message={loadError || 'The patient record was not found.'}
          onRetry={() => loadPatient()}
        />
        <Link className="button button-outline w-fit" to="/patients"><ArrowLeft size={16} /> Back to patients</Link>
      </div>
    )
  }

  const activeSession = patient.activeSession
  const currentDevice = patient.currentDevice
  const latestReading = patient.latestReading

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="PATIENT PROFILE"
        title={patient.alias || patient.fullName}
        description="Review patient information, assigned equipment, and recent monitoring data."
        actions={<Link className="button button-outline" to="/patients"><ArrowLeft size={16} /> Back to patients</Link>}
      />
      {loadError && <StaleDataBanner message={loadError} onRetry={() => loadPatient()} />}
      {actionError && <div className="error-state" role="alert"><div><strong>Status was not changed</strong><p>{actionError}</p></div></div>}

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="device-table-icon"><UserRound size={18} /></div>
            <div>
              <h2 className="text-lg font-semibold">{patient.fullName}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Patient code <strong className="font-medium text-foreground">{patient.patientCode}</strong>
                {patient.alias && patient.alias !== patient.fullName ? ` · ${patient.alias}` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SourceBadge sourceType={patient.sourceType} />
            <StatusBadge status={patient.status} />
          </div>
        </div>

        <dl className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Date of birth</dt><dd className="mt-1 text-sm">{formatDate(patient.dateOfBirth)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Gender</dt><dd className="mt-1 text-sm">{patient.gender || 'Not provided'}</dd></div>
          <div>
            <dt className="text-xs text-muted-foreground">Assigned device</dt>
            <dd className="mt-1 text-sm">
              {currentDevice
                ? <Link className="text-link" to={`/devices/${encodeURIComponent(currentDevice.deviceId)}`}>{currentDevice.deviceCode}</Link>
                : 'No device assigned'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Latest SpO₂ / heart rate</dt>
            <dd className="mt-1 text-sm">
              {latestReading?.spo2 == null ? '—' : `${latestReading.spo2}%`}
              {' / '}
              {latestReading?.heartRate == null ? '—' : `${latestReading.heartRate} bpm`}
            </dd>
          </div>
          <div><dt className="text-xs text-muted-foreground">Created</dt><dd className="mt-1 text-sm">{formatDateTime(patient.createdAt)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Latest reading</dt><dd className="mt-1 text-sm">{formatDateTime(latestReading?.measuredAt)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Monitoring session</dt><dd className="mt-1 text-sm">{activeSession?.sessionCode || 'No active session'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Device connectivity</dt><dd className="mt-1 text-sm">{currentDevice?.connectivityStatus || 'Not available'} <span className="text-muted-foreground">· recent data only, not a medical-safety status</span></dd></div>
        </dl>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          <Link className="button button-outline" to={`/patients/${encodeURIComponent(patient.id)}/monitoring`}>
            <Clock3 size={16} /> {activeSession ? 'Open active monitoring' : 'Open monitoring workspace'}
          </Link>
          {currentDevice
            ? <Link className="button button-ghost" to={`/devices/${encodeURIComponent(currentDevice.deviceId)}`}>View device</Link>
            : patient.status === 'ACTIVE' && (
              <Link className="button button-primary" to={`/devices?patientId=${encodeURIComponent(patient.id)}`}>
                Assign a device <ArrowRight size={16} />
              </Link>
            )}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <form className="panel form-panel" onSubmit={profileForm.handleSubmit(saveProfile)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><Save size={18} /></div>
            <div><h2>Patient information</h2><p>Patient code and monitoring source are generated or fixed by the service.</p></div>
          </div>
          <div className="form-grid">
            <InputField label="Full name" optional={false} error={profileForm.formState.errors.fullName} className="form-field-wide">
              <input className="form-input" maxLength={150} autoComplete="name" aria-invalid={Boolean(profileForm.formState.errors.fullName)} {...profileForm.register('fullName')} />
            </InputField>
            <InputField label="Preferred name or alias" error={profileForm.formState.errors.alias}>
              <input className="form-input" maxLength={100} aria-invalid={Boolean(profileForm.formState.errors.alias)} {...profileForm.register('alias')} />
            </InputField>
            <InputField label="Date of birth" error={profileForm.formState.errors.dateOfBirth}>
              <input className="form-input" type="date" min="1900-01-01" max={getTodayDateInputValue()} aria-invalid={Boolean(profileForm.formState.errors.dateOfBirth)} {...profileForm.register('dateOfBirth')} />
            </InputField>
            <InputField label="Gender" error={profileForm.formState.errors.gender}>
              <select className="select-control form-select" aria-invalid={Boolean(profileForm.formState.errors.gender)} {...profileForm.register('gender')}>
                <option value="">Not provided</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
                <option value="UNDISCLOSED">Undisclosed</option>
              </select>
            </InputField>
          </div>
          {profileForm.formState.errors.root?.server && <div className="form-error" role="alert">{profileForm.formState.errors.root.server.message}</div>}
          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={profileForm.formState.isSubmitting}>
              {profileForm.formState.isSubmitting ? <><span className="spinner" /> Saving...</> : <>Save information <Check size={16} /></>}
            </button>
          </div>
        </form>

        <form className="panel form-panel" onSubmit={contactForm.handleSubmit(saveContact)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><Save size={18} /></div>
            <div><h2>Contact details</h2><p>Optional contact fields; saving replaces this complete block.</p></div>
          </div>
          <div className="form-grid">
            <InputField label="Phone" error={contactForm.formState.errors.phone}>
              <input className="form-input" type="tel" maxLength={25} autoComplete="tel" aria-invalid={Boolean(contactForm.formState.errors.phone)} {...contactForm.register('phone')} />
            </InputField>
            <InputField label="Email" error={contactForm.formState.errors.email}>
              <input className="form-input" type="email" maxLength={255} autoComplete="email" aria-invalid={Boolean(contactForm.formState.errors.email)} {...contactForm.register('email')} />
            </InputField>
            <InputField label="Address" error={contactForm.formState.errors.addressLine} className="form-field-wide">
              <input className="form-input" maxLength={500} autoComplete="street-address" aria-invalid={Boolean(contactForm.formState.errors.addressLine)} {...contactForm.register('addressLine')} />
            </InputField>
            <InputField label="City" error={contactForm.formState.errors.city}>
              <input className="form-input" maxLength={100} autoComplete="address-level2" aria-invalid={Boolean(contactForm.formState.errors.city)} {...contactForm.register('city')} />
            </InputField>
            <InputField label="State" error={contactForm.formState.errors.state}>
              <input className="form-input" maxLength={100} autoComplete="address-level1" aria-invalid={Boolean(contactForm.formState.errors.state)} {...contactForm.register('state')} />
            </InputField>
            <InputField label="Postal code" error={contactForm.formState.errors.postalCode}>
              <input className="form-input" maxLength={15} autoComplete="postal-code" aria-invalid={Boolean(contactForm.formState.errors.postalCode)} {...contactForm.register('postalCode')} />
            </InputField>
            <InputField label="Emergency contact name" error={contactForm.formState.errors.emergencyContactName}>
              <input className="form-input" maxLength={150} aria-invalid={Boolean(contactForm.formState.errors.emergencyContactName)} {...contactForm.register('emergencyContactName')} />
            </InputField>
            <InputField label="Emergency contact phone" error={contactForm.formState.errors.emergencyContactPhone}>
              <input className="form-input" type="tel" maxLength={25} aria-invalid={Boolean(contactForm.formState.errors.emergencyContactPhone)} {...contactForm.register('emergencyContactPhone')} />
            </InputField>
            <InputField label="Emergency contact relationship" error={contactForm.formState.errors.emergencyContactRelationship} className="form-field-wide">
              <input className="form-input" maxLength={50} aria-invalid={Boolean(contactForm.formState.errors.emergencyContactRelationship)} {...contactForm.register('emergencyContactRelationship')} />
            </InputField>
          </div>
          {contactForm.formState.errors.root?.server && <div className="form-error" role="alert">{contactForm.formState.errors.root.server.message}</div>}
          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={contactForm.formState.isSubmitting}>
              {contactForm.formState.isSubmitting ? <><span className="spinner" /> Saving...</> : <>Save contact <Check size={16} /></>}
            </button>
          </div>
        </form>

        <form className="panel form-panel xl:col-span-2" onSubmit={medicalForm.handleSubmit(saveMedicalDetails)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><Save size={18} /></div>
            <div><h2>Medical details</h2><p>Optional free-text information; the system does not interpret these notes.</p></div>
          </div>
          <div className="form-grid">
            <InputField label="Medical history" error={medicalForm.formState.errors.medicalHistory} className="form-field-wide">
              <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(medicalForm.formState.errors.medicalHistory)} {...medicalForm.register('medicalHistory')} />
            </InputField>
            <InputField label="Sleep disorder" error={medicalForm.formState.errors.sleepDisorder}>
              <input className="form-input" maxLength={150} aria-invalid={Boolean(medicalForm.formState.errors.sleepDisorder)} {...medicalForm.register('sleepDisorder')} />
            </InputField>
            <InputField label="Medications" error={medicalForm.formState.errors.medications} className="form-field-wide">
              <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(medicalForm.formState.errors.medications)} {...medicalForm.register('medications')} />
            </InputField>
            <InputField label="Notes" error={medicalForm.formState.errors.notes} className="form-field-wide">
              <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(medicalForm.formState.errors.notes)} {...medicalForm.register('notes')} />
            </InputField>
          </div>
          {patient.medicalDetails?.updatedAt && (
            <p className="mt-3 text-xs text-muted-foreground">Last updated {formatDateTime(patient.medicalDetails.updatedAt)}</p>
          )}
          {medicalForm.formState.errors.root?.server && <div className="form-error" role="alert">{medicalForm.formState.errors.root.server.message}</div>}
          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={medicalForm.formState.isSubmitting}>
              {medicalForm.formState.isSubmitting ? <><span className="spinner" /> Saving...</> : <>Save medical details <Check size={16} /></>}
            </button>
          </div>
        </form>
      </div>

      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Patient status</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {patient.status === 'ACTIVE'
                ? 'Inactive patients cannot receive new device assignments. An assigned device must be released first.'
                : 'Reactivating returns this patient to the active inventory.'}
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              className={`button ${patient.status === 'ACTIVE' ? 'button-outline' : 'button-primary'}`}
              onClick={() => setPendingStatus(patient.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')}
            >
              <ShieldAlert size={16} /> {patient.status === 'ACTIVE' ? 'Set inactive' : 'Reactivate patient'}
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">Only ADMIN staff can change patient status.</p>
          )}
        </div>
      </section>

      <p className="subtle-note">
        {mockMode ? 'Changes in mock mode are held in memory and reset on a hard reload.' : 'Patient data is managed by the Spring Boot API.'}
      </p>

      <ConfirmDialog
        open={Boolean(pendingStatus)}
        title={pendingStatus === 'INACTIVE' ? 'Set this patient inactive?' : 'Reactivate this patient?'}
        description={pendingStatus === 'INACTIVE'
          ? 'The server will reject this change if a device is still assigned. Patient records are never deleted.'
          : 'This restores the patient to active service. Their source type and patient code will not change.'}
        confirmLabel={pendingStatus === 'INACTIVE' ? 'Set inactive' : 'Reactivate patient'}
        onCancel={() => setPendingStatus(null)}
        onConfirm={confirmStatusChange}
        pending={statusPending}
      />
    </div>
  )
}
