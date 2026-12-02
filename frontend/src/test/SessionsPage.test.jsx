import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const services = vi.hoisted(() => ({
  cancelSession: vi.fn(),
  endSession: vi.fn(),
  getPatients: vi.fn(),
  getSessions: vi.fn(),
}))

vi.mock('../services/patientService', () => services)
vi.mock('../services/api/apiConfig', () => ({ useMockApi: false }))

import SessionsPage from '../pages/sessions/SessionsPage'

const activeSession = {
  id: 'session-1',
  sessionCode: 'SES-20261130-ABC123',
  status: 'ACTIVE',
  sourceType: 'SIMULATED',
  patientId: 'patient-1',
  patientCode: 'PT-1',
  deviceCode: 'SIM-OX-001',
  startedAt: '2026-11-30T12:00:00Z',
  endedAt: null,
  durationSeconds: 300,
}

function sessionPage(content) {
  return {
    content,
    page: 0,
    size: 20,
    totalElements: content.length,
    totalPages: content.length ? 1 : 0,
  }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/sessions']}>
      <Routes>
        <Route path="/sessions" element={<SessionsPage />} />
        <Route path="/patients" element={<p>Patient directory</p>} />
        <Route path="/patients/:patientId/monitoring" element={<p>Monitoring workspace</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SessionsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    services.getPatients.mockResolvedValue({ content: [] })
    services.getSessions.mockResolvedValue(sessionPage([activeSession]))
    services.endSession.mockResolvedValue({ ...activeSession, status: 'ENDED' })
    services.cancelSession.mockResolvedValue({ ...activeSession, status: 'CANCELLED' })
  })

  it('shows session, patient, source, device, timing, and workspace link', async () => {
    renderPage()

    expect(await screen.findByText('SES-20261130-ABC123')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'PT-1' })).toHaveAttribute('href', '/patients/patient-1')
    expect(screen.getByText('SIMULATED')).toBeInTheDocument()
    expect(screen.getByText('SIM-OX-001')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute(
      'href',
      '/patients/patient-1/monitoring',
    )
    expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute('href', '/sessions/session-1')
    expect(screen.getByText('05m 00s')).toBeInTheDocument()
  })

  it('resolves a patient search and applies the supported patientId session filter', async () => {
    const user = userEvent.setup()
    services.getPatients.mockResolvedValue({
      content: [{ id: 'patient-1', patientCode: 'PT-1', fullName: 'Patient One' }],
    })
    renderPage()

    await screen.findByText('SES-20261130-ABC123')
    await user.type(screen.getByRole('searchbox', { name: 'Find patient by name or code' }), 'PT-1')
    await user.click(screen.getByRole('button', { name: 'Find patient' }))

    const patientFilter = await screen.findByRole('combobox', { name: 'Filter by patient' })
    await user.selectOptions(patientFilter, 'patient-1')
    await waitFor(() => {
      expect(services.getPatients).toHaveBeenCalledWith(expect.objectContaining({ q: 'PT-1', page: 0, size: 20 }))
      expect(services.getSessions).toHaveBeenLastCalledWith(expect.objectContaining({
        patientId: 'patient-1',
        page: 0,
        size: 20,
      }))
    })
  })

  it('requires confirmation before ending an active session and reloads its state', async () => {
    const user = userEvent.setup()
    services.getSessions
      .mockResolvedValueOnce(sessionPage([activeSession]))
      .mockResolvedValueOnce(sessionPage([{ ...activeSession, status: 'ENDED', endedAt: '2026-11-30T12:05:00Z' }]))
    renderPage()

    await screen.findByText('SES-20261130-ABC123')
    await user.click(screen.getByRole('button', { name: 'End SES-20261130-ABC123' }))
    const dialog = screen.getByRole('alertdialog')
    expect(services.endSession).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'End session' }))

    await waitFor(() => {
      expect(services.endSession).toHaveBeenCalledWith('session-1')
      const row = screen.getByRole('row', { name: /SES-20261130-ABC123/ })
      expect(within(row).getByText('Ended')).toBeInTheDocument()
    })
  })

  it('requires confirmation before cancelling and applies server-supported status filters', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('SES-20261130-ABC123')
    await user.selectOptions(screen.getByLabelText('Status'), 'ACTIVE')
    await waitFor(() => {
      expect(services.getSessions).toHaveBeenLastCalledWith(expect.objectContaining({
        status: 'ACTIVE',
        page: 0,
        size: 20,
      }))
    })

    await user.click(screen.getByRole('button', { name: 'Cancel SES-20261130-ABC123' }))
    const dialog = screen.getByRole('alertdialog')
    expect(services.cancelSession).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }))

    await waitFor(() => expect(services.cancelSession).toHaveBeenCalledWith('session-1'))
  })

  it('explains that the full record is in the report and links each session to it', async () => {
    renderPage()
    expect(await screen.findByText(/Open a session's report for the complete record/i)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Report' })).toHaveAttribute('href', '/sessions/session-1/report')
  })
})
