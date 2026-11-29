import { useEffect, useState } from 'react'
import { CalendarDays, HeartPulse, Phone, Radio, UserRound, X } from 'lucide-react'
import { Button } from '../../../components/ui/button'

const formatDate = (value) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : '—'

function InfoField({ label, value }) {
  return (
    <div className="monitor-info-field">
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  )
}

function SectionTitle({ icon: Icon, title, detail }) {
  return (
    <div className="monitor-sheet-section-title">
      <span className="monitor-sheet-icon"><Icon size={16} /></span>
      <div><h3>{title}</h3>{detail && <p>{detail}</p>}</div>
    </div>
  )
}

export default function MonitoringInfoSheet({ type, onClose, patient, device, session, elapsed }) {
  const [patientTab, setPatientTab] = useState(type === 'medical' ? 'medical' : 'personal')

  useEffect(() => {
    if (!type) return undefined
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [type, onClose])

  if (!type) return null

  const title = type === 'patient' || type === 'medical'
    ? 'Patient information'
    : type === 'device' ? 'Device information' : 'Session information'
  const patientPanel = type === 'patient' || type === 'medical'

  return (
    <div className="monitor-sheet-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <aside className="monitor-sheet" role="dialog" aria-modal="true" aria-labelledby="monitor-sheet-title">
        <header className="monitor-sheet-header">
          <div>
            <span className="monitor-eyebrow">{type === 'device' ? 'ASSIGNED DEVICE' : type === 'session' ? 'MONITORING SESSION' : 'PATIENT RECORD'}</span>
            <h2 id="monitor-sheet-title">{title}</h2>
            <p>{type === 'device' ? device.name : type === 'session' ? session.code || 'No session' : patient.fullName}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Close information panel" onClick={onClose}><X /></Button>
        </header>

        {patientPanel && (
          <div className="monitor-sheet-tabs" role="tablist" aria-label="Patient information">
            {[
              ['personal', 'Personal'],
              ['contact', 'Contact'],
              ['medical', 'Medical'],
            ].map(([key, label]) => (
              <button
                type="button"
                role="tab"
                aria-selected={patientTab === key}
                className={patientTab === key ? 'is-active' : ''}
                key={key}
                onClick={() => setPatientTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="monitor-sheet-content">
          {patientPanel && patientTab === 'personal' && (
            <section>
              <SectionTitle icon={UserRound} title="Personal details" detail="From the patient record" />
              <div className="monitor-info-grid">
                <InfoField label="Full name" value={patient.fullName} />
                <InfoField label="Patient code" value={patient.code} />
                <InfoField label="Age" value={patient.age == null ? null : `${patient.age} years`} />
                <InfoField label="Sex" value={patient.sex} />
                <InfoField label="Date of birth" value={patient.dateOfBirth} />
                <InfoField label="Patient status" value={patient.status} />
                <InfoField label="Registered" value={formatDate(patient.registeredAt)} />
              </div>
            </section>
          )}

          {patientPanel && patientTab === 'contact' && (
            <section>
              <SectionTitle icon={Phone} title="Contact information" detail="Patient and emergency contact" />
              <div className="monitor-info-grid">
                <InfoField label="Emergency contact" value={patient.contact.primaryContact} />
                <InfoField label="Emergency phone" value={patient.contact.primaryContactPhone} />
                <InfoField label="Phone" value={patient.contact.phone} />
                <InfoField label="Email" value={patient.contact.email} />
                <InfoField label="Address" value={patient.contact.address} />
              </div>
            </section>
          )}

          {patientPanel && patientTab === 'medical' && (
            <section>
              <SectionTitle icon={HeartPulse} title="Medical information" detail="Recorded by staff" />
              <div className="monitor-info-grid">
                <InfoField label="Relevant history" value={patient.medical.history} />
                <InfoField label="Sleep disorder" value={patient.medical.sleepDisorder} />
                <InfoField label="Medication information" value={patient.medical.medications} />
                <InfoField label="Notes" value={patient.medical.notes} />
              </div>
            </section>
          )}

          {type === 'device' && (
            <>
              <section>
                <SectionTitle icon={Radio} title="Assigned device" detail={device.type === 'SIMULATED' ? 'Simulated data source' : 'Physical data source'} />
                <div className="monitor-info-grid">
                  <InfoField label="Device name" value={device.name} />
                  <InfoField label="Device code" value={device.code} />
                  <InfoField label="Device type" value={device.type} />
                  <InfoField label="Enrollment" value={device.enrollmentStatus} />
                  <InfoField label="Connectivity" value={device.connectivity} />
                  <InfoField label="Assigned patient" value={device.assignedPatient} />
                  <InfoField label="Assignment date" value={formatDate(device.assignedAt)} />
                  <InfoField label="Last seen" value={formatDate(device.lastSeenAt)} />
                </div>
              </section>
              {device.type === 'SIMULATED' && (
                <div className="monitor-sheet-callout"><Radio size={15} /> This simulated source does not communicate with a physical device.</div>
              )}
            </>
          )}

          {type === 'session' && (
            <>
              <section>
                <SectionTitle icon={CalendarDays} title="Monitoring session" detail="Recorded by the backend" />
                <div className="monitor-info-grid">
                  <InfoField label="Session ID" value={session.code} />
                  <InfoField label="Session status" value={session.status} />
                  <InfoField label="Started" value={formatDate(session.startedAt)} />
                  <InfoField label="Ended" value={formatDate(session.endedAt)} />
                  <InfoField label="Elapsed duration" value={elapsed} />
                  <InfoField label="Data source" value={session.sourceType} />
                  <InfoField label="Associated device" value={device.code} />
                </div>
              </section>
              <section className="monitor-session-events">
                <SectionTitle icon={CalendarDays} title="Session events" detail="Recorded events" />
                {session.events.map((event) => (
                  <div className="monitor-event-row" key={`${event.time}-${event.label}`}>
                    <span className={`monitor-event-dot monitor-event-${event.kind}`} />
                    <span>{event.label}</span>
                    <time>{formatDate(event.time)}</time>
                  </div>
                ))}
                {!session.events.length && <p>No events recorded yet.</p>}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
