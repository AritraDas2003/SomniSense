import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockServices = vi.hoisted(() => ({
  changeDeviceEnrollment: vi.fn(),
  deactivateDevice: vi.fn(),
  getDevice: vi.fn(),
  releaseDeviceAssignment: vi.fn(),
  reactivateDevice: vi.fn(),
  updateDevice: vi.fn(),
  user: { role: 'ADMIN' },
}))

vi.mock('../hooks/useAuth.js', () => ({ useAuth: () => ({ user: mockServices.user }) }))
vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/deviceService.js', () => ({
  changeDeviceEnrollment: mockServices.changeDeviceEnrollment,
  deactivateDevice: mockServices.deactivateDevice,
  getDevice: mockServices.getDevice,
  releaseDeviceAssignment: mockServices.releaseDeviceAssignment,
  reactivateDevice: mockServices.reactivateDevice,
  updateDevice: mockServices.updateDevice,
}))

import DeviceDetailsPage from '../pages/devices/DeviceDetailsPage'

const device = {
  id: 'device-1',
  deviceCode: 'OXI-0042',
  deviceType: 'PHYSICAL',
  modelName: 'Pulse oximeter',
  serialNumber: 'SN-42',
  active: true,
  enrollmentStatus: 'PENDING',
  connectivityStatus: 'UNKNOWN',
  lastSeenAt: null,
  createdAt: '2026-11-30T12:00:00Z',
  currentAssignment: null,
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/devices/device-1']}>
      <Routes>
        <Route path="/devices/:deviceId" element={<DeviceDetailsPage />} />
        <Route path="/devices" element={<p>Device inventory</p>} />
        <Route path="/patients/:patientId" element={<p>Patient details</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DeviceDetailsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockServices.user = { role: 'ADMIN' }
    mockServices.getDevice.mockResolvedValue(device)
    mockServices.releaseDeviceAssignment.mockResolvedValue({ active: false })
    mockServices.updateDevice.mockImplementation(async (_id, payload) => ({ ...device, ...payload }))
    mockServices.changeDeviceEnrollment.mockImplementation(async (_id, enrollmentStatus) => ({ ...device, enrollmentStatus }))
  })

  it('updates only the editable model and serial metadata fields', async () => {
    const user = userEvent.setup()
    renderPage()

    const modelName = await screen.findByLabelText(/Model name/)
    await waitFor(() => expect(modelName).toHaveValue('Pulse oximeter'))
    await user.clear(modelName)
    await user.type(modelName, 'Updated oximeter')
    await user.click(screen.getByRole('button', { name: /Save metadata/ }))

    await waitFor(() => {
      expect(mockServices.updateDevice).toHaveBeenCalledWith('device-1', {
        modelName: 'Updated oximeter',
        serialNumber: 'SN-42',
      })
    })
    expect(await screen.findByText('Device details saved')).toBeInTheDocument()
  })

  it('allows ADMIN enrollment changes but hides lifecycle controls from OPERATOR', async () => {
    const user = userEvent.setup()
    const adminView = renderPage()

    await screen.findByText('OXI-0042')
    await user.selectOptions(screen.getByLabelText(/Enrollment status/), 'ENROLLED')
    await user.click(screen.getByRole('button', { name: /Update enrollment/ }))
    await waitFor(() => expect(mockServices.changeDeviceEnrollment).toHaveBeenCalledWith('device-1', 'ENROLLED'))
    expect(screen.getByRole('button', { name: /Deactivate device/ })).toBeInTheDocument()

    adminView.unmount()
    mockServices.user = { role: 'OPERATOR' }
    const operatorView = renderPage()
    await screen.findByText('OXI-0042')
    expect(screen.queryByRole('button', { name: /Deactivate device/ })).not.toBeInTheDocument()
    operatorView.unmount()
  })

  it('confirms assignment release and reloads the device mapping', async () => {
    const assignedDevice = {
      ...device,
      enrollmentStatus: 'ENROLLED',
      currentAssignment: {
        assignmentId: 'assignment-1',
        patientId: 'patient-1',
        patientCode: 'PT-1',
      },
    }
    mockServices.getDevice.mockResolvedValueOnce(assignedDevice).mockResolvedValueOnce(device)
    const user = userEvent.setup()
    renderPage()

    await screen.findByRole('link', { name: /PT-1/ })
    await user.click(screen.getByRole('button', { name: 'Release assignment' }))
    const dialog = screen.getByRole('alertdialog')
    expect(mockServices.releaseDeviceAssignment).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Release assignment' }))

    await waitFor(() => {
      expect(mockServices.releaseDeviceAssignment).toHaveBeenCalledWith('assignment-1')
      expect(mockServices.getDevice).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Unassigned')).toBeInTheDocument()
  })
})
