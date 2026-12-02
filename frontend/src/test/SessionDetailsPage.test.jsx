import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const services = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('../services/patientService', () => services)

import SessionDetailsPage from '../pages/sessions/SessionDetailsPage'

describe('SessionDetailsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    services.getSession.mockResolvedValue({
      id: 'session-1',
      sessionCode: 'SES-20261130-ABC123',
      status: 'ENDED',
      sourceType: 'SIMULATED',
      patientId: 'patient-1',
      patientCode: 'PT-1',
      deviceCode: 'SIM-OX-001',
      startedAt: '2026-11-30T12:00:00Z',
      endedAt: '2026-11-30T12:05:00Z',
      durationSeconds: 300,
    })
  })

  it('loads the selected session record and links to its full report', async () => {
    render(
      <MemoryRouter initialEntries={['/sessions/session-1']}>
        <Routes>
          <Route path="/sessions/:sessionId" element={<SessionDetailsPage />} />
          <Route path="/sessions" element={<p>Session history</p>} />
          <Route path="/patients/:patientId" element={<p>Patient profile</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'SES-20261130-ABC123' })).toBeInTheDocument()
    expect(services.getSession).toHaveBeenCalledWith('session-1', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(screen.getByRole('link', { name: 'PT-1' })).toHaveAttribute('href', '/patients/patient-1')
    expect(screen.getByText(/This page shows session details only/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open full report' })).toHaveAttribute('href', '/sessions/session-1/report')
  })
})
