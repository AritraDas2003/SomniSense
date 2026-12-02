import { afterEach, describe, expect, it } from 'vitest'
import { devices } from '../services/mocks/mockStore'
import {
  changeDeviceEnrollment,
  deactivateDevice,
  listDevices,
  reactivateDevice,
  registerDevice,
  updateDevice,
} from '../services/mocks/mockDeviceService'

const createdDeviceIds = new Set()

afterEach(() => {
  for (let index = devices.length - 1; index >= 0; index -= 1) {
    if (createdDeviceIds.has(devices[index].id)) devices.splice(index, 1)
  }
  createdDeviceIds.clear()
})

async function createDevice(payload) {
  const device = await registerDevice(payload)
  createdDeviceIds.add(device.id)
  return device
}

describe('mock device service', () => {
  it('generates codes and applies type-specific initial enrollment states', async () => {
    const physical = await createDevice({ deviceType: 'PHYSICAL', modelName: 'Oximeter' })
    const simulated = await createDevice({ deviceType: 'SIMULATED' })

    expect(physical.deviceCode).toMatch(/^DEV-[2-9A-HJ-NP-Z]{8}$/)
    expect(physical.enrollmentStatus).toBe('PENDING')
    expect(simulated.enrollmentStatus).toBe('ENROLLED')
    expect(simulated.connectivityStatus).toBe('UNKNOWN')
    expect(simulated.lastSeenAt).toBeNull()
  })

  it('filters devices and updates only editable metadata and enrollment', async () => {
    const device = await createDevice({
      deviceType: 'PHYSICAL',
      deviceCode: 'test-serial',
      modelName: 'Old model',
      serialNumber: 'SN-1',
    })

    const search = await listDevices({ q: 'SN-1', deviceType: 'PHYSICAL', sort: 'deviceCode', direction: 'asc' })
    expect(search.content.map((item) => item.id)).toContain(device.id)

    const updated = await updateDevice(device.id, { modelName: 'New model', serialNumber: '' })
    expect(updated.modelName).toBe('New model')
    expect(updated.serialNumber).toBeNull()
    expect(updated.deviceCode).toBe('TEST-SERIAL')

    const enrolled = await changeDeviceEnrollment(device.id, { enrollmentStatus: 'ENROLLED' })
    expect(enrolled.enrollmentStatus).toBe('ENROLLED')
  })

  it('rejects duplicate device codes without creating another record', async () => {
    const original = await createDevice({ deviceType: 'SIMULATED', deviceCode: 'CODE-42' })

    await expect(registerDevice({ deviceType: 'PHYSICAL', deviceCode: 'code-42' })).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
    })
    expect(devices.filter((item) => item.deviceCode === original.deviceCode)).toHaveLength(1)
  })

  it('blocks deactivation while assigned and supports unassigned lifecycle changes', async () => {
    await expect(deactivateDevice('device-001')).rejects.toMatchObject({
      status: 409,
      code: 'DEVICE_IN_USE',
    })

    const device = await createDevice({ deviceType: 'PHYSICAL' })
    const deactivated = await deactivateDevice(device.id)
    expect(deactivated.active).toBe(false)
    const reactivated = await reactivateDevice(device.id)
    expect(reactivated.active).toBe(true)
  })
})
