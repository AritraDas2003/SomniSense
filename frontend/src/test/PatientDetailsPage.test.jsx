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
    sensorQuality: {
      qualityEngineVersion: 'phase3b_sqe:1.0.1',
      overallStatus: 'TRUSTWORTHY',
      modelEligible: true,
      spo2Status: 'TRUSTWORTHY',
      hrStatus: 'TRUSTWORTHY',
      reasonCodes: [],
      summary: 'All quality checks passed.',
    },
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
  for (let turn = 0; turn < 6; turn += 1) {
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

  it('waits for the first window without inventing a classification and avoids duplicate history fetch', async () => {
    mockService.getPatientOverview.mockResolvedValue(buildOverview())
    renderPage()

    expect(await screen.findByText('Evaluating the first 60-second window...')).toBeInTheDocument()
    expect(mockService.getPatientOverview).toHaveBeenCalledWith('pt-1', { skipHistory: true })
    expect(screen.getByText('Model output only. This is not a diagnosis.')).toBeInTheDocument()
    expect(screen.queryByText(/model score/)).not.toBeInTheDocument()
  })

  it('shows SQE metadata, uncalibrated score note, and has no review button', async () => {
    const pred = buildPrediction({
      sensorQuality: {
        qualityEngineVersion: 'phase3b_sqe:1.0.1',
        overallStatus: 'DEGRADED_UNCERTAIN',
        modelEligible: false,
        spo2Status: 'DEGRADED_UNCERTAIN',
        hrStatus: 'TRUSTWORTHY',
        reasonCodes: ['SPO2_FLATLINE_SUSPECTED'],
        summary: 'SpO2 flatline suspected during window.',
      },
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [pred] }))
    mockService.getSessionPredictions.mockResolvedValue(page([pred]))
    renderPage()

    expect(await screen.findByText('Apnea event · model score (uncalibrated) 89.5% · needs review')).toBeInTheDocument()
    expect(screen.getByText('Uncertain quality')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Model score (uncalibrated)')).toBeInTheDocument()
    expect(screen.getByText('89.5%')).toBeInTheDocument()
    expect(screen.getByText('phase3b_sqe:1.0.1')).toBeInTheDocument()
    expect(screen.getByText('DEGRADED_UNCERTAIN (SpO2: DEGRADED_UNCERTAIN, HR: TRUSTWORTHY)')).toBeInTheDocument()
    expect(screen.getByText('SpO2 channel flatline suspected')).toBeInTheDocument()
    expect(screen.getByText(/This value is not a calibrated probability/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as reviewed/ })).not.toBeInTheDocument()
  })

  it('prevents sub-threshold boundary NORMAL scores from rounding to 50.0%', async () => {
    const sub499999 = buildPrediction({
      id: 'pred-low-1',
      predictionStatus: 'COMPLETED',
      predictedClass: 'NORMAL',
      confidenceScore: 0.499999,
      sensorQuality: null,
    })
    const sub49999 = buildPrediction({
      id: 'pred-low-2',
      predictionStatus: 'COMPLETED',
      predictedClass: 'NORMAL',
      confidenceScore: 0.49999,
      windowStart: '2026-11-27T05:58:00Z',
      windowEnd: '2026-11-27T05:59:00Z',
      sensorQuality: null,
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [sub499999, sub49999] }))
    mockService.getSessionPredictions.mockResolvedValue(page([sub49999, sub499999]))
    renderPage()

    await screen.findByText('Normal · model score (uncalibrated) 49.9990%')
    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('49.9990%')).toBeInTheDocument()
    expect(screen.getByText('Normal · 49.9999%')).toBeInTheDocument()
    expect(screen.queryByText('50.0%')).not.toBeInTheDocument()

    // Now verify >= 0.50 boundaries on APNEA_EVENT
    const at050 = buildPrediction({
      id: 'pred-hi-1',
      confidenceScore: 0.500001,
      sensorQuality: null,
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [at050] }))
    mockService.getSessionPredictions.mockResolvedValue(page([at050]))
    renderPage()
    await screen.findByText('Apnea event · model score (uncalibrated) 50.0% · needs review')
  })

  it('shows rejected and error windows cleanly without success checkmarks', async () => {
    const rejected = buildPrediction({
      id: 'pred-rej',
      predictionStatus: 'REJECTED',
      inputQualityStatus: 'DEGRADED',
      predictedClass: null,
      confidenceScore: null,
      errorMessage: 'JOINT_SIGNAL_FREEZE',
      sensorQuality: {
        qualityEngineVersion: 'phase3b_sqe:1.0.1',
        overallStatus: 'SENSOR_INTEGRITY_FAILURE',
        modelEligible: false,
        spo2Status: 'SENSOR_INTEGRITY_FAILURE',
        hrStatus: 'SENSOR_INTEGRITY_FAILURE',
        reasonCodes: ['JOINT_SIGNAL_FREEZE'],
        summary: 'Both SpO2 and HR frozen.',
      },
    })
    const errored = buildPrediction({
      id: 'pred-err',
      predictionStatus: 'ERROR',
      inputQualityStatus: null,
      predictedClass: null,
      confidenceScore: null,
      errorMessage: 'AI sidecar timeout',
      windowStart: '2026-11-27T05:56:00Z',
      windowEnd: '2026-11-27T05:57:00Z',
      sensorQuality: {
        qualityEngineVersion: 'phase3b_sqe:1.0.1',
        overallStatus: 'INSUFFICIENT_EVIDENCE',
        modelEligible: false,
        spo2Status: 'INSUFFICIENT_EVIDENCE',
        hrStatus: 'INSUFFICIENT_EVIDENCE',
        reasonCodes: [],
        summary: null,
      },
    })
    mockService.getPatientOverview.mockResolvedValue(buildOverview({ predictions: [errored, rejected] }))
    mockService.getSessionPredictions.mockResolvedValue(page([rejected, errored]))
    renderPage()

    await screen.findByText(/Skipped \(signal quality\) · Both channels frozen simultaneously/)
    expect(screen.getByText('Integrity failure')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /AI Analysis/ }))
    expect(screen.getByText('Signal quality degraded — inference skipped')).toBeInTheDocument()
    expect(screen.getAllByText('Both channels frozen simultaneously').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('This window did not pass signal-quality thresholds, so no model score was generated.')).toBeInTheDocument()

    // Select errored prediction in history list
    const errorRow = screen.getByRole('button', { name: /Evaluation error/ })
    expect(errorRow.querySelector('.is-reviewed')).toBeNull()
    expect(errorRow.querySelector('.is-error')).not.toBeNull()
    fireEvent.click(errorRow)
    expect(screen.getByText('Evaluation failed after retries')).toBeInTheDocument()
    expect(screen.getAllByText('AI sidecar timeout').length).toBeGreaterThanOrEqual(1)
  })

  it('polls for delayed data with a 180-second backfill overlap window', async () => {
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

    // reading.measuredAt = 05:59:55Z -> 180s overlap = 05:56:55.000Z
    expect(mockService.getLatestReadings).toHaveBeenCalledWith('ses-1')
    expect(mockService.getSessionReadings).toHaveBeenLastCalledWith('ses-1', {
      from: '2026-11-27T05:56:55.000Z',
      page: 0,
      size: 1000,
    })
    expect(screen.getByText('91')).toBeInTheDocument()
  })

  it('shows simulator step/generation diagnostics, confirms cancel/end, and stops polling after end', async () => {
    vi.useFakeTimers()
    const running = { scenarioId: 'severe_osa', seed: 42, status: 'RUNNING', lastStep: 37, workerGeneration: 2 }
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
    expect(screen.getByText('step 37')).toBeInTheDocument()
    expect(screen.getByText('gen #2')).toBeInTheDocument()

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
