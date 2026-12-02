import { createPatientRecord, devices, patients, updatePatientRecord } from './mockStore.js'
import { getPatientRow, getPatients } from './mockMonitoringService.js'

const wait = (milliseconds = 320) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))

export async function listPatients(options) {
  return getPatients(options)
}

export async function createPatient(input) {
  await wait(450)
  return buildPatientDetail(createPatientRecord(input))
}

export async function getPatient(patientId, options = {}) {
  await wait(220)
  if (options.signal?.aborted) {
    const error = new Error('The patient request was cancelled.')
    error.name = 'AbortError'
    throw error
  }
  const patient = patients.find((candidate) => candidate.id === patientId)
  if (!patient) {
    const error = new Error('Patient could not be found.')
    error.status = 404
    error.code = 'RESOURCE_NOT_FOUND'
    throw error
  }
  return buildPatientDetail(patient)
}

export async function updatePatientProfile(patientId, profile) {
  await wait()
  const patient = updatePatientRecord(patientId, {
    fullName: profile.fullName.trim(),
    alias: profile.alias?.trim() || null,
    dateOfBirth: profile.dateOfBirth || null,
    gender: profile.gender || null,
  })
  if (!patient) return patientNotFound()
  return buildPatientDetail(patient)
}

export async function updatePatientContact(patientId, contact) {
  await wait()
  const patient = updatePatientRecord(patientId, { contact: { ...contact } })
  if (!patient) return patientNotFound()
  return buildPatientDetail(patient)
}

export async function updatePatientMedicalDetails(patientId, medicalDetails) {
  await wait()
  const updatedAt = new Date().toISOString()
  const patient = updatePatientRecord(patientId, {
    medicalDetails: {
      ...medicalDetails,
      updatedBy: 'mock-staff',
      updatedAt,
    },
  })
  if (!patient) return patientNotFound()
  return buildPatientDetail(patient)
}

export async function changePatientStatus(patientId, status) {
  await wait()
  if (status === 'INACTIVE' && devices.some((device) => device.assignedPatientId === patientId)) {
    const error = new Error('Release the assigned device before setting this patient inactive.')
    error.status = 409
    error.code = 'PATIENT_HAS_ACTIVE_DEVICE'
    throw error
  }
  const patient = updatePatientRecord(patientId, { status })
  if (!patient) return patientNotFound()
  return buildPatientDetail(patient)
}

function buildPatientDetail(patient) {
  return {
    ...getPatientRow(patient),
    dateOfBirth: patient.dateOfBirth || null,
    gender: patient.gender || null,
    createdBy: patient.createdBy || 'mock-staff',
    updatedAt: patient.updatedAt || patient.createdAt,
    contact: patient.contact || null,
    medicalDetails: patient.medicalDetails || null,
  }
}

function patientNotFound() {
  const error = new Error('Patient could not be found.')
  error.status = 404
  error.code = 'RESOURCE_NOT_FOUND'
  throw error
}
