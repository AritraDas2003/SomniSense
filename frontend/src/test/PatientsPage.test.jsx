import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  getPatients: vi.fn(),
}))

vi.mock('../services/patientService', () => ({
  getPatients: mocks.getPatients,
}))

vi.mock('../services/api/apiConfig', () => ({
  useMockApi: false,
}))

import PatientsPage from '../pages/patients/PatientsPage'

const emptyPage = {
  content: [],
  page: 0,
  size: 10,
  totalElements: 0,
  totalPages: 0,
}

function renderPatientsPage() {
  return render(
    <MemoryRouter>
      <PatientsPage />
    </MemoryRouter>,
  )
}

describe('PatientsPage', () => {
  beforeEach(() => {
    mocks.getPatients.mockReset()
  })

  it('loads the initial page using supported backend sorting and shows the true empty state', async () => {
    mocks.getPatients.mockResolvedValue(emptyPage)
    renderPatientsPage()

    expect(await screen.findByRole('heading', { name: 'No patients yet' })).toBeInTheDocument()
    const request = mocks.getPatients.mock.calls[0][0]
    expect(request).toMatchObject({
      page: 0,
      size: 10,
      q: '',
      sourceType: 'ALL',
      status: 'ALL',
      sort: 'createdAt',
      direction: 'desc',
    })
    expect(request.signal).toBeInstanceOf(AbortSignal)
  })

  it('uses the server retry state instead of presenting a failed request as an empty database', async () => {
    mocks.getPatients
      .mockRejectedValueOnce(new Error('Temporary service issue'))
      .mockResolvedValueOnce(emptyPage)
    renderPatientsPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary service issue')
    expect(screen.queryByRole('heading', { name: 'No patients yet' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(mocks.getPatients).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('heading', { name: 'No patients yet' })).toBeInTheDocument()
  })
})
