import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockService = vi.hoisted(() => ({
  getPatientOverview: vi.fn(),
  getSessionReadings: vi.fn(),
  getLatestReadings: vi.fn(),
  getSessionPredictions: vi.fn(),
  getSimulation: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
  cancelSession: vi.fn(),
  startSimulation: vi.fn(),
  pauseSimulation: vi.fn(),
  resumeSimulation: vi.fn(),
  stopSimulation: vi.fn(),
}))

vi.mock('../services/patientService', () => mockService)
vi.mock('../services/deviceService', () => ({ getDevice: vi.fn(() => Promise.resolve(null)) }))

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div data-testid="chart-container">{children}</div>,
  LineChart: ({ children }) => <div>{children}</div>,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Line: () => null,
  ReferenceArea: () => null,
  ReferenceLine: () => null,
}))

import PatientDetailsPage from '../pages/patients/PatientDetailsPage'

const reading = {
  id: 'r-1',
  spo2: 96.4,
  heartRate: 67,
  signalQuality: 98,
  measuredAt: '2026-11-27T05:59:55Z',
  receivedAt: '2026-11-27T05:59:56Z',
}

function buildPrediction(overrides = {}) {
  return {
    id: 'pred-0001',
    predictionStatus: 'NEEDS_REVIEW',
    inputQualityStatus: 'VALID',
    predictedClass: 'APNEA_EVENT',
    confidenceScore: 0.895,
    windowStart: '2026-11-27T05:57:50Z',
    windowEnd: '2026-11-27T05:58:50Z',
    processedAt: '2026-11-27T05:58:52Z',
    modelVersion: 'phase7_model_c:1.0.0',
    ...overrides,
  }
}

function buildOverview(overrides = {}) {
  return {
    patient: {
      id: 'pt-1',
      patientCode: 'PT-SIM001',
      fullName: 'Sim Patient One',
      alias: 'Sim One',
      sourceType: 'SIMULATED',
      status: 'ACTIVE',
      currentDevice: {
        assignmentId: 'asg-1',
        deviceId: 'dev-1',
        deviceCode: 'DEV-SIM-01',
        connectivityStatus: 'CONNECTED',
        lastSeenAt: '2026-11-27T05:59:55Z',
      },
    },
    session: {
      id: 'ses-1',
      sessionCode: 'SES-001',
      status: 'ACTIVE',
      sourceType: 'SIMULATED',
      startedAt: '2026-11-27T05:54:00Z',
    },
    latestReadings: { sessionStatus: 'ACTIVE', connectivityStatus: 'CONNECTED', latest: reading },
    readings: [reading],
    predictions: [],
    simulation: null,
    generatedAt: '2026-11-27T06:00:00Z',
    dataMode: 'LIVE',
    ...overrides,
  }
}

function page(content = []) {
  return { content, totalPages: content.length ? 1 : 0 }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/patients/pt-1']}>
      <Routes>
        <Route path="/patients/:patientId" element={<PatientDetailsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function settle() {
  for (let turn = 0; turn < 5; turn += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('PatientDetailsPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockService.getSessionReadings.mockResolvedValue(page([reading]))
    mockService.getSessionPredictions.mockResolvedValue(page())
    mockService.getLatestReadings.mockResolvedValue({ sessionStatus: 'ACTIVE', connectivityStatus: 'CONNECTED', latest: reading })
    mockService.getSimulation.mockResolvedValue(null)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for the first window without inventing a classification', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    renderPage()

    expect(await screen.findByText('Evaluating the first 60-second window...')).toBeInTheDocument()
    expect(screen.getByText('Model output only. This is not a diagnosis.')).toBeInTheDocument()
    expect(screen.queryByText(/model score/)).not.toBeInTheDocument()
  })

  it('shows the model class, score and review flag, and has no review button', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [buildPrediction()] }))
    mockService.getSessionPredictions.mockResolvedValue(page([buildPrediction()]))
    renderPage()

    expect(await screen.findByText('Apnea event · model score 89.5% · needs review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Model score')).toBeInTheDocument()
    expect(screen.getByText('89.5%')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as reviewed/ })).not.toBeInTheDocument()
  })

  it('shows a rejected window with its reason and no score', async () => {
    const rejected = buildPrediction({
      predictionStatus: 'REJECTED',
      inputQualityStatus: 'DEGRADED',
      predictedClass: null,
      confidenceScore: null,
      errorMessage: 'Too many dropout samples',
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [rejected] }))
    mockService.getSessionPredictions.mockResolvedValue(page([rejected]))
    renderPage()

    await screen.findByText('Skipped (signal quality)', { selector: 'strong' })
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Too many dropout samples')).toBeInTheDocument()
  })

  it('polls for new data while active', async () => {
    vi.useFakeTimers()
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    mockService.getLatestReadings.mockResolvedValue({
      sessionStatus: 'ACTIVE',
      connectivityStatus: 'CONNECTED',
      latest: { ...reading, id: 'r-2', spo2: 91, measuredAt: '2026-11-27T05:59:57Z' },
    })
    renderPage()
    await settle()
    expect(mockService.getLatestReadings).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    expect(mockService.getLatestReadings).toHaveBeenCalledWith('ses-1')
    expect(mockService.getSessionReadings).toHaveBeenLastCalledWith('ses-1', {
      from: '2026-11-27T05:59:25.000Z',
      page: 0,
      size: 1000,
    })
    expect(screen.getByText('91')).toBeInTheDocument()
  })

  it('drives the simulator, confirms before cancelling, and stops polling after the session ends', async () => {
    vi.useFakeTimers()
    const running = { scenarioId: 'severe_osa', seed: 42, status: 'RUNNING' }
    mockService.getPatientOverview
      .mockResolvedValueOnce(buildOverview())
      .mockResolvedValueOnce(buildOverview({ simulation: running }))
      .mockResolvedValue(buildOverview({
        session: { id: 'ses-1', sessionCode: 'SES-001', status: 'ENDED', sourceType: 'SIMULATED', startedAt: '2026-11-27T05:54:00Z', endedAt: '2026-11-27T06:00:00Z' },
        simulation: { ...running, status: 'STOPPED' },
      }))
    mockService.startSimulation.mockResolvedValue({ status: 'RUNNING' })
    mockService.endSession.mockResolvedValue({ status: 'ENDED' })

    renderPage()
    await settle()

    fireEvent.change(screen.getByLabelText('Simulation scenario'), { target: { value: 'severe_osa' } })
    fireEvent.click(screen.getByRole('button', { name: /Start simulator/ }))
    await settle()
    expect(mockService.startSimulation).toHaveBeenCalledWith('ses-1', { scenarioId: 'severe_osa', seed: '42' })
    expect(screen.getByRole('button', { name: /Pause simulator/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel session' }))
    expect(mockService.cancelSession).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Keep session' }))

    fireEvent.click(screen.getByRole('button', { name: 'End monitoring' }))
    fireEvent.click(screen.getByRole('button', { name: 'End session' }))
    await settle()
    expect(mockService.endSession).toHaveBeenCalledWith('ses-1')

    const callsAfterEnd = mockService.getPatientOverview.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(mockService.getPatientOverview).toHaveBeenCalledTimes(callsAfterEnd)
    expect(mockService.getLatestReadings).not.toHaveBeenCalled()
  })
})
