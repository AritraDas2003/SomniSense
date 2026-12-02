import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'
import * as mockPatientService from './mocks/mockPatientService.js'
import * as mockMonitoringService from './mocks/mockMonitoringService.js'

function buildQueryParams(options = {}) {
  const params = {}
  if (options.page !== undefined) params.page = options.page
  if (options.size !== undefined) params.size = options.size
  if (options.sort) params.sort = options.sort
  if (options.direction) params.direction = options.direction
  if (options.q && options.q.trim()) params.q = options.q.trim()
  if (options.sourceType && options.sourceType !== 'ALL') params.sourceType = options.sourceType
  if (options.status && options.status !== 'ALL') params.status = options.status
  return params
}

function buildSessionQueryParams(options = {}) {
  const params = {}
  if (options.page !== undefined) params.page = options.page
  if (options.size !== undefined) params.size = options.size
  if (options.patientId) params.patientId = options.patientId
  if (options.status && options.status !== 'ALL') params.status = options.status
  if (options.startedFrom) params.startedFrom = options.startedFrom
  if (options.startedTo) params.startedTo = options.startedTo
  return params
}

export async function getPatients(options = {}) {
  if (useMockApi) return mockPatientService.listPatients(options)
  const requestConfig = { params: buildQueryParams(options) }
  if (options.signal) requestConfig.signal = options.signal
  return httpClient.get('/patients', requestConfig)
}

export async function getSessions(options = {}) {
  const { signal, ...filters } = options
  if (useMockApi) return mockMonitoringService.listSessions({ ...filters, signal })
  return httpClient.get('/sessions', {
    params: buildSessionQueryParams(filters),
    ...(signal ? { signal } : {}),
  })
}

export async function getSession(sessionId, { signal } = {}) {
  const encodedId = encodeURIComponent(sessionId)
  if (useMockApi) return mockMonitoringService.getSession(encodedId, { signal })
  return httpClient.get(`/sessions/${encodedId}`, signal ? { signal } : undefined)
}

export async function createPatient(input) {
  const payload = {
    fullName: input.fullName?.trim() ?? '',
    alias: input.alias?.trim() ? input.alias.trim() : null,
    sourceType: input.sourceType,
  }
  payload.dateOfBirth = input.dateOfBirth || null
  payload.gender = input.gender || null
  if (input.contact && Object.values(input.contact).some((value) => String(value || '').trim())) {
    payload.contact = normalizeBlock(input.contact)
  }
  if (input.medicalDetails && Object.values(input.medicalDetails).some((value) => String(value || '').trim())) {
    payload.medicalDetails = normalizeBlock(input.medicalDetails)
  }

  if (useMockApi) return mockPatientService.createPatient(payload)
  return httpClient.post('/patients', payload)
}

function normalizeBlock(block) {
  return Object.fromEntries(
    Object.entries(block).map(([key, value]) => {
      const normalized = typeof value === 'string' ? value.trim() || null : value ?? null
      return [key, key === 'email' && normalized ? normalized.toLowerCase() : normalized]
    }),
  )
}

export async function getPatient(patientId, options = {}) {
  if (useMockApi) return mockPatientService.getPatient(patientId, options)
  const requestConfig = {}
  if (options.signal) requestConfig.signal = options.signal
  return httpClient.get(`/patients/${encodeURIComponent(patientId)}`, requestConfig)
}

export async function updatePatientProfile(patientId, input) {
  const payload = {
    fullName: input.fullName?.trim() ?? '',
    alias: input.alias?.trim() || null,
    dateOfBirth: input.dateOfBirth || null,
    gender: input.gender || null,
  }
  if (useMockApi) return mockPatientService.updatePatientProfile(patientId, payload)
  return httpClient.put(`/patients/${encodeURIComponent(patientId)}`, payload)
}

export async function updatePatientContact(patientId, input) {
  const payload = normalizeBlock(input)
  if (useMockApi) return mockPatientService.updatePatientContact(patientId, payload)
  return httpClient.put(`/patients/${encodeURIComponent(patientId)}/contact`, payload)
}

export async function updatePatientMedicalDetails(patientId, input) {
  const payload = normalizeBlock(input)
  if (useMockApi) return mockPatientService.updatePatientMedicalDetails(patientId, payload)
  return httpClient.put(`/patients/${encodeURIComponent(patientId)}/medical-details`, payload)
}

export async function changePatientStatus(patientId, status) {
  const payload = { status }
  if (useMockApi) return mockPatientService.changePatientStatus(patientId, status)
  return httpClient.patch(`/patients/${encodeURIComponent(patientId)}/status`, payload)
}

async function fetchSimulationSafe(encodedSessionId) {
  try {
    return await httpClient.get(`/sessions/${encodedSessionId}/simulation`)
  } catch (err) {
    if (err?.status === 404) return null
    throw err
  }
}

export async function getPatientOverview(patientId) {
  if (useMockApi) return mockMonitoringService.getPatientOverview(patientId)

  const encodedId = encodeURIComponent(patientId)
  const patient = await httpClient.get(`/patients/${encodedId}`)

  let targetSessionId = patient.activeSession?.sessionId || null
  let session = null

  if (!targetSessionId) {
    const recentSessions = await httpClient.get('/sessions', {
      params: { patientId, page: 0, size: 1 },
    })
    if (recentSessions?.content?.length > 0) {
      session = recentSessions.content[0]
      targetSessionId = session.id
    }
  }

  if (!targetSessionId) {
    return {
      patient,
      session: null,
      latestReadings: null,
      readings: [],
      latestPrediction: null,
      predictions: [],
      simulation: null,
      generatedAt: new Date().toISOString(),
      dataMode: 'LIVE',
      mlAvailable: true,
      predictionError: null,
    }
  }

  const encodedSessionId = encodeURIComponent(targetSessionId)
  const [resolvedSession, latestReadings, firstPage, simulation] = await Promise.all([
    session ? Promise.resolve(session) : httpClient.get(`/sessions/${encodedSessionId}`),
    httpClient.get(`/sessions/${encodedSessionId}/readings/latest`),
    httpClient.get(`/sessions/${encodedSessionId}/readings`, {
      params: { page: 0, size: 300 },
    }),
    patient.sourceType === 'SIMULATED' ? fetchSimulationSafe(encodedSessionId) : Promise.resolve(null),
  ])
  const [latestPredictionResult, predictionsPageResult] = await Promise.allSettled([
    httpClient.get(`/sessions/${encodedSessionId}/predictions/latest`),
    httpClient.get(`/sessions/${encodedSessionId}/predictions`, {
      params: { page: 0, size: 20 },
    }),
  ])

  let readings = firstPage?.content || []
  if (firstPage && firstPage.totalPages > 1) {
    const lastPage = await httpClient.get(`/sessions/${encodedSessionId}/readings`, {
      params: { page: firstPage.totalPages - 1, size: 300 },
    })
    readings = lastPage?.content || readings
  }

  const latestPredictionResponse = latestPredictionResult.status === 'fulfilled'
    ? latestPredictionResult.value
    : null
  const predictionsPage = predictionsPageResult.status === 'fulfilled'
    ? predictionsPageResult.value
    : null
  const latestPrediction = latestPredictionResponse?.hasPrediction
    ? latestPredictionResponse.latest
    : predictionsPage?.content?.[0] || null
  const predictions = predictionsPage?.content
    || (latestPrediction ? [latestPrediction] : [])
  const predictionErrors = [latestPredictionResult, predictionsPageResult]
    .filter((result) => result.status === 'rejected')
    .map((result) => result.reason?.message || String(result.reason || 'AI prediction request failed.'))
    .filter((message, index, messages) => messages.indexOf(message) === index)
  const predictionError = predictionErrors.length
    ? `AI prediction data could not be fully refreshed: ${predictionErrors.join(' ')}`
    : null

  return {
    patient,
    session: resolvedSession,
    latestReadings,
    readings,
    latestPrediction,
    predictions,
    simulation,
    generatedAt: new Date().toISOString(),
    dataMode: 'LIVE',
    mlAvailable: !predictionError,
    predictionError,
  }
}

// Small reads used by the monitoring page to fetch only what changed. Live API mode only.
export async function getSessionReadings(sessionId, params = {}) {
  return httpClient.get(`/sessions/${encodeURIComponent(sessionId)}/readings`, { params })
}

export async function getLatestReadings(sessionId) {
  return httpClient.get(`/sessions/${encodeURIComponent(sessionId)}/readings/latest`)
}

export async function getSessionPredictions(sessionId, params = {}) {
  return httpClient.get(`/sessions/${encodeURIComponent(sessionId)}/predictions`, { params })
}

export async function getSimulation(sessionId) {
  return fetchSimulationSafe(encodeURIComponent(sessionId))
}

export async function startSession({ patientId, deviceAssignmentId = null }) {
  const payload = { patientId }
  if (deviceAssignmentId) payload.deviceAssignmentId = deviceAssignmentId
  if (useMockApi) return mockMonitoringService.startSession(payload)
  return httpClient.post('/sessions', payload)
}

export async function endSession(sessionId) {
  const encodedId = encodeURIComponent(sessionId)
  if (useMockApi) return mockMonitoringService.endSession(encodedId)
  return httpClient.post(`/sessions/${encodedId}/end`)
}

export async function cancelSession(sessionId) {
  const encodedId = encodeURIComponent(sessionId)
  if (useMockApi) return mockMonitoringService.cancelSession(encodedId)
  return httpClient.post(`/sessions/${encodedId}/cancel`)
}

export async function startSimulation(sessionId, options = {}) {
  if (useMockApi) throw new Error('Simulator control is only supported in LIVE API mode.')
  const cadenceHz = options.cadenceHz == null ? 1.0 : Number(options.cadenceHz)
  const playbackSpeed = options.playbackSpeed == null ? 1.0 : Number(options.playbackSpeed)
  if (!Number.isFinite(cadenceHz) || cadenceHz < 0.1 || cadenceHz > 10.0) {
    throw new Error('Cadence must be between 0.1 and 10 Hz.')
  }
  if (!Number.isFinite(playbackSpeed) || playbackSpeed < 0.5 || playbackSpeed > 60.0) {
    throw new Error('Playback speed must be between 0.5 and 60.')
  }
  const payload = {
    scenarioId: options.scenarioId || 'normal_sleep',
    cadenceHz,
    playbackSpeed,
  }
  if (options.seed !== undefined && options.seed !== '' && options.seed !== null) {
    const parsedSeed = Number(options.seed)
    if (!Number.isSafeInteger(parsedSeed) || parsedSeed < 0) {
      throw new Error('Seed must be a non-negative whole number within the safe integer range.')
    }
    payload.seed = parsedSeed
  }
  if (options.qualityPreset) payload.qualityPreset = options.qualityPreset
  return httpClient.post(`/sessions/${encodeURIComponent(sessionId)}/simulation/start`, payload)
}

export async function pauseSimulation(sessionId) {
  if (useMockApi) throw new Error('Simulator control is only supported in LIVE API mode.')
  return httpClient.post(`/sessions/${encodeURIComponent(sessionId)}/simulation/pause`)
}

export async function resumeSimulation(sessionId) {
  if (useMockApi) throw new Error('Simulator control is only supported in LIVE API mode.')
  return httpClient.post(`/sessions/${encodeURIComponent(sessionId)}/simulation/resume`)
}

export async function stopSimulation(sessionId) {
  if (useMockApi) throw new Error('Simulator control is only supported in LIVE API mode.')
  return httpClient.post(`/sessions/${encodeURIComponent(sessionId)}/simulation/stop`)
}
