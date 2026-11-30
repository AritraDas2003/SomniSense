// Turns backend API responses into the shapes the monitoring screens draw.
// Rule: a value the backend does not have stays null (shown as "—"). Nothing is invented.
import { DELAYED_AFTER_MS, GAP_AFTER_MS } from './monitoringConfig'

const toTime = (value) => (value ? new Date(value).getTime() : null)

export function ageFrom(dateOfBirth, now = Date.now()) {
  if (!dateOfBirth) return null
  const birth = new Date(dateOfBirth)
  const today = new Date(now)
  let age = today.getFullYear() - birth.getFullYear()
  const beforeBirthday = today.getMonth() < birth.getMonth()
    || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
  if (beforeBirthday) age -= 1
  return Number.isFinite(age) && age >= 0 ? age : null
}

export function toPatientView(patient) {
  const contact = patient.contact || {}
  const medical = patient.medicalDetails || {}
  const primaryContact = [contact.emergencyContactName, contact.emergencyContactRelationship]
    .filter(Boolean)
    .join(' · ')
  return {
    id: patient.id,
    code: patient.patientCode,
    name: patient.alias || patient.fullName,
    fullName: patient.fullName,
    age: ageFrom(patient.dateOfBirth),
    sex: patient.gender || null,
    dateOfBirth: patient.dateOfBirth || null,
    registeredAt: patient.createdAt || null,
    status: patient.status,
    sourceType: patient.sourceType,
    contact: {
      primaryContact: primaryContact || null,
      primaryContactPhone: contact.emergencyContactPhone || null,
      phone: contact.phone || null,
      email: contact.email || null,
      address: [contact.addressLine, contact.city, contact.state, contact.postalCode].filter(Boolean).join(', ') || null,
    },
    medical: {
      history: medical.medicalHistory || null,
      sleepDisorder: medical.sleepDisorder || null,
      medications: medical.medications || null,
      notes: medical.notes || null,
    },
  }
}

export function toDeviceView(overview, deviceDetail) {
  const current = overview.patient.currentDevice
  const code = current?.deviceCode || overview.session?.deviceCode || null
  const detail = deviceDetail && deviceDetail.deviceCode === code ? deviceDetail : null
  const connectivity = overview.latestReadings?.connectivityStatus || current?.connectivityStatus || 'UNKNOWN'
  return {
    assigned: Boolean(current),
    code,
    name: detail?.modelName || code || 'No device assigned',
    type: detail?.deviceType || overview.session?.sourceType || null,
    enrollmentStatus: detail?.enrollmentStatus || null,
    connectivity,
    assignedAt: current?.assignedAt || null,
    lastSeenAt: overview.latestReadings?.deviceLastSeenAt || current?.lastSeenAt || null,
    assignedPatient: current ? (overview.patient.alias || overview.patient.fullName) : null,
  }
}

export function toSessionView(overview) {
  const { session, simulation, patient } = overview
  if (!session) {
    return { id: null, code: null, status: null, sourceType: patient.sourceType, startedAt: null, endedAt: null, events: [] }
  }
  // Only events the backend really recorded: session start/end and the simulator run.
  const events = []
  if (session.startedAt) events.push({ time: session.startedAt, label: 'Monitoring session started', kind: 'session' })
  if (simulation?.startedAt) {
    events.push({ time: simulation.startedAt, label: `Simulator started (${simulation.scenarioId})`, kind: 'device' })
  }
  if (session.endedAt) {
    events.push({
      time: session.endedAt,
      label: session.status === 'CANCELLED' ? 'Monitoring session cancelled' : 'Monitoring session ended',
      kind: 'session',
    })
  }
  return {
    id: session.id,
    code: session.sessionCode,
    status: session.status,
    sourceType: session.sourceType || patient.sourceType,
    startedAt: session.startedAt,
    endedAt: session.endedAt || null,
    events,
  }
}

export function toReading(reading, sourceType) {
  const timestamp = toTime(reading.measuredAt)
  return {
    id: reading.id ?? reading.readingKey ?? String(timestamp),
    timestamp,
    spo2: reading.spo2 == null ? null : Number(reading.spo2),
    heartRate: reading.heartRate == null ? null : Number(reading.heartRate),
    signalQuality: reading.signalQuality == null ? null : Number(reading.signalQuality),
    receivedAt: toTime(reading.receivedAt),
    source: sourceType,
  }
}

export function normaliseSensorQuality(raw) {
  if (!raw || typeof raw !== 'object') return null
  const reasonCodes = Array.isArray(raw.reasonCodes)
    ? raw.reasonCodes.filter((code) => typeof code === 'string' && code.length > 0)
    : []
  return {
    qualityEngineVersion: raw.qualityEngineVersion || null,
    overallStatus: raw.overallStatus || null,
    modelEligible: raw.modelEligible == null ? null : Boolean(raw.modelEligible),
    spo2Status: raw.spo2Status || null,
    hrStatus: raw.hrStatus || null,
    reasonCodes,
    summary: raw.summary || null,
  }
}

export function toPrediction(prediction) {
  const status = prediction.predictionStatus
  const classKey = prediction.predictedClass || (status === 'ERROR' ? 'ERROR' : 'REJECTED')
  return {
    id: prediction.id,
    shortId: String(prediction.id).slice(0, 8),
    start: toTime(prediction.windowStart),
    end: toTime(prediction.windowEnd),
    classKey,
    status,
    quality: prediction.inputQualityStatus || null,
    sensorQuality: normaliseSensorQuality(prediction.sensorQuality),
    score: prediction.confidenceScore == null ? null : Number(prediction.confidenceScore),
    modelVersion: prediction.modelVersion || null,
    createdAt: toTime(prediction.processedAt),
    errorMessage: prediction.errorMessage || null,
  }
}

/** Adds new items to a list, replacing items with the same id, and keeps it sorted by time. */
export function mergeById(current, incoming, timeKey) {
  if (!incoming.length) return current
  const byId = new Map(current.map((item) => [item.id, item]))
  let changed = false
  incoming.forEach((item) => {
    const previous = byId.get(item.id)
    if (!previous || JSON.stringify(previous) !== JSON.stringify(item)) {
      byId.set(item.id, item)
      changed = true
    }
  })
  if (!changed) return current
  return [...byId.values()].sort((a, b) => a[timeKey] - b[timeKey])
}

const average = (values) => (values.length
  ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
  : null)

/**
 * Prepares readings for a chart: averages long ranges down to at most `maxPoints` points, and inserts
 * an empty point wherever no data arrived so the line shows a gap instead of joining across it.
 */
export function toChartSeries(readings, maxPoints = 600) {
  if (!readings.length) return []
  const span = readings[readings.length - 1].timestamp - readings[0].timestamp
  const bucket = readings.length > maxPoints ? Math.ceil(span / maxPoints) : 0

  let points = readings
  if (bucket) {
    const groups = new Map()
    readings.forEach((reading) => {
      const key = Math.floor(reading.timestamp / bucket)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(reading)
    })
    points = [...groups.values()].map((group) => ({
      ...group[Math.floor(group.length / 2)],
      spo2: average(group.map((item) => item.spo2).filter((value) => value != null)),
      heartRate: average(group.map((item) => item.heartRate).filter((value) => value != null)),
    }))
  }

  const gapLimit = Math.max(GAP_AFTER_MS, bucket * 2)
  const series = []
  points.forEach((point, index) => {
    const previous = points[index - 1]
    if (previous && point.timestamp - previous.timestamp > gapLimit) {
      series.push({ timestamp: previous.timestamp + 1, spo2: null, heartRate: null, source: point.source })
    }
    series.push(point)
  })
  return series
}

/** Continuous periods of available, delayed and missing data inside a time range. */
export function toAvailabilitySegments(readings, range) {
  const segments = []
  const push = (status, start, end) => {
    if (end <= start) return
    const last = segments[segments.length - 1]
    if (last?.status === status && start - last.end <= GAP_AFTER_MS) last.end = end
    else segments.push({ status, start, end })
  }

  readings.forEach((reading, index) => {
    const nextTime = readings[index + 1]?.timestamp ?? Math.min(range.end, reading.timestamp + 1_000)
    let status = 'available'
    if (reading.spo2 == null && reading.heartRate == null) status = 'missing'
    else if (reading.receivedAt != null && reading.receivedAt - reading.timestamp > DELAYED_AFTER_MS) status = 'delayed'

    if (nextTime - reading.timestamp > GAP_AFTER_MS) {
      push(status, reading.timestamp, reading.timestamp + 1_000)
      push('missing', reading.timestamp + 1_000, nextTime)
    } else {
      push(status, reading.timestamp, nextTime)
    }
  })
  return segments
}
