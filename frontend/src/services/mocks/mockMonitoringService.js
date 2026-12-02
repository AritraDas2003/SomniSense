import { devices, patients, predictionsByPatientId, readingsByPatientId, sessions } from './mockStore.js'

const wait = (milliseconds = 300, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new DOMException('The request was cancelled.', 'AbortError'))
    return
  }

  const timer = window.setTimeout(() => {
    signal?.removeEventListener('abort', handleAbort)
    resolve()
  }, milliseconds)

  function handleAbort() {
    window.clearTimeout(timer)
    reject(new DOMException('The request was cancelled.', 'AbortError'))
  }

  signal?.addEventListener('abort', handleAbort, { once: true })
})

let nextMockSessionId = 1

function buildCurrentDevice(device) {
  if (!device) return null
  return {
    assignmentId: `mock-assign-${device.id}`,
    deviceId: device.id,
    deviceCode: device.deviceCode,
    connectivityStatus: device.connectivityStatus,
    lastSeenAt: device.lastSeenAt,
    assignedAt: device.lastSeenAt,
  }
}

function buildActiveSession(session) {
  if (!session) return null
  return {
    sessionId: session.id,
    sessionCode: session.sessionCode,
    startedAt: session.startedAt,
  }
}

function buildLatestReading(reading) {
  if (!reading) return null
  return {
    spo2: reading.spo2,
    heartRate: reading.heartRate,
    measuredAt: reading.measuredAt,
  }
}

function createMockError(message, status, code) {
  return Object.assign(new Error(message), { status, code })
}

function toSessionResponse(session) {
  const patient = patients.find((candidate) => candidate.id === session.patientId)
  const device = devices.find((candidate) => candidate.id === session.deviceId)
  const startedAt = session.startedAt
  const endedAt = session.endedAt ?? null
  const endTime = endedAt ? new Date(endedAt).getTime() : Date.now()

  return {
    id: session.id,
    sessionCode: session.sessionCode,
    status: session.status,
    sourceType: session.sourceType || device?.deviceType || patient?.sourceType || null,
    patientId: session.patientId,
    patientCode: patient?.patientCode || null,
    deviceAssignmentId: session.deviceAssignmentId || (device ? `mock-assign-${device.id}` : null),
    deviceId: session.deviceId,
    deviceCode: device?.deviceCode || session.deviceCode || null,
    startedBy: session.startedBy || 'mock-staff',
    startedAt,
    endedBy: session.endedBy || null,
    endedAt,
    durationSeconds: Math.max(0, Math.floor((endTime - new Date(startedAt).getTime()) / 1000)),
  }
}

export async function listSessions(options = {}) {
  await wait(240, options.signal)
  const {
    page = 0,
    size = 20,
    patientId,
    status,
    startedFrom,
    startedTo,
  } = options
  const from = startedFrom ? new Date(startedFrom).getTime() : null
  const to = startedTo ? new Date(startedTo).getTime() : null
  const filtered = sessions
    .filter((session) => !patientId || session.patientId === patientId)
    .filter((session) => !status || status === 'ALL' || session.status === status)
    .filter((session) => from === null || new Date(session.startedAt).getTime() >= from)
    .filter((session) => to === null || new Date(session.startedAt).getTime() < to)
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())
  const totalElements = filtered.length
  const safeSize = Math.max(1, Math.min(100, size))
  const totalPages = Math.ceil(totalElements / safeSize)
  const safePage = Math.max(0, Math.min(page, Math.max(0, totalPages - 1)))

  return {
    content: filtered.slice(safePage * safeSize, (safePage + 1) * safeSize).map(toSessionResponse),
    page: safePage,
    size: safeSize,
    totalElements,
    totalPages,
  }
}

export async function getSession(sessionId, options = {}) {
  await wait(240, options.signal)
  const session = sessions.find((candidate) => candidate.id === sessionId)
  if (!session) throw createMockError('Monitoring session could not be found.', 404, 'RESOURCE_NOT_FOUND')
  return toSessionResponse(session)
}

export async function startSession({ patientId, deviceAssignmentId }) {
  await wait(240)
  const patient = patients.find((candidate) => candidate.id === patientId)
  if (!patient) throw createMockError('Patient could not be found.', 404, 'RESOURCE_NOT_FOUND')
  if (patient.status !== 'ACTIVE') {
    throw createMockError('The patient must be active to start monitoring.', 409, 'PATIENT_NOT_ACTIVE')
  }

  const device = devices.find((candidate) => candidate.assignedPatientId === patientId)
  if (!device) {
    throw createMockError('Assign an eligible device before starting monitoring.', 409, 'NO_ACTIVE_ASSIGNMENT')
  }
  const activeAssignmentId = `mock-assign-${device.id}`
  if (deviceAssignmentId && deviceAssignmentId !== activeAssignmentId) {
    throw createMockError('The patient assignment changed. Refresh and try again.', 409, 'ASSIGNMENT_MISMATCH')
  }
  if (!device.isActive || device.enrollmentStatus !== 'ENROLLED') {
    throw createMockError('The assigned device must be active and enrolled.', 409, 'DEVICE_NOT_AVAILABLE')
  }
  if (device.deviceType !== patient.sourceType) {
    throw createMockError('The device type must match the patient source type.', 400, 'SOURCE_TYPE_MISMATCH')
  }

  const activeSession = sessions.find((session) => session.patientId === patientId && session.status === 'ACTIVE')
  if (activeSession) {
    if (activeSession.deviceAssignmentId === activeAssignmentId || activeSession.deviceId === device.id) {
      return toSessionResponse(activeSession)
    }
    throw createMockError('The patient already has an active monitoring session.', 409, 'SESSION_ALREADY_ACTIVE')
  }

  const startedAt = new Date().toISOString()
  const dateCode = startedAt.slice(0, 10).replace(/-/g, '')
  const session = {
    id: `mock-session-${Date.now()}-${nextMockSessionId}`,
    sessionCode: `SES-${dateCode}-${String(nextMockSessionId).padStart(6, '0')}`,
    patientId,
    deviceId: device.id,
    deviceAssignmentId: activeAssignmentId,
    sourceType: device.deviceType,
    status: 'ACTIVE',
    startedBy: 'mock-staff',
    startedAt,
    endedBy: null,
    endedAt: null,
    readings: [],
    predictions: [],
  }
  nextMockSessionId += 1
  sessions.push(session)
  return toSessionResponse(session)
}

async function finishSession(sessionId, status) {
  await wait(240)
  const session = sessions.find((candidate) => candidate.id === sessionId)
  if (!session) throw createMockError('Monitoring session could not be found.', 404, 'RESOURCE_NOT_FOUND')
  if (session.status === status) return toSessionResponse(session)
  if (session.status !== 'ACTIVE') {
    throw createMockError(
      `The ${session.status.toLowerCase()} session cannot be changed to ${status}.`,
      409,
      'INVALID_SESSION_TRANSITION',
    )
  }

  session.status = status
  session.endedAt = new Date().toISOString()
  session.endedBy = 'mock-staff'
  return toSessionResponse(session)
}

export async function endSession(sessionId) {
  return finishSession(sessionId, 'ENDED')
}

export async function cancelSession(sessionId) {
  return finishSession(sessionId, 'CANCELLED')
}

export function getPatientRow(patient) {
  const device = devices.find((candidate) => candidate.assignedPatientId === patient.id) || null
  const patientReadings = readingsByPatientId[patient.id] || []
  const latestRaw = patientReadings.length ? patientReadings[patientReadings.length - 1] : null
  const patientSession =
    sessions.find((session) => session.patientId === patient.id && session.status === 'ACTIVE') || null

  return {
    id: patient.id,
    patientCode: patient.patientCode,
    fullName: patient.fullName,
    alias: patient.alias,
    sourceType: patient.sourceType,
    status: patient.status,
    createdAt: patient.createdAt,
    currentDevice: buildCurrentDevice(device),
    activeSession: buildActiveSession(patientSession),
    latestReading: buildLatestReading(latestRaw),
    reviewStatus: predictionsByPatientId[patient.id]?.[0]?.predictionStatus || 'NONE',
  }
}

export async function getDashboard() {
  await wait()
  const patientRows = patients.map(getPatientRow)
  const activeSessions = sessions.filter((session) => session.status === 'ACTIVE')
  const patientsById = new Map(patientRows.map((patient) => [patient.id, patient]))
  const activeSessionsList = activeSessions.map((session) => {
    const patient = patientsById.get(session.patientId)
    const device = devices.find((candidate) => candidate.id === session.deviceId)
    const latestPrediction = predictionsByPatientId[session.patientId]?.[0] || null

    return {
      sessionId: session.id,
      sessionCode: session.sessionCode,
      patientId: session.patientId,
      patientCode: patient?.patientCode || null,
      patientDisplayName: patient?.alias || patient?.fullName || null,
      sourceType: patient?.sourceType || null,
      deviceId: device?.id || null,
      deviceCode: device?.deviceCode || null,
      connectivityStatus: device?.connectivityStatus || 'UNKNOWN',
      deviceLastSeenAt: device?.lastSeenAt || null,
      startedAt: session.startedAt,
      simulation: null,
      latestReading: patient?.latestReading || null,
      latestPrediction,
    }
  })
  const predictionStatuses = activeSessionsList
    .map((session) => session.latestPrediction?.predictionStatus)
    .filter(Boolean)
  const dataIssues = devices.filter(
    (device) =>
      device.isActive
      && (device.connectivityStatus === 'DISCONNECTED' || device.connectivityStatus === 'STALE'),
  ).length

  return {
    generatedAt: new Date().toISOString(),
    modelVersion: 'mock-model-c',
    summary: {
      patientCount: patients.length,
      activeSessions: activeSessions.length,
      activeSessionsReturned: activeSessionsList.length,
      activeSessionsTruncated: false,
      itemsNeedingReview: predictionStatuses.filter((status) => status === 'NEEDS_REVIEW').length,
      dataIssues,
      activeSessionStatuses: {
        completed: predictionStatuses.filter((status) => status === 'COMPLETED').length,
        needsReview: predictionStatuses.filter((status) => status === 'NEEDS_REVIEW').length,
        rejected: predictionStatuses.filter((status) => status === 'REJECTED').length,
        error: predictionStatuses.filter((status) => status === 'ERROR').length,
        degradedWindows: 0,
        pendingRetryJobs: 0,
      },
    },
    activeSessionsList,
    patients: patientRows.slice(0, 4),
    dataMode: 'MOCK',
  }
}

export async function getPatients(options = {}) {
  await wait(300, options.signal)
  const {
    q = '',
    sourceType = 'ALL',
    status = 'ALL',
    page = 0,
    size = 20,
    sort = 'createdAt',
    direction = 'desc',
  } = options

  const sortFields = {
    patientCode: 'patientCode',
    fullName: 'fullName',
    createdAt: 'createdAt',
  }
  if (!sortFields[sort] || !['asc', 'desc'].includes(direction)) {
    const error = new Error('The requested patient sort is not supported.')
    error.status = 400
    error.code = 'INVALID_REQUEST'
    throw error
  }

  const queryText = q.trim().toLowerCase()
  const filtered = patients.map(getPatientRow).filter((patient) => {
    const haystack = `${patient.patientCode} ${patient.fullName} ${patient.alias || ''}`.toLowerCase()
    const matchesQuery = !queryText || haystack.includes(queryText)
    const matchesSource = !sourceType || sourceType === 'ALL' || patient.sourceType === sourceType
    const matchesStatus = !status || status === 'ALL' || patient.status === status
    return matchesQuery && matchesSource && matchesStatus
  })
  filtered.sort((left, right) => {
    const leftValue = left[sortFields[sort]]
    const rightValue = right[sortFields[sort]]
    const comparison = sort === 'createdAt'
      ? new Date(leftValue).getTime() - new Date(rightValue).getTime()
      : String(leftValue).localeCompare(String(rightValue))
    if (comparison !== 0) return direction === 'asc' ? comparison : -comparison
    return left.id.localeCompare(right.id)
  })

  const totalElements = filtered.length
  const totalPages = Math.max(1, Math.ceil(totalElements / size))
  const safePage = Math.min(Math.max(0, page), totalPages - 1)
  const content = filtered.slice(safePage * size, (safePage + 1) * size)

  return {
    content,
    page: safePage,
    size,
    totalElements,
    totalPages: totalElements === 0 ? 0 : totalPages,
  }
}

export async function getPatientOverview(patientId) {
  await wait(240)
  const patient = patients.find((candidate) => candidate.id === patientId)
  if (!patient) {
    const error = new Error('Patient could not be found.')
    error.status = 404
    error.code = 'RESOURCE_NOT_FOUND'
    throw error
  }

  const device = devices.find((candidate) => candidate.assignedPatientId === patientId) || null
  const patientSessions = sessions
    .filter((session) => session.patientId === patientId)
    .sort((left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime())
  const patientSession = patientSessions.find((session) => session.status === 'ACTIVE') || null
  const latestSession = patientSession || patientSessions[0] || null
  const readings = latestSession?.readings ?? readingsByPatientId[patientId] ?? []
  const predictions = latestSession?.predictions ?? predictionsByPatientId[patientId] ?? []
  const latestRaw = readings.length ? readings[readings.length - 1] : null
  const latestSpo2Row = [...readings].reverse().find((r) => r.spo2 !== null) || null
  const latestHrRow = [...readings].reverse().find((r) => r.heartRate !== null) || null

  const latestReadings = patientSession
    ? {
        sessionId: patientSession.id,
        sessionStatus: patientSession.status,
        sourceType: device?.deviceType || patient.sourceType,
        connectivityStatus: device?.connectivityStatus || 'UNKNOWN',
        deviceLastSeenAt: device?.lastSeenAt || null,
        latest: latestRaw,
        lastSpo2: latestSpo2Row
          ? { value: latestSpo2Row.spo2, measuredAt: latestSpo2Row.measuredAt }
          : null,
        lastHeartRate: latestHrRow
          ? { value: latestHrRow.heartRate, measuredAt: latestHrRow.measuredAt }
          : null,
      }
    : null

  return {
    patient: {
      ...patient,
      currentDevice: buildCurrentDevice(device),
      activeSession: buildActiveSession(patientSession),
      latestReading: buildLatestReading(latestRaw),
    },
    session: latestSession
      ? {
          ...latestSession,
          sourceType: latestSession.sourceType || devices.find((candidate) => candidate.id === latestSession.deviceId)?.deviceType || patient.sourceType,
          deviceCode: devices.find((candidate) => candidate.id === latestSession.deviceId)?.deviceCode || latestSession.deviceCode || null,
        }
      : null,
    latestReadings,
    readings,
    predictions,
    dataMode: 'MOCK',
    mlAvailable: true,
  }
}
