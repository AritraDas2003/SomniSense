import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockHttp = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}))

vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/api/httpClient.js', () => ({ default: mockHttp }))

import {
  changeDeviceEnrollment,
  deactivateDevice,
  getDevice,
  getDevices,
  reactivateDevice,
  registerDevice,
  releaseDeviceAssignment,
  updateDevice,
} from '../services/deviceService'

describe('device service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends supported inventory filters and cancellation through the shared client', async () => {
    const controller = new AbortController()
    const response = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }
    mockHttp.get.mockResolvedValueOnce(response)

    await getDevices({
      page: 0,
      size: 20,
      q: ' OXI ',
      deviceType: 'PHYSICAL',
      enrollmentStatus: 'PENDING',
      active: false,
      connectivity: 'UNKNOWN',
      sort: 'deviceCode',
      direction: 'asc',
      signal: controller.signal,
    })

    expect(mockHttp.get).toHaveBeenCalledWith('/devices', {
      params: {
        page: 0,
        size: 20,
        sort: 'deviceCode',
        direction: 'asc',
        q: 'OXI',
        deviceType: 'PHYSICAL',
        enrollmentStatus: 'PENDING',
        active: false,
        connectivity: 'UNKNOWN',
      },
      signal: controller.signal,
    })
  })

  it('routes device reads and metadata mutations to Spring Boot', async () => {
    const controller = new AbortController()
    mockHttp.get.mockResolvedValueOnce({ id: 'dev-1' })
    mockHttp.post.mockResolvedValue({ id: 'dev-1' })
    mockHttp.put.mockResolvedValue({ id: 'dev-1' })
    mockHttp.patch.mockResolvedValue({ id: 'dev-1' })

    await getDevice('dev-1', { signal: controller.signal })
    await registerDevice({ deviceType: 'PHYSICAL', modelName: 'Oximeter' })
    await updateDevice('dev-1', { modelName: 'New model', serialNumber: 'SN-1' })
    await changeDeviceEnrollment('dev-1', 'ENROLLED')
    await deactivateDevice('dev-1')
    await reactivateDevice('dev-1')
    await releaseDeviceAssignment('assignment-1')

    expect(mockHttp.get).toHaveBeenCalledWith('/devices/dev-1', { signal: controller.signal })
    expect(mockHttp.post).toHaveBeenNthCalledWith(1, '/devices', { deviceType: 'PHYSICAL', modelName: 'Oximeter' })
    expect(mockHttp.put).toHaveBeenCalledWith('/devices/dev-1', { modelName: 'New model', serialNumber: 'SN-1' })
    expect(mockHttp.patch).toHaveBeenCalledWith('/devices/dev-1/enrollment', { enrollmentStatus: 'ENROLLED' })
    expect(mockHttp.post).toHaveBeenNthCalledWith(2, '/devices/dev-1/deactivate')
    expect(mockHttp.post).toHaveBeenNthCalledWith(3, '/devices/dev-1/reactivate')
    expect(mockHttp.post).toHaveBeenNthCalledWith(4, '/device-assignments/assignment-1/release')
  })
})
