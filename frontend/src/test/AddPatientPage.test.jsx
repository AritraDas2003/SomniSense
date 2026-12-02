import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  createPatient: vi.fn(),
}))

vi.mock('../services/patientService', () => ({
  createPatient: mocks.createPatient,
}))

vi.mock('../services/api/apiConfig', () => ({
  useMockApi: false,
}))

import AddPatientPage from '../pages/patients/AddPatientPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AddPatientPage />
    </MemoryRouter>,
  )
}

describe('AddPatientPage', () => {
  beforeEach(() => {
    mocks.createPatient.mockReset()
  })

  it('submits supported profile, contact and medical fields and displays the generated code', async () => {
    mocks.createPatient.mockResolvedValue({
      id: 'patient-new',
      patientCode: 'PT-2ABC3456',
      fullName: 'Test Patient',
      alias: 'Night Owl',
      sourceType: 'PHYSICAL',
      status: 'ACTIVE',
    })
    renderPage()

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: ' Test Patient ' } })
    fireEvent.change(screen.getByLabelText(/Preferred name or alias/), { target: { value: 'Night Owl' } })
    fireEvent.change(screen.getByLabelText(/Monitoring source/), { target: { value: 'PHYSICAL' } })
    fireEvent.change(screen.getByLabelText(/Gender/), { target: { value: 'OTHER' } })
    fireEvent.click(screen.getByText('Contact details'))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'PATIENT@example.com' } })
    fireEvent.click(screen.getByText('Medical details'))
    fireEvent.change(screen.getByLabelText('Sleep disorder'), { target: { value: 'Suspected OSA' } })
    fireEvent.click(screen.getByRole('button', { name: /Create patient/ }))

    await waitFor(() => expect(mocks.createPatient).toHaveBeenCalledOnce())
    expect(mocks.createPatient).toHaveBeenCalledWith(expect.objectContaining({
      fullName: 'Test Patient',
      alias: 'Night Owl',
      sourceType: 'PHYSICAL',
      gender: 'OTHER',
      contact: expect.objectContaining({ email: 'PATIENT@example.com' }),
      medicalDetails: expect.objectContaining({ sleepDisorder: 'Suspected OSA' }),
    }))
    expect(await screen.findByText('PT-2ABC3456')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View patient' })).toHaveAttribute('href', '/patients/patient-new')
  })

  it('shows field validation and does not submit an empty name', async () => {
    mocks.createPatient.mockResolvedValue({})
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Create patient/ }))

    expect(await screen.findByText('Enter the patient’s full name.')).toBeInTheDocument()
    expect(mocks.createPatient).not.toHaveBeenCalled()
  })
})
