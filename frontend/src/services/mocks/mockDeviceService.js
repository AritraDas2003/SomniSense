import { devices, patients, sessions } from './mockStore.js'

const DEVICE_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const ENROLLMENT_STATUSES = new Set(['PENDING', 'ENROLLED', 'SETUP_REQUIRED'])
let nextGeneratedCode = 5

function wait(milliseconds = 300, signal) {
  return new Promise((resolve, reject) => {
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
}

function createMockError(message, status, code, fieldErrors = []) {
  return Object.assign(new Error(message), { status, code, fieldErrors })
}

function clean(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function findDeviceOrThrow(deviceId) {
  const device = devices.find((candidate) => candidate.id === deviceId)
  if (!device) {
    throw createMockError('The requested device could not be found.', 404, 'RESOURCE_NOT_FOUND')
  }
  return device
}

function generateDeviceCode() {
  let value = nextGeneratedCode++
  let suffix = ''
  for (let index = 0; index < 8; index += 1) {
    suffix = `${DEVICE_CODE_ALPHABET[value % DEVICE_CODE_ALPHABET.length]}${suffix}`
    value = Math.floor(value / DEVICE_CODE_ALPHABET.length)
  }
  return `DEV-${suffix}`
}

function updateDeviceResponse(device, changes) {
  Object.assign(device, changes, { updatedAt: new Date().toISOString() })
  return toDeviceResponse(device)
}

function toDeviceResponse(device) {
  const assignedPatient = device.assignedPatientId
    ? patients.find((patient) => patient.id === device.assignedPatientId) || null
    : null

  return {
    id: device.id,
    deviceCode: device.deviceCode,
    deviceType: device.deviceType,
    modelName: device.modelName ?? null,
    serialNumber: device.serialNumber ?? null,
    active: Boolean(device.isActive ?? device.active),
    enrollmentStatus: device.enrollmentStatus,
    connectivityStatus: device.connectivityStatus,
    lastSeenAt: device.lastSeenAt ?? null,
    registeredBy: device.registeredBy ?? null,
    createdAt: device.createdAt ?? null,
    updatedAt: device.updatedAt ?? device.createdAt ?? null,
    currentAssignment: assignedPatient
      ? {
          assignmentId: `mock-assign-${device.id}`,
          patientId: assignedPatient.id,
          patientCode: assignedPatient.patientCode,
          assignedAt: device.lastSeenAt,
        }
      : null,
  }
}

export async function listDevices(options = {}) {
  await wait()
  const {
    deviceType = 'ALL',
    enrollmentStatus = 'ALL',
    active,
    connectivity = 'ALL',
    q = '',
    page = 0,
    size = 20,
    sort = 'createdAt',
    direction = 'desc',
    signal,
  } = options

  await wait(300, signal)
  const queryText = (q || '').trim().toLowerCase()
  const filtered = devices.map(toDeviceResponse).filter((device) => {
    const matchesQuery =
      !queryText
      || `${device.deviceCode} ${device.modelName || ''} ${device.serialNumber || ''}`
        .toLowerCase()
        .includes(queryText)
    const matchesType = !deviceType || deviceType === 'ALL' || device.deviceType === deviceType
    const matchesEnrollment =
      !enrollmentStatus || enrollmentStatus === 'ALL' || device.enrollmentStatus === enrollmentStatus
    const matchesActive = active === undefined || device.active === active
    const matchesConnectivity =
      !connectivity || connectivity === 'ALL' || device.connectivityStatus === connectivity
    return matchesQuery && matchesType && matchesEnrollment && matchesActive && matchesConnectivity
  })
  const sortField = ['deviceCode', 'createdAt', 'lastSeenAt'].includes(sort) ? sort : 'createdAt'
  const multiplier = direction === 'asc' ? 1 : -1
  filtered.sort((left, right) => {
    const leftValue = left[sortField] || ''
    const rightValue = right[sortField] || ''
    return String(leftValue).localeCompare(String(rightValue)) * multiplier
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

export async function getDevice(deviceId, { signal } = {}) {
  await wait(200, signal)
  return toDeviceResponse(findDeviceOrThrow(deviceId))
}

export async function registerDevice(payload) {
  await wait(300)
  const fieldErrors = []
  if (!['PHYSICAL', 'SIMULATED'].includes(payload.deviceType)) {
    fieldErrors.push({ field: 'deviceType', message: 'Select a supported device type.' })
  }
  const suppliedCode = clean(payload.deviceCode)
  if (suppliedCode && !/^[A-Za-z0-9_-]{3,50}$/.test(suppliedCode)) {
    fieldErrors.push({ field: 'deviceCode', message: "Use 3–50 letters, numbers, '-' or '_'." })
  }
  for (const field of ['modelName', 'serialNumber']) {
    if (clean(payload[field])?.length > 100) {
      fieldErrors.push({ field, message: 'Must be 100 characters or fewer.' })
    }
  }
  if (fieldErrors.length) {
    throw createMockError('Request has invalid fields.', 400, 'VALIDATION_FAILED', fieldErrors)
  }

  const deviceCode = suppliedCode?.toUpperCase() || generateDeviceCode()
  if (devices.some((device) => device.deviceCode.toUpperCase() === deviceCode)) {
    throw createMockError('Device code is already registered.', 409, 'CONFLICT')
  }

  const createdAt = new Date().toISOString()
  const device = {
    id: `device-${Date.now()}-${nextGeneratedCode}`,
    deviceCode,
    deviceType: payload.deviceType,
    modelName: clean(payload.modelName),
    serialNumber: clean(payload.serialNumber),
    connectivityStatus: 'UNKNOWN',
    enrollmentStatus: payload.deviceType === 'SIMULATED' ? 'ENROLLED' : 'PENDING',
    isActive: true,
    lastSeenAt: null,
    assignedPatientId: null,
    createdAt,
    updatedAt: createdAt,
  }
  devices.unshift(device)
  return toDeviceResponse(device)
}

export async function updateDevice(deviceId, payload) {
  await wait(250)
  const fieldErrors = ['modelName', 'serialNumber']
    .filter((field) => clean(payload[field])?.length > 100)
    .map((field) => ({ field, message: 'Must be 100 characters or fewer.' }))
  if (fieldErrors.length) {
    throw createMockError('Request has invalid fields.', 400, 'VALIDATION_FAILED', fieldErrors)
  }
  const device = findDeviceOrThrow(deviceId)
  return updateDeviceResponse(device, {
    modelName: clean(payload.modelName),
    serialNumber: clean(payload.serialNumber),
  })
}

export async function changeDeviceEnrollment(deviceId, { enrollmentStatus }) {
  await wait(250)
  if (!ENROLLMENT_STATUSES.has(enrollmentStatus)) {
    throw createMockError('Select a supported enrollment status.', 400, 'MALFORMED_REQUEST')
  }
  return updateDeviceResponse(findDeviceOrThrow(deviceId), { enrollmentStatus })
}

export async function deactivateDevice(deviceId) {
  await wait(250)
  const device = findDeviceOrThrow(deviceId)
  if (device.isActive && device.assignedPatientId) {
    const patient = patients.find((candidate) => candidate.id === device.assignedPatientId)
    throw createMockError(
      `Device ${device.deviceCode} is assigned to patient ${patient?.patientCode || 'a patient'}; release it first.`,
      409,
      'DEVICE_IN_USE',
    )
  }
  return updateDeviceResponse(device, { isActive: false })
}

export async function reactivateDevice(deviceId) {
  await wait(250)
  return updateDeviceResponse(findDeviceOrThrow(deviceId), { isActive: true })
}

export async function assignDevice({ deviceId, patientId, replaceExisting = false }) {
  await wait(420)
  const device = devices.find((candidate) => candidate.id === deviceId)
  const patient = patients.find((candidate) => candidate.id === patientId)

  if (!device || !patient) {
    const error = new Error('The selected device or patient could not be found.')
    error.status = 404
    error.code = 'RESOURCE_NOT_FOUND'
    throw error
  }
  if (!device.isActive || device.enrollmentStatus !== 'ENROLLED') {
    const error = new Error(
      `Device ${device.deviceCode} must be active and ENROLLED to be assigned.`,
    )
    error.status = 409
    error.code = 'DEVICE_NOT_AVAILABLE'
    throw error
  }
  if (device.deviceType !== patient.sourceType) {
    const error = new Error(
      'Device type must match the patient’s source type (SIMULATED with SIMULATED, PHYSICAL with PHYSICAL).',
    )
    error.status = 400
    error.code = 'SOURCE_TYPE_MISMATCH'
    throw error
  }

  if (device.assignedPatientId === patientId) {
    return {
      id: `mock-assign-${device.id}`,
      active: true,
      deviceId: device.id,
      deviceCode: device.deviceCode,
      deviceType: device.deviceType,
      patientId: patient.id,
      patientCode: patient.patientCode,
      patientFullName: patient.fullName,
      assignedAt: new Date().toISOString(),
    }
  }

  const deviceOtherPatient = device.assignedPatientId
    ? patients.find((p) => p.id === device.assignedPatientId)
    : null
  const patientCurrentDevice = devices.find((d) => d.assignedPatientId === patientId) || null

  if ((deviceOtherPatient || patientCurrentDevice) && !replaceExisting) {
    if (deviceOtherPatient) {
      const error = new Error(
        `Device ${device.deviceCode} is already assigned to patient ${deviceOtherPatient.patientCode}. Send replaceExisting=true to reassign it.`,
      )
      error.status = 409
      error.code = 'DEVICE_ALREADY_ASSIGNED'
      throw error
    }
    const error = new Error(
      `Patient ${patient.patientCode} already has device ${patientCurrentDevice.deviceCode}. Send replaceExisting=true to replace it.`,
    )
    error.status = 409
    error.code = 'PATIENT_ALREADY_HAS_DEVICE'
    throw error
  }

  if (
    sessions.some(
      (s) =>
        s.status === 'ACTIVE'
        && ((deviceOtherPatient && s.patientId === deviceOtherPatient.id)
          || (patientCurrentDevice && s.patientId === patient.id)),
    )
  ) {
    const error = new Error('A monitoring session is active on the existing assignment; end the session first.')
    error.status = 409
    error.code = 'SESSION_ACTIVE'
    throw error
  }

  if (patientCurrentDevice) {
    patientCurrentDevice.assignedPatientId = null
  }
  device.assignedPatientId = patientId

  return {
    id: `mock-assign-${device.id}`,
    active: true,
    deviceId: device.id,
    deviceCode: device.deviceCode,
    deviceType: device.deviceType,
    patientId: patient.id,
    patientCode: patient.patientCode,
    patientFullName: patient.fullName,
    assignedAt: new Date().toISOString(),
  }
}

export async function releaseAssignment(assignmentId) {
  await wait()
  const device = devices.find((candidate) => `mock-assign-${candidate.id}` === assignmentId)
  if (!device) {
    throw createMockError('The requested assignment could not be found.', 404, 'RESOURCE_NOT_FOUND')
  }

  const patient = device.assignedPatientId
    ? patients.find((candidate) => candidate.id === device.assignedPatientId)
    : null
  if (patient && sessions.some((session) => (
    session.status === 'ACTIVE'
    && session.patientId === patient.id
    && (session.deviceId === device.id || session.deviceAssignmentId === assignmentId)
  ))) {
    throw createMockError(
      'This assignment has an active monitoring session. End the session before releasing the device.',
      409,
      'SESSION_ACTIVE',
    )
  }

  device.assignedPatientId = null
  return {
    id: assignmentId,
    active: false,
    deviceId: device.id,
    deviceCode: device.deviceCode,
    deviceType: device.deviceType,
    patientId: patient?.id ?? null,
    patientCode: patient?.patientCode ?? null,
    patientFullName: patient?.fullName ?? null,
    assignedBy: 'mock-staff',
    assignedAt: device.lastSeenAt ?? null,
    releasedBy: 'mock-staff',
    releasedAt: new Date().toISOString(),
  }
}
