import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'
import * as mockUserService from './mocks/mockUserService.js'

function buildQueryParams(options = {}) {
  const params = {}
  if (options.page !== undefined) params.page = options.page
  if (options.size !== undefined) params.size = options.size
  if (options.role && options.role !== 'ALL') params.role = options.role
  if (options.active !== undefined) params.active = options.active
  if (options.q?.trim()) params.q = options.q.trim()
  if (options.sort) params.sort = options.sort
  if (options.direction) params.direction = options.direction
  return params
}

export async function getUsers(options = {}) {
  const { signal, ...filters } = options
  if (useMockApi) return mockUserService.listUsers({ ...filters, signal })
  return httpClient.get('/users', {
    params: buildQueryParams(filters),
    ...(signal ? { signal } : {}),
  })
}

export async function createUser(input) {
  const payload = {
    username: input.username.trim(),
    email: input.email.trim(),
    role: input.role,
  }
  if (useMockApi) return mockUserService.createUser(payload)
  return httpClient.post('/users', payload)
}

export async function changeUserRole(userId, role) {
  const encodedId = encodeURIComponent(userId)
  const payload = { role }
  if (useMockApi) return mockUserService.changeUserRole(encodedId, payload)
  return httpClient.patch(`/users/${encodedId}/role`, payload)
}

export async function deactivateUser(userId) {
  const encodedId = encodeURIComponent(userId)
  if (useMockApi) return mockUserService.deactivateUser(encodedId)
  return httpClient.post(`/users/${encodedId}/deactivate`)
}

export async function reactivateUser(userId) {
  const encodedId = encodeURIComponent(userId)
  if (useMockApi) return mockUserService.reactivateUser(encodedId)
  return httpClient.post(`/users/${encodedId}/reactivate`)
}

export async function resetUserPassword(userId) {
  const encodedId = encodeURIComponent(userId)
  if (useMockApi) return mockUserService.resetUserPassword(encodedId)
  return httpClient.post(`/users/${encodedId}/reset-password`)
}
