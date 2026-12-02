import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, Check, UserRoundPlus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import PageHeader from '../../components/common/PageHeader'
import { SourceBadge, StatusBadge } from '../../components/common/StatusBadge'
import { useMockApi } from '../../services/api/apiConfig'
import { createPatient } from '../../services/patientService'
import { getTodayDateInputValue, patientCreateSchema } from './patientSchemas'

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

const patientFormFields = new Set([
  'fullName',
  'alias',
  'dateOfBirth',
  'gender',
  'sourceType',
  'contact.phone',
  'contact.email',
  'contact.addressLine',
  'contact.city',
  'contact.state',
  'contact.postalCode',
  'contact.emergencyContactName',
  'contact.emergencyContactPhone',
  'contact.emergencyContactRelationship',
  'medicalDetails.medicalHistory',
  'medicalDetails.sleepDisorder',
  'medicalDetails.medications',
  'medicalDetails.notes',
])

function FieldError({ id, error }) {
  return error
    ? <small id={id} className="field-error" role="alert">{error.message}</small>
    : null
}

function renderServerFieldErrors(fieldErrors, setError) {
  if (!Array.isArray(fieldErrors)) return
  for (const item of fieldErrors) {
    if (patientFormFields.has(item?.field)) {
      setError(item.field, { type: 'server', message: item.message })
    }
  }
}

export default function AddPatientPage() {
  const navigate = useNavigate()
  const mockMode = useMockApi
  const [createdPatient, setCreatedPatient] = useState(null)
  const {
    register,
    handleSubmit: handleFormSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(patientCreateSchema),
    defaultValues: {
      fullName: '',
      alias: '',
      dateOfBirth: '',
      gender: '',
      sourceType: 'SIMULATED',
      contact: emptyContact,
      medicalDetails: emptyMedicalDetails,
    },
  })

  async function handleSubmit(values) {
    try {
      const patient = await createPatient(values)
      setCreatedPatient(patient)
    } catch (submitError) {
      renderServerFieldErrors(submitError.fieldErrors, setError)
      setError('root.server', {
        type: 'server',
        message: submitError.message || 'The patient could not be created.',
      })
    }
  }

  if (createdPatient) {
    return (
      <div className="page-stack">
        <PageHeader
          eyebrow="PATIENT REGISTRATION"
          title="Patient added"
          description={mockMode ? 'The mock service created this record and generated its patient code.' : 'The service created this record and returned its patient code.'}
        />
        <section className="panel success-panel">
          <div className="success-check"><Check size={24} /></div>
          <span className="section-kicker">RECORD CREATED</span>
          <h2>{createdPatient.alias || createdPatient.fullName}</h2>
          <div className="created-patient-meta">
            <span>Patient code</span>
            <strong>{createdPatient.patientCode}</strong>
            <SourceBadge sourceType={createdPatient.sourceType} />
            <StatusBadge status={createdPatient.status} />
          </div>
          <p>Assign a matching enrolled device to continue. No measurements were created during registration.</p>
          <div className="success-actions">
            <button type="button" className="button button-primary" onClick={() => navigate(`/devices?patientId=${encodeURIComponent(createdPatient.id)}`)}>
              Assign a device <ArrowRight size={16} />
            </button>
            <Link className="button button-outline" to={`/patients/${createdPatient.id}`}>View patient</Link>
            <Link className="button button-ghost" to="/patients">Patient directory</Link>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="PATIENT REGISTRATION"
        title="Add a patient"
        description="Create a patient record. Only the name and monitoring source are required."
        actions={<Link className="button button-outline" to="/patients"><ArrowLeft size={16} /> Back to patients</Link>}
      />
      <div className="form-page-grid">
        <form className="panel form-panel" onSubmit={handleFormSubmit(handleSubmit)} noValidate>
          <div className="form-panel-title">
            <div className="form-panel-icon"><UserRoundPlus size={19} /></div>
            <div><h2>Patient details</h2><p>The service generates the patient code after registration.</p></div>
          </div>
          <div className="form-grid">
            <label className="form-field form-field-wide">
              <span>Full name <b>*</b></span>
              <input
                className="form-input"
                autoComplete="name"
                maxLength={150}
                placeholder="Enter patient's full name"
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? 'patient-name-error' : undefined}
                {...register('fullName')}
              />
              <FieldError id="patient-name-error" error={errors.fullName} />
            </label>
            <label className="form-field">
              <span>Preferred name or alias <small>Optional</small></span>
              <input
                className="form-input"
                maxLength={100}
                placeholder="Name used in the workspace"
                aria-invalid={Boolean(errors.alias)}
                aria-describedby={errors.alias ? 'patient-alias-error' : undefined}
                {...register('alias')}
              />
              <FieldError id="patient-alias-error" error={errors.alias} />
            </label>
            <label className="form-field">
              <span>Date of birth <small>Optional</small></span>
              <input
                className="form-input"
                type="date"
                min="1900-01-01"
                max={getTodayDateInputValue()}
                aria-invalid={Boolean(errors.dateOfBirth)}
                aria-describedby={errors.dateOfBirth ? 'patient-dob-error' : undefined}
                {...register('dateOfBirth')}
              />
              <FieldError id="patient-dob-error" error={errors.dateOfBirth} />
            </label>
            <label className="form-field">
              <span>Gender <small>Optional</small></span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(errors.gender)}
                aria-describedby={errors.gender ? 'patient-gender-error' : undefined}
                {...register('gender')}
              >
                <option value="">Not provided</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
                <option value="UNDISCLOSED">Undisclosed</option>
              </select>
              <FieldError id="patient-gender-error" error={errors.gender} />
            </label>
            <label className="form-field form-field-wide">
              <span>Monitoring source <b>*</b></span>
              <select
                className="select-control form-select"
                aria-invalid={Boolean(errors.sourceType)}
                aria-describedby={errors.sourceType ? 'patient-source-error' : 'patient-source-help'}
                {...register('sourceType')}
              >
                <option value="SIMULATED">Simulated — demo stream only</option>
                <option value="PHYSICAL">Physical — no live data until integrated</option>
              </select>
              <FieldError id="patient-source-error" error={errors.sourceType} />
              <small id="patient-source-help" className="field-help">Source type is fixed after registration and must match the assigned device type.</small>
            </label>
          </div>

          <details className="mt-5 rounded-xl border border-border p-4">
            <summary className="cursor-pointer font-semibold">Contact details <span className="text-sm font-normal text-muted-foreground">Optional</span></summary>
            <p className="mt-2 text-sm text-muted-foreground">Only provide contact information needed for care coordination.</p>
            <div className="form-grid mt-4">
              <label className="form-field">
                <span>Phone</span>
                <input className="form-input" type="tel" maxLength={25} autoComplete="tel" aria-invalid={Boolean(errors.contact?.phone)} {...register('contact.phone')} />
                <FieldError id="contact-phone-error" error={errors.contact?.phone} />
              </label>
              <label className="form-field">
                <span>Email</span>
                <input className="form-input" type="email" maxLength={255} autoComplete="email" aria-invalid={Boolean(errors.contact?.email)} {...register('contact.email')} />
                <FieldError id="contact-email-error" error={errors.contact?.email} />
              </label>
              <label className="form-field form-field-wide">
                <span>Address</span>
                <input className="form-input" maxLength={500} autoComplete="street-address" aria-invalid={Boolean(errors.contact?.addressLine)} {...register('contact.addressLine')} />
                <FieldError id="contact-address-error" error={errors.contact?.addressLine} />
              </label>
              <label className="form-field">
                <span>City</span>
                <input className="form-input" maxLength={100} autoComplete="address-level2" aria-invalid={Boolean(errors.contact?.city)} {...register('contact.city')} />
                <FieldError id="contact-city-error" error={errors.contact?.city} />
              </label>
              <label className="form-field">
                <span>State</span>
                <input className="form-input" maxLength={100} autoComplete="address-level1" aria-invalid={Boolean(errors.contact?.state)} {...register('contact.state')} />
                <FieldError id="contact-state-error" error={errors.contact?.state} />
              </label>
              <label className="form-field">
                <span>Postal code</span>
                <input className="form-input" maxLength={15} autoComplete="postal-code" aria-invalid={Boolean(errors.contact?.postalCode)} {...register('contact.postalCode')} />
                <FieldError id="contact-postal-error" error={errors.contact?.postalCode} />
              </label>
              <label className="form-field">
                <span>Emergency contact name</span>
                <input className="form-input" maxLength={150} aria-invalid={Boolean(errors.contact?.emergencyContactName)} {...register('contact.emergencyContactName')} />
                <FieldError id="contact-emergency-name-error" error={errors.contact?.emergencyContactName} />
              </label>
              <label className="form-field">
                <span>Emergency contact phone</span>
                <input className="form-input" type="tel" maxLength={25} aria-invalid={Boolean(errors.contact?.emergencyContactPhone)} {...register('contact.emergencyContactPhone')} />
                <FieldError id="contact-emergency-phone-error" error={errors.contact?.emergencyContactPhone} />
              </label>
              <label className="form-field">
                <span>Emergency contact relationship</span>
                <input className="form-input" maxLength={50} aria-invalid={Boolean(errors.contact?.emergencyContactRelationship)} {...register('contact.emergencyContactRelationship')} />
                <FieldError id="contact-emergency-relationship-error" error={errors.contact?.emergencyContactRelationship} />
              </label>
            </div>
          </details>

          <details className="mt-4 rounded-xl border border-border p-4">
            <summary className="cursor-pointer font-semibold">Medical details <span className="text-sm font-normal text-muted-foreground">Optional</span></summary>
            <p className="mt-2 text-sm text-muted-foreground">These notes are stored as provided and are not interpreted by the system.</p>
            <div className="form-grid mt-4">
              <label className="form-field form-field-wide">
                <span>Medical history</span>
                <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(errors.medicalDetails?.medicalHistory)} {...register('medicalDetails.medicalHistory')} />
                <FieldError id="medical-history-error" error={errors.medicalDetails?.medicalHistory} />
              </label>
              <label className="form-field">
                <span>Sleep disorder</span>
                <input className="form-input" maxLength={150} aria-invalid={Boolean(errors.medicalDetails?.sleepDisorder)} {...register('medicalDetails.sleepDisorder')} />
                <FieldError id="sleep-disorder-error" error={errors.medicalDetails?.sleepDisorder} />
              </label>
              <label className="form-field form-field-wide">
                <span>Medications</span>
                <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(errors.medicalDetails?.medications)} {...register('medicalDetails.medications')} />
                <FieldError id="medications-error" error={errors.medicalDetails?.medications} />
              </label>
              <label className="form-field form-field-wide">
                <span>Notes</span>
                <textarea className="form-input min-h-24 resize-y" maxLength={5000} aria-invalid={Boolean(errors.medicalDetails?.notes)} {...register('medicalDetails.notes')} />
                <FieldError id="medical-notes-error" error={errors.medicalDetails?.notes} />
              </label>
            </div>
          </details>

          {errors.root?.server && <div className="form-error" role="alert">{errors.root.server.message}</div>}
          <div className="form-actions">
            <Link className="button button-ghost" to="/patients">Cancel</Link>
            <button className="button button-primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? <><span className="spinner" /> Saving...</> : <>Create patient <ArrowRight size={16} /></>}
            </button>
          </div>
        </form>
        <aside className="form-aside">
          <span className="section-kicker">BEFORE YOU CONTINUE</span>
          <h3>Keep the record focused.</h3>
          <p>Demographic, contact, and medical details are optional and can be added or updated from the patient profile.</p>
          <div className="form-aside-line"><span className="aside-number">01</span><span>Patient codes are generated by the service.</span></div>
          <div className="form-aside-line"><span className="aside-number">02</span><span>Readings are not created during registration.</span></div>
          <div className="form-aside-line"><span className="aside-number">03</span><span>{mockMode ? 'All data here is mock data for UI development.' : 'Data is provided by the configured Spring Boot API.'}</span></div>
        </aside>
      </div>
    </div>
  )
}
