import { useParams } from 'react-router-dom'
import PatientMonitoringWorkspace from '../../features/monitoring/PatientMonitoringWorkspace'

export default function PatientDetailsPage() {
  const { patientId } = useParams()
  // The key gives each patient a fresh workspace, so no data carries over between patients.
  return <PatientMonitoringWorkspace key={patientId} patientId={patientId} />
}
