import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const services = vi.hoisted(() => ({ getSessionReport: vi.fn() }))
vi.mock('../services/reportService', () => services)

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="chart-container">{children}</div>,
  LineChart: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Line: () => null,
}))

import SessionReportPage from '../pages/sessions/SessionReportPage'

function buildReport(overrides = {}) {
  return {
    generatedAt: '2026-12-02T11:00:00Z',
    disclaimer: 'Model output only. This is not a diagnosis. Prediction windows overlap.',
    session: {
      id: 'session-1', sessionCode: 'SES-20261202-AAA111', status: 'ENDED', sourceType: 'SIMULATED',
      patientId: 'patient-1', patientCode: 'PT-ABCD1234', deviceCode: 'DEV-1',
      startedAt: '2026-12-02T10:00:00Z', endedAt: '2026-12-02T10:30:00Z', durationSeconds: 1800,
    },
    patient: { id: 'patient-1', patientCode: 'PT-ABCD1234', fullName: 'Report Patient', alias: 'Rep', sourceType: 'SIMULATED' },
    device: { id: 'device-1', deviceCode: 'DEV-1', deviceType: 'SIMULATED', modelName: 'Sim model' },
    simulation: { scenarioId: 'severe_osa', seed: 42, cadenceHz: 1, playbackSpeed: 1, qualityPreset: null, status: 'STOPPED' },
    readings: {
      totalReadings: 100, spo2Readings: 98, heartRateReadings: 100,
      firstMeasuredAt: '2026-12-02T10:00:00Z', lastMeasuredAt: '2026-12-02T10:30:00Z',
      spo2: { min: 88, max: 99, average: 95.5 }, heartRate: { min: 55, max: 90, average: 65 },
    },
    readingSeries: [
      { minute: '2026-12-02T10:00:00Z', readingCount: 60, spo2Count: 60, spo2Average: 96, spo2Min: 94, spo2Max: 98, heartRateCount: 60, heartRateAverage: 64, heartRateMin: 60, heartRateMax: 70 },
      { minute: '2026-12-02T10:05:00Z', readingCount: 40, spo2Count: 38, spo2Average: 90, spo2Min: 88, spo2Max: 93, heartRateCount: 40, heartRateAverage: 75, heartRateMin: 60, heartRateMax: 90 },
    ],
    readingSeriesTruncated: false,
    predictionSummary: {
      totalWindows: 3, byStatus: { COMPLETED: 1, NEEDS_REVIEW: 2 }, byClass: { NORMAL: 1, APNEA_EVENT: 2 },
      reviewPending: 1, reviewed: 1, modelVersions: ['phase7_model_c:1.0.0'],
      firstWindowStart: '2026-12-02T10:00:00Z', lastWindowEnd: '2026-12-02T10:03:00Z',
    },
    predictions: [
      { id: 'p1', windowStart: '2026-12-02T10:00:00Z', windowEnd: '2026-12-02T10:01:00Z', predictedClass: 'NORMAL', confidenceScore: 0.15, predictionStatus: 'COMPLETED', inputQualityStatus: 'VALID', reviewStatus: 'NOT_REQUIRED' },
      { id: 'p2', windowStart: '2026-12-02T10:01:00Z', windowEnd: '2026-12-02T10:02:00Z', predictedClass: 'APNEA_EVENT', confidenceScore: 0.9, predictionStatus: 'NEEDS_REVIEW', inputQualityStatus: 'VALID', reviewStatus: 'REVIEWED', reviewedBy: { id: 'u', username: 'nurse.demo' }, reviewedAt: '2026-12-02T10:10:00Z', reviewNote: 'Looked at it' },
      { id: 'p3', windowStart: '2026-12-02T10:02:00Z', windowEnd: '2026-12-02T10:03:00Z', predictedClass: 'APNEA_EVENT', confidenceScore: 0.8, predictionStatus: 'NEEDS_REVIEW', inputQualityStatus: 'VALID', reviewStatus: 'PENDING' },
    ],
    predictionsTruncated: false,
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/sessions/session-1/report']}>
      <Routes>
        <Route path="/sessions/:sessionId/report" element={<SessionReportPage />} />
        <Route path="/sessions/:sessionId" element={<p>Session details</p>} />
        <Route path="/sessions" element={<p>History</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SessionReportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    services.getSessionReport.mockResolvedValue(buildReport())
  })

  it('shows the complete record: session, readings with missing counts, charts and model windows', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'SES-20261202-AAA111' })).toBeInTheDocument()
    expect(services.getSessionReport).toHaveBeenCalledWith('session-1', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(screen.getByText('PT-ABCD1234 · Rep')).toBeInTheDocument()
    expect(screen.getByText('severe_osa')).toBeInTheDocument()
    expect(screen.getByText('98 (2 missing)')).toBeInTheDocument()
    expect(screen.getByText('100 (0 missing)')).toBeInTheDocument()
    expect(screen.getAllByTestId('chart-container')).toHaveLength(2)
    expect(screen.getByText('Total windows')).toBeInTheDocument()
    expect(screen.getByText(/counts of/i)).toHaveTextContent('windows, not events')
    expect(screen.getByText('Flagged, not yet reviewed').nextSibling).toHaveTextContent('1')
  })

  it('lists every window with its review state', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'SES-20261202-AAA111' })

    expect(screen.getByText(/Reviewed by nurse\.demo/)).toBeInTheDocument()
    expect(screen.getByText(/Looked at it/)).toBeInTheDocument()
    // Two flagged windows show the status badge; the unreviewed one also says so in the review column.
    expect(screen.getAllByText('Needs review')).toHaveLength(3)
  })

  it('states clearly that it is not a diagnosis and offers download and print', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'SES-20261202-AAA111' })

    expect(screen.getByText('Model output only. This is not a diagnosis.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download JSON/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Print/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Session/ })).toHaveAttribute('href', '/sessions/session-1')
  })

  it('prints after showing every window', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderPage()
    await screen.findByRole('heading', { name: 'SES-20261202-AAA111' })

    fireEvent.click(screen.getByRole('button', { name: /Print/ }))
    vi.advanceTimersByTime(300)

    expect(print).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
    print.mockRestore()
  })

  it('shows empty readings and windows honestly instead of zeros', async () => {
    services.getSessionReport.mockResolvedValue(buildReport({
      readings: { totalReadings: 0, spo2Readings: 0, heartRateReadings: 0, firstMeasuredAt: null, lastMeasuredAt: null, spo2: null, heartRate: null },
      readingSeries: [],
      predictionSummary: { totalWindows: 0, byStatus: {}, byClass: {}, reviewPending: 0, reviewed: 0, modelVersions: [], firstWindowStart: null, lastWindowEnd: null },
      predictions: [],
      simulation: null,
    }))
    renderPage()

    expect(await screen.findByText('No SpO₂ readings were stored for this session.')).toBeInTheDocument()
    expect(screen.getByText('No model windows were recorded for this session.')).toBeInTheDocument()
  })

  it('shows an error with a retry when the report cannot be built', async () => {
    services.getSessionReport.mockRejectedValueOnce(new Error('Report failed')).mockResolvedValue(buildReport())
    renderPage()

    expect(await screen.findByText('Report failed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'SES-20261202-AAA111' })).toBeInTheDocument()
  })
})
