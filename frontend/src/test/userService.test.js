import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpClient = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}))

vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/api/httpClient.js', () => ({ default: httpClient }))
vi.mock('../services/mocks/mockUserService.js', () => ({}))

import {
  changeUserRole,
  createUser,
  deactivateUser,
  getUsers,
  reactivateUser,
  resetUserPassword,
} from '../services/userService'

describe('userService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the server-paginated staff filters and cancellation signal', async () => {
    const controller = new AbortController()
    await getUsers({
      page: 1,
      size: 10,
      q: ' operator ',
      role: 'OPERATOR',
      active: false,
      signal: controller.signal,
    })

    expect(httpClient.get).toHaveBeenCalledWith('/users', {
      params: { page: 1, size: 10, role: 'OPERATOR', active: false, q: 'operator' },
      signal: controller.signal,
    })
  })

  it('sends only the exact account fields and never a client-supplied password', async () => {
    await createUser({
      username: ' Nurse.Kim ',
      email: ' Kim@Clinic.Local ',
      role: 'OPERATOR',
      password: 'must-not-be-sent',
    })

    expect(httpClient.post).toHaveBeenCalledWith('/users', {
      username: 'Nurse.Kim',
      email: 'Kim@Clinic.Local',
      role: 'OPERATOR',
    })
  })

  it('uses the supported role, deactivate, reactivate, and reset routes', async () => {
    await changeUserRole('user/one', 'ADMIN')
    await deactivateUser('user/one')
    await reactivateUser('user/one')
    await resetUserPassword('user/one')

    expect(httpClient.patch).toHaveBeenCalledWith('/users/user%2Fone/role', { role: 'ADMIN' })
    expect(httpClient.post).toHaveBeenNthCalledWith(1, '/users/user%2Fone/deactivate')
    expect(httpClient.post).toHaveBeenNthCalledWith(2, '/users/user%2Fone/reactivate')
    expect(httpClient.post).toHaveBeenNthCalledWith(3, '/users/user%2Fone/reset-password')
  })
})
