import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockRegisterDevice = vi.hoisted(() => vi.fn())

vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/deviceService.js', () => ({ registerDevice: mockRegisterDevice }))

import DeviceRegistrationPage from '../pages/devices/DeviceRegistrationPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/devices/new']}>
      <Routes>
        <Route path="/devices/new" element={<DeviceRegistrationPage />} />
        <Route path="/devices" element={<p>Device inventory</p>} />
        <Route path="/devices/:deviceId" element={<p>Device details</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DeviceRegistrationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates optional device codes against the backend format before submitting', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText(/Device code/), 'bad code')
    await user.click(screen.getByRole('button', { name: /Register device/ }))

    expect(await screen.findByText(/Use 3–50 letters, numbers/)).toBeInTheDocument()
    expect(mockRegisterDevice).not.toHaveBeenCalled()
  })

  it('submits the supported registration fields and displays the generated code and enrollment', async () => {
    const user = userEvent.setup()
    mockRegisterDevice.mockResolvedValueOnce({
      id: 'device-new',
      deviceCode: 'DEV-23456789',
      deviceType: 'PHYSICAL',
      modelName: 'Pulse oximeter',
      serialNumber: 'SN-42',
      enrollmentStatus: 'PENDING',
      connectivityStatus: 'UNKNOWN',
      active: true,
    })
    renderPage()

    await user.selectOptions(screen.getByLabelText(/Device type/), 'PHYSICAL')
    await user.type(screen.getByLabelText(/Model name/), 'Pulse oximeter')
    await user.type(screen.getByLabelText(/Serial number/), 'SN-42')
    await user.click(screen.getByRole('button', { name: /Register device/ }))

    await waitFor(() => {
      expect(mockRegisterDevice).toHaveBeenCalledWith({
        deviceType: 'PHYSICAL',
        deviceCode: undefined,
        modelName: 'Pulse oximeter',
        serialNumber: 'SN-42',
      })
    })
    expect(await screen.findByText('DEV-23456789')).toBeInTheDocument()
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Complete enrollment/ })).toHaveAttribute('href', '/devices/device-new')
  })

  it('maps backend validation errors to the corresponding field', async () => {
    const user = userEvent.setup()
    mockRegisterDevice.mockRejectedValueOnce(Object.assign(new Error('Device code is already registered.'), {
      status: 409,
      code: 'CONFLICT',
      fieldErrors: [{ field: 'deviceCode', message: 'already registered' }],
    }))
    renderPage()

    await user.type(screen.getByLabelText(/Device code/), 'OXI-0042')
    await user.click(screen.getByRole('button', { name: /Register device/ }))

    expect(await screen.findByText('already registered')).toBeInTheDocument()
    expect(screen.getByText('Device code is already registered.')).toBeInTheDocument()
  })
})
