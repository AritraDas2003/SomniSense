import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

const reviewService = vi.hoisted(() => ({ reviewPrediction: vi.fn() }))
vi.mock('../services/patientService', () => mockService)
vi.mock('../services/reviewService', () => reviewService)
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

  it('shows the model class, score and review flag with a review control', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [buildPrediction()] }))
    mockService.getSessionPredictions.mockResolvedValue(page([buildPrediction()]))
    renderPage()

    expect(await screen.findByText('Possible event — review · model score 89.5% · needs review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Model score')).toBeInTheDocument()
    expect(screen.getByText('89.5%')).toBeInTheDocument()
    expect(screen.getByText('MODEL PREDICTION · READ ONLY')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Mark as reviewed/ })).toBeInTheDocument()
    expect(screen.queryByText(/Reviewed by/)).not.toBeInTheDocument()
  })

  it('saves a review with the note and then shows who reviewed it', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [buildPrediction()] }))
    mockService.getSessionPredictions.mockResolvedValue(page([buildPrediction()]))
    reviewService.reviewPrediction.mockResolvedValue(buildPrediction({
      reviewStatus: 'REVIEWED',
      reviewedBy: { id: 'u-1', username: 'nurse.demo' },
      reviewedAt: '2026-11-27T06:00:00Z',
      reviewNote: 'Checked the trace',
    }))
    renderPage()

    await screen.findByText(/model score 89.5%/)
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    fireEvent.change(screen.getByLabelText(/Review note/), { target: { value: 'Checked the trace' } })
    fireEvent.click(screen.getByRole('button', { name: /Mark as reviewed/ }))

    await waitFor(() => expect(reviewService.reviewPrediction).toHaveBeenCalledWith('ses-1', 'pred-0001', 'Checked the trace'))
    expect(await screen.findByText(/Reviewed by/)).toBeInTheDocument()
    expect(screen.getByText('nurse.demo')).toBeInTheDocument()
    expect(screen.getByText(/Note: Checked the trace/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as reviewed/ })).not.toBeInTheDocument()
    // The model output itself is untouched by the review.
    expect(screen.getAllByText('89.5%').length).toBeGreaterThan(0)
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

    await screen.findByText('Data quality issue', { selector: 'strong' })
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Too many dropout samples')).toBeInTheDocument()
  })

  it('labels completed model output without implying human review', async () => {
    const completed = buildPrediction({
      predictionStatus: 'COMPLETED',
      predictedClass: 'NORMAL',
      confidenceScore: 0.97,
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [completed] }))
    mockService.getSessionPredictions.mockResolvedValue(page([completed]))
    renderPage()

    fireEvent.click(await screen.findByRole('tab', { name: /AI Analysis/ }))

    expect(screen.getByText('Prediction complete')).toBeInTheDocument()
    expect(screen.queryByText(/^Reviewed$/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as reviewed/ })).not.toBeInTheDocument()
  })

  it('keeps sensor readings visible when prediction history is unavailable', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    mockService.getSessionPredictions.mockRejectedValue(new Error('Prediction service is unavailable.'))
    renderPage()

    expect(await screen.findByText(/96\.4/)).toBeInTheDocument()
    expect(await screen.findByText(/AI analysis update unavailable/)).toBeInTheDocument()
    expect(screen.queryByText('Unable to show this record.')).not.toBeInTheDocument()
  })

  it('keeps the last good readings visible when a manual refresh fails', async () => {
    mockService.getPatientOverview
      .mockResolvedValueOnce(buildOverview())
      .mockRejectedValueOnce(new Error('Monitoring service is temporarily unavailable.'))
    renderPage()

    expect(await screen.findByText(/96\.4/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh monitoring data' }))

    expect(await screen.findByText(/Live update delayed — showing the last data received/)).toBeInTheDocument()
    expect(screen.getByText(/96\.4/)).toBeInTheDocument()
  })

  it('allows session start in mock mode without starting the simulator', async () => {
    const idleOverview = buildOverview({
      session: null,
      latestReadings: null,
      readings: [],
      predictions: [],
      dataMode: 'MOCK',
    })
    const startedOverview = buildOverview({
      latestReadings: null,
      readings: [],
      predictions: [],
      dataMode: 'MOCK',
    })
    mockService.getPatientOverview
      .mockResolvedValueOnce(idleOverview)
      .mockResolvedValueOnce(startedOverview)
    mockService.startSession.mockResolvedValue(startedOverview.session)

    renderPage()

    const startButton = await screen.findByRole('button', { name: /Start monitoring session/ })
    fireEvent.click(startButton)

    await waitFor(() => {
      expect(mockService.startSession).toHaveBeenCalledWith({
        patientId: 'pt-1',
        deviceAssignmentId: 'asg-1',
      })
    })
    expect(mockService.startSimulation).not.toHaveBeenCalled()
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

  it('continues sensor polling when the AI prediction endpoint fails', async () => {
    vi.useFakeTimers()
    const updatedReading = {
      ...reading,
      id: 'r-2',
      spo2: 91,
      measuredAt: '2026-11-27T05:59:57Z',
    }
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    renderPage()
    await settle()

    mockService.getLatestReadings.mockResolvedValue({
      sessionStatus: 'ACTIVE',
      connectivityStatus: 'CONNECTED',
      latest: updatedReading,
    })
    mockService.getSessionReadings.mockResolvedValueOnce(page([updatedReading]))
    mockService.getSessionPredictions.mockRejectedValueOnce(new Error('AI prediction service is unavailable.'))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    expect(screen.getByText('91')).toBeInTheDocument()
    expect(screen.getByText(/AI analysis update unavailable/)).toBeInTheDocument()
  })

  it('drives the simulator, confirms before cancelling, and stops polling after the session ends', async () => {
    vi.useFakeTimers()
    const running = {
      scenarioId: 'severe_osa',
      seed: 123,
      cadenceHz: 2.5,
      playbackSpeed: 3,
      qualityPreset: 'NOISY',
      status: 'RUNNING',
      lastStep: 4,
      updatedAt: '2026-11-27T06:00:00Z',
    }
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
    fireEvent.change(screen.getByLabelText('Simulation seed'), { target: { value: '123' } })
    fireEvent.change(screen.getByLabelText('Simulation cadence (Hz)'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('Simulation playback speed'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Simulation quality preset'), { target: { value: 'NOISY' } })
    fireEvent.click(screen.getByRole('button', { name: /Start simulator/ }))
    await settle()
    expect(mockService.startSimulation).toHaveBeenCalledWith('ses-1', {
      scenarioId: 'severe_osa',
      seed: '123',
      cadenceHz: 2.5,
      playbackSpeed: 3,
      qualityPreset: 'NOISY',
    })
    expect(screen.getByRole('button', { name: /Pause simulator/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Stop simulator/ })).toBeInTheDocument()
    expect(screen.getByText('Last ingested step')).toBeInTheDocument()
    expect(screen.getByText('Last backend update')).toBeInTheDocument()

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

  it.each(['STOPPED', 'FAILED'])('resumes a %s simulation using backend state instead of offering a new start', async (status) => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview({
      simulation: {
        scenarioId: 'severe_osa',
        seed: 42,
        cadenceHz: 1,
        playbackSpeed: 1,
        qualityPreset: null,
        status,
        lastStep: 27,
        updatedAt: '2026-11-27T06:00:00Z',
      },
    }))
    mockService.resumeSimulation.mockResolvedValue({ status: 'RUNNING' })

    renderPage()
    await settle()

    expect(screen.getByText('27')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Resume simulator/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start simulator/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Simulation scenario')).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Resume simulator/ }))
    await settle()
    expect(mockService.resumeSimulation).toHaveBeenCalledWith('ses-1')
  })

  it('does not offer simulator actions for a completed run', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview({
      simulation: {
        scenarioId: 'normal_sleep',
        seed: 42,
        status: 'COMPLETED',
        lastStep: 120,
        updatedAt: '2026-11-27T06:00:00Z',
      },
    }))
    renderPage()
    await settle()

    expect(screen.getByText(/This run is complete/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start simulator|Pause simulator|Resume simulator|Stop simulator/ })).not.toBeInTheDocument()
  })

  it('blocks simulator start when cadence is outside the backend limits', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    renderPage()
    await settle()

    fireEvent.change(screen.getByLabelText('Simulation cadence (Hz)'), { target: { value: '10.1' } })

    expect(screen.getByRole('alert')).toHaveTextContent('Cadence must be between 0.1 and 10 Hz.')
    expect(screen.getByRole('button', { name: /Start simulator/ })).toBeDisabled()
  })
})
