import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockServices = vi.hoisted(() => ({
  assignDevice: vi.fn(),
  getDevices: vi.fn(),
  getPatients: vi.fn(),
}))

vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/deviceService.js', () => ({
  assignDevice: mockServices.assignDevice,
  getDevices: mockServices.getDevices,
}))
vi.mock('../services/patientService.js', () => ({ getPatients: mockServices.getPatients }))

import DevicesPage from '../pages/devices/DevicesPage'

const device = {
  id: 'device-1',
  deviceCode: 'OXI-0042',
  deviceType: 'SIMULATED',
  modelName: 'Pulse oximeter',
  serialNumber: 'SN-42',
  active: true,
  enrollmentStatus: 'ENROLLED',
  connectivityStatus: 'UNKNOWN',
  lastSeenAt: null,
  currentAssignment: null,
}

const page = {
  content: [device],
  page: 0,
  size: 20,
  totalElements: 1,
  totalPages: 1,
}

function renderPage(path = '/devices') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/devices" element={<DevicesPage />} />
        <Route path="/patients/:patientId" element={<p>Patient details</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DevicesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockServices.getDevices.mockResolvedValue(page)
    mockServices.getPatients.mockResolvedValue({
      content: [{ id: 'patient-1', patientCode: 'PT-1', fullName: 'Avery Johnson', sourceType: 'SIMULATED' }],
    })
    mockServices.assignDevice.mockResolvedValue({
      deviceCode: 'OXI-0042',
      patientCode: 'PT-1',
      patientId: 'patient-1',
    })
  })

  it('passes inventory filters to the device service and offers registration', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('OXI-0042')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Register device/ })).toHaveAttribute('href', '/devices/new')

    await user.selectOptions(screen.getByLabelText('Type'), 'PHYSICAL')
    await waitFor(() => {
      expect(mockServices.getDevices).toHaveBeenCalledWith(expect.objectContaining({
        deviceType: 'PHYSICAL',
        page: 0,
        size: 20,
      }))
    })
  })

  it('preselects a newly registered eligible device from the success route', async () => {
    renderPage('/devices?deviceId=device-1')

    await screen.findByText('OXI-0042')
    await waitFor(() => {
      expect(screen.getByLabelText(/Enrolled device/)).toHaveValue('device-1')
    })
  })

  it('preselects the requested patient after eligible patient options load', async () => {
    renderPage('/devices?patientId=patient-1')

    await screen.findByText('OXI-0042')
    await waitFor(() => {
      expect(screen.getByLabelText(/Patient/)).toHaveValue('patient-1')
    })
  })

  it('filters assignment choices to the selected patient source type', async () => {
    const user = userEvent.setup()
    const physicalDevice = {
      ...device,
      id: 'device-physical',
      deviceCode: 'PHY-0042',
      deviceType: 'PHYSICAL',
    }
    mockServices.getDevices.mockImplementation(async (options) => (
      options.enrollmentStatus === 'ENROLLED'
        ? { ...page, content: [device, physicalDevice] }
        : page
    ))
    renderPage()

    await screen.findByText('OXI-0042')
    await user.selectOptions(screen.getByLabelText(/Patient/), 'patient-1')

    const deviceSelect = screen.getByLabelText(/Enrolled device/)
    expect(within(deviceSelect).getByRole('option', { name: /OXI-0042/ })).toBeInTheDocument()
    expect(within(deviceSelect).queryByRole('option', { name: /PHY-0042/ })).not.toBeInTheDocument()
  })

  it('preserves the existing assignment workflow and confirms success', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('OXI-0042')
    await user.selectOptions(screen.getByLabelText(/Patient/), 'patient-1')
    await user.selectOptions(screen.getByLabelText(/Enrolled device/), 'device-1')
    await user.click(screen.getByRole('button', { name: /Assign device/ }))

    await waitFor(() => {
      expect(mockServices.assignDevice).toHaveBeenCalledWith({
        deviceId: 'device-1',
        patientId: 'patient-1',
        replaceExisting: false,
      })
    })
    expect(await screen.findByText('OXI-0042 assigned to PT-1')).toBeInTheDocument()
  })
})
