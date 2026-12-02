import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}))

vi.mock('../services/api/httpClient.js', () => ({ default: httpClient }))
vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/mocks/mockPatientService.js', () => ({}))
vi.mock('../services/mocks/mockMonitoringService.js', () => ({}))

import {
  changePatientStatus,
  createPatient,
  getPatient,
  updatePatientContact,
  updatePatientMedicalDetails,
  updatePatientProfile,
} from '../services/patientService'

describe('patientService profile endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates only supported profile fields and omits empty optional blocks', async () => {
    await createPatient({
      fullName: ' Patient One ',
      alias: ' ',
      sourceType: 'SIMULATED',
      dateOfBirth: '',
      gender: '',
      contact: { phone: '', email: '' },
      medicalDetails: { notes: '' },
    })

    expect(httpClient.post).toHaveBeenCalledWith('/patients', {
      fullName: 'Patient One',
      alias: null,
      sourceType: 'SIMULATED',
      dateOfBirth: null,
      gender: null,
    })
  })

  it('uses the detail and complete-replacement update endpoints', async () => {
    const controller = new AbortController()
    await getPatient('patient/one', { signal: controller.signal })
    await updatePatientProfile('patient/one', {
      fullName: 'Patient One',
      alias: '',
      dateOfBirth: '',
      gender: '',
    })
    await updatePatientContact('patient/one', {
      phone: ' 123 ',
      email: ' PATIENT@EXAMPLE.TEST ',
      city: '',
    })
    await updatePatientMedicalDetails('patient/one', { medicalHistory: '', sleepDisorder: ' OSA ' })
    await changePatientStatus('patient/one', 'INACTIVE')

    expect(httpClient.get).toHaveBeenCalledWith('/patients/patient%2Fone', { signal: controller.signal })
    expect(httpClient.put).toHaveBeenNthCalledWith(1, '/patients/patient%2Fone', {
      fullName: 'Patient One',
      alias: null,
      dateOfBirth: null,
      gender: null,
    })
    expect(httpClient.put).toHaveBeenNthCalledWith(2, '/patients/patient%2Fone/contact', {
      phone: '123',
      email: 'patient@example.test',
      city: null,
    })
    expect(httpClient.put).toHaveBeenNthCalledWith(3, '/patients/patient%2Fone/medical-details', {
      medicalHistory: null,
      sleepDisorder: 'OSA',
    })
    expect(httpClient.patch).toHaveBeenCalledWith('/patients/patient%2Fone/status', { status: 'INACTIVE' })
  })
})
