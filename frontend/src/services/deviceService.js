import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'
import * as mockDeviceService from './mocks/mockDeviceService.js'

function buildQueryParams(options = {}) {
  const params = {}
  if (options.page !== undefined) params.page = options.page
  if (options.size !== undefined) params.size = options.size
  if (options.sort) params.sort = options.sort
  if (options.direction) params.direction = options.direction
  if (options.q && options.q.trim()) params.q = options.q.trim()
  if (options.deviceType && options.deviceType !== 'ALL') params.deviceType = options.deviceType
  if (options.enrollmentStatus && options.enrollmentStatus !== 'ALL') {
    params.enrollmentStatus = options.enrollmentStatus
  }
  if (options.active !== undefined) params.active = options.active
  if (options.connectivity && options.connectivity !== 'ALL') {
    params.connectivity = options.connectivity
  }
  return params
}

export async function getDevices(options = {}) {
  if (useMockApi) return mockDeviceService.listDevices(options)
  const { signal, ...filters } = options
  return httpClient.get('/devices', {
    params: buildQueryParams(filters),
    ...(signal ? { signal } : {}),
  })
}

export async function getDevice(deviceId, { signal } = {}) {
  if (useMockApi) return mockDeviceService.getDevice(deviceId, { signal })
  return httpClient.get(`/devices/${encodeURIComponent(deviceId)}`, signal ? { signal } : undefined)
}

export async function registerDevice(payload) {
  if (useMockApi) return mockDeviceService.registerDevice(payload)
  return httpClient.post('/devices', payload)
}

export async function updateDevice(deviceId, payload) {
  if (useMockApi) return mockDeviceService.updateDevice(deviceId, payload)
  return httpClient.put(`/devices/${encodeURIComponent(deviceId)}`, payload)
}

export async function changeDeviceEnrollment(deviceId, enrollmentStatus) {
  const payload = { enrollmentStatus }
  if (useMockApi) return mockDeviceService.changeDeviceEnrollment(deviceId, payload)
  return httpClient.patch(`/devices/${encodeURIComponent(deviceId)}/enrollment`, payload)
}

export async function deactivateDevice(deviceId) {
  if (useMockApi) return mockDeviceService.deactivateDevice(deviceId)
  return httpClient.post(`/devices/${encodeURIComponent(deviceId)}/deactivate`)
}

export async function reactivateDevice(deviceId) {
  if (useMockApi) return mockDeviceService.reactivateDevice(deviceId)
  return httpClient.post(`/devices/${encodeURIComponent(deviceId)}/reactivate`)
}

export async function assignDevice({ deviceId, patientId, replaceExisting = false }) {
  const payload = {
    deviceId,
    patientId,
    replaceExisting: Boolean(replaceExisting),
  }
  if (useMockApi) return mockDeviceService.assignDevice(payload)
  return httpClient.post('/device-assignments', payload)
}

export async function releaseDeviceAssignment(assignmentId) {
  const encodedId = encodeURIComponent(assignmentId)
  if (useMockApi) return mockDeviceService.releaseAssignment(encodedId)
  return httpClient.post(`/device-assignments/${encodedId}/release`)
}
