import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockHttp = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('../services/api/apiConfig.js', () => ({
  useMockApi: false,
  apiBaseUrl: 'http://localhost:8080/api/v1',
}))

vi.mock('../services/api/httpClient.js', () => ({
  default: mockHttp,
}))

import { getDashboard } from '../services/dashboardService'
import {
  cancelSession,
  endSession,
  getPatients,
  getPatientOverview,
  getSession,
  getSessions,
  pauseSimulation,
  resumeSimulation,
  startSession,
  startSimulation,
  stopSimulation,
} from '../services/patientService'

describe('LIVE API service integration layer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fetches consolidated summary once in dashboardService.getDashboard()', async () => {
    mockHttp.get.mockResolvedValueOnce({
      generatedAt: '2026-11-27T06:00:00Z',
      modelVersion: 'phase7_model_c:1.0.0',
      summary: {
        patientCount: 0,
        activeSessions: 0,
        activeSessionsReturned: 0,
        activeSessionsTruncated: false,
        itemsNeedingReview: 0,
        dataIssues: 0,
        activeSessionStatuses: {
          completed: 0,
          needsReview: 0,
          rejected: 0,
          error: 0,
          degradedWindows: 0,
          pendingRetryJobs: 0,
        },
      },
      activeSessionsList: [],
      recentPatients: [],
    })

    const res = await getDashboard()
    expect(mockHttp.get).toHaveBeenCalledTimes(1)
    expect(mockHttp.get).toHaveBeenCalledWith('/dashboard/summary')
    expect(res.dataMode).toBe('LIVE')
    expect(res.summary.patientCount).toBe(0)
    expect(res.patients).toEqual([])
  })

  it('rejects incomplete dashboard summaries instead of inventing zero counts', async () => {
    mockHttp.get.mockResolvedValueOnce({
      activeSessionsList: [],
      recentPatients: [],
    })

    await expect(getDashboard()).rejects.toThrow('The dashboard response was incomplete.')
  })

  it('passes patient pagination, filters, sorting, and cancellation to the shared client', async () => {
    const controller = new AbortController()
    mockHttp.get.mockResolvedValueOnce({
      content: [],
      page: 1,
      size: 10,
      totalElements: 0,
      totalPages: 0,
    })

    await getPatients({
      page: 1,
      size: 10,
      q: ' SS-2401 ',
      sourceType: 'SIMULATED',
      status: 'ACTIVE',
      sort: 'fullName',
      direction: 'asc',
      signal: controller.signal,
    })

    expect(mockHttp.get).toHaveBeenCalledWith('/patients', {
      params: {
        page: 1,
        size: 10,
        sort: 'fullName',
        direction: 'asc',
        q: 'SS-2401',
        sourceType: 'SIMULATED',
        status: 'ACTIVE',
      },
      signal: controller.signal,
    })
  })

  it('loads predictions and handles 404 simulation cleanly in getPatientOverview()', async () => {
    const sim404 = Object.assign(new Error('Not found'), { status: 404 })
    mockHttp.get.mockImplementation((url) => {
      if (url === '/patients/pt-1') {
        return Promise.resolve({
          id: 'pt-1',
          patientCode: 'PT-001',
          sourceType: 'SIMULATED',
          activeSession: { sessionId: 'ses-1', sessionCode: 'SES-1' },
        })
      }
      if (url === '/sessions/ses-1') {
        return Promise.resolve({ id: 'ses-1', status: 'ACTIVE', sourceType: 'SIMULATED' })
      }
      if (url === '/sessions/ses-1/readings/latest') {
        return Promise.resolve({ connectivityStatus: 'CONNECTED', latest: null })
      }
      if (url === '/sessions/ses-1/readings') {
        return Promise.resolve({ content: [], totalPages: 1 })
      }
      if (url === '/sessions/ses-1/predictions/latest') {
        return Promise.resolve({
          sessionId: 'ses-1',
          hasPrediction: true,
          latest: { id: 'pred-1', predictionStatus: 'NEEDS_REVIEW', predictedClass: 'APNEA_EVENT', confidenceScore: 0.91 },
        })
      }
      if (url === '/sessions/ses-1/predictions') {
        return Promise.resolve({
          content: [{ id: 'pred-1', predictionStatus: 'NEEDS_REVIEW', predictedClass: 'APNEA_EVENT', confidenceScore: 0.91 }],
        })
      }
      if (url === '/sessions/ses-1/simulation') {
        return Promise.reject(sim404)
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })

    const overview = await getPatientOverview('pt-1')
    expect(overview.mlAvailable).toBe(true)
    expect(overview.simulation).toBeNull()
    expect(overview.latestPrediction.id).toBe('pred-1')
    expect(overview.predictions).toHaveLength(1)
  })

  it('returns patient readings when prediction endpoints are unavailable', async () => {
    mockHttp.get.mockImplementation((url) => {
      if (url === '/patients/pt-1') {
        return Promise.resolve({
          id: 'pt-1',
          patientCode: 'PT-001',
          sourceType: 'PHYSICAL',
          activeSession: { sessionId: 'ses-1', sessionCode: 'SES-1' },
        })
      }
      if (url === '/sessions/ses-1') {
        return Promise.resolve({ id: 'ses-1', status: 'ACTIVE', sourceType: 'PHYSICAL' })
      }
      if (url === '/sessions/ses-1/readings/latest') {
        return Promise.resolve({ connectivityStatus: 'CONNECTED', latest: { spo2: 96, heartRate: 67 } })
      }
      if (url === '/sessions/ses-1/readings') {
        return Promise.resolve({ content: [{ id: 'reading-1', spo2: 96, heartRate: 67 }], totalPages: 1 })
      }
      if (url.startsWith('/sessions/ses-1/predictions')) {
        return Promise.reject(new Error('Prediction service is unavailable.'))
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`))
    })

    const overview = await getPatientOverview('pt-1')

    expect(overview.readings).toHaveLength(1)
    expect(overview.latestReadings.latest.spo2).toBe(96)
    expect(overview.predictions).toEqual([])
    expect(overview.mlAvailable).toBe(false)
    expect(overview.predictionError).toContain('Prediction service is unavailable.')
  })

  it('routes session and simulator controls through Spring Boot endpoints', async () => {
    mockHttp.post.mockResolvedValue({ ok: true })

    await startSession({ patientId: 'pt-1', deviceAssignmentId: 'asg-1' })
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions', { patientId: 'pt-1', deviceAssignmentId: 'asg-1' })

    await endSession('ses-1')
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/end')

    await cancelSession('ses-1')
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/cancel')

    await startSimulation('ses-1', {
      scenarioId: 'severe_osa',
      seed: '123',
      cadenceHz: '2.5',
      playbackSpeed: '5',
      qualityPreset: 'NOISY',
    })
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/simulation/start', {
      scenarioId: 'severe_osa',
      cadenceHz: 2.5,
      playbackSpeed: 5,
      seed: 123,
      qualityPreset: 'NOISY',
    })

    await pauseSimulation('ses-1')
    await resumeSimulation('ses-1')
    await stopSimulation('ses-1')
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/simulation/pause')
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/simulation/resume')
    expect(mockHttp.post).toHaveBeenCalledWith('/sessions/ses-1/simulation/stop')
  })

  it('rejects invalid simulator settings before sending a request', async () => {
    await expect(startSimulation('ses-1', { cadenceHz: 0 })).rejects.toThrow('Cadence must be between 0.1 and 10 Hz.')
    await expect(startSimulation('ses-1', { seed: '-1' })).rejects.toThrow('Seed must be a non-negative whole number')
    expect(mockHttp.post).not.toHaveBeenCalled()
  })

  it('passes supported session filters and cancellation to the shared client', async () => {
    const controller = new AbortController()
    mockHttp.get.mockResolvedValueOnce({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
    })

    await getSessions({
      page: 0,
      size: 20,
      patientId: 'patient-1',
      status: 'ACTIVE',
      startedFrom: '2026-11-29T00:00:00.000Z',
      startedTo: '2026-11-30T00:00:00.000Z',
      signal: controller.signal,
    })

    expect(mockHttp.get).toHaveBeenCalledWith('/sessions', {
      params: {
        page: 0,
        size: 20,
        patientId: 'patient-1',
        status: 'ACTIVE',
        startedFrom: '2026-11-29T00:00:00.000Z',
        startedTo: '2026-11-30T00:00:00.000Z',
      },
      signal: controller.signal,
    })
  })

  it('loads one session detail through the shared client with cancellation support', async () => {
    const controller = new AbortController()
    mockHttp.get.mockResolvedValueOnce({ id: 'session/one' })
    await getSession('session/one', { signal: controller.signal })

    expect(mockHttp.get).toHaveBeenCalledWith('/sessions/session%2Fone', { signal: controller.signal })
  })
})
