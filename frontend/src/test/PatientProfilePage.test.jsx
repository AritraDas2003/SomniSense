import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  getPatient: vi.fn(),
  updatePatientProfile: vi.fn(),
  updatePatientContact: vi.fn(),
  updatePatientMedicalDetails: vi.fn(),
  changePatientStatus: vi.fn(),
}))

vi.mock('../services/patientService', () => mocks)
vi.mock('../services/api/apiConfig', () => ({ useMockApi: false }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { role: 'ADMIN' } }) }))

import PatientProfilePage from '../pages/patients/PatientProfilePage'

const patient = {
  id: 'pt-1',
  patientCode: 'PT-2ABC3456',
  fullName: 'Patient One',
  alias: 'P. One',
  dateOfBirth: '1980-05-17',
  gender: 'FEMALE',
  sourceType: 'SIMULATED',
  status: 'ACTIVE',
  createdAt: '2026-11-21T13:21:24Z',
  currentDevice: null,
  activeSession: null,
  latestReading: { spo2: null, heartRate: null, measuredAt: null },
  contact: {
    phone: '111-222',
    email: 'person@example.test',
    addressLine: '',
    city: 'Kolkata',
    state: '',
    postalCode: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    emergencyContactRelationship: '',
  },
  medicalDetails: {
    medicalHistory: '',
    sleepDisorder: 'Suspected OSA',
    medications: '',
    notes: '',
    updatedAt: null,
  },
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/patients/pt-1']}>
      <Routes>
        <Route path="/patients/:patientId" element={<PatientProfilePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PatientProfilePage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.getPatient.mockResolvedValue(patient)
    mocks.updatePatientProfile.mockResolvedValue({ ...patient, fullName: 'Updated Patient' })
    mocks.updatePatientContact.mockResolvedValue(patient)
    mocks.updatePatientMedicalDetails.mockResolvedValue(patient)
    mocks.changePatientStatus.mockResolvedValue({ ...patient, status: 'INACTIVE' })
  })

  it('loads the profile and updates profile and replacement contact blocks', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'P. One' })).toBeInTheDocument()
    expect(screen.getByText('PT-2ABC3456')).toBeInTheDocument()
    expect(screen.getByText('SIMULATED')).toBeInTheDocument()
    expect(screen.getByText('— / —')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Updated Patient' } })
    fireEvent.click(screen.getByRole('button', { name: /Save information/ }))
    await waitFor(() => expect(mocks.updatePatientProfile).toHaveBeenCalledWith('pt-1', {
      fullName: 'Updated Patient',
      alias: 'P. One',
      dateOfBirth: '1980-05-17',
      gender: 'FEMALE',
    }))

    fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: '333-444' } })
    fireEvent.click(screen.getByRole('button', { name: /Save contact/ }))
    await waitFor(() => expect(mocks.updatePatientContact).toHaveBeenCalledWith('pt-1', {
      phone: '333-444',
      email: 'person@example.test',
      addressLine: '',
      city: 'Kolkata',
      state: '',
      postalCode: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      emergencyContactRelationship: '',
    }))
  })

  it('requires ADMIN confirmation for status changes and reports assignment conflicts', async () => {
    mocks.changePatientStatus.mockRejectedValue({
      status: 409,
      code: 'PATIENT_HAS_ACTIVE_DEVICE',
      message: 'Release the assigned device first.',
    })
    renderPage()
    await screen.findByRole('heading', { name: 'P. One' })

    fireEvent.click(screen.getByRole('button', { name: 'Set inactive' }))
    const dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Set inactive' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Release the assigned device first.')
    expect(mocks.changePatientStatus).toHaveBeenCalledWith('pt-1', 'INACTIVE')
  })
})
