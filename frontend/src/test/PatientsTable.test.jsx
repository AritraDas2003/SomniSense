import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import PatientsTable from '../components/common/PatientsTable'

const emptyPage = {
  content: [],
  page: 0,
  size: 10,
  totalElements: 0,
  totalPages: 0,
}

function renderTable(props) {
  return render(
    <MemoryRouter>
      <PatientsTable {...props} />
    </MemoryRouter>,
  )
}

describe('PatientsTable', () => {
  it('offers useful actions when the patient database is empty', () => {
    renderTable({
      patients: [],
      pageInfo: emptyPage,
      filters: { q: '', sourceType: 'ALL', status: 'ALL' },
      onFiltersChange: vi.fn(),
    })

    expect(screen.getByRole('heading', { name: 'No patients yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add patient' })).toHaveAttribute('href', '/patients/new')
    expect(screen.getByRole('link', { name: 'View devices' })).toHaveAttribute('href', '/devices')
  })

  it('clears server-driven filters when there are no matches', () => {
    const onFiltersChange = vi.fn()
    renderTable({
      patients: [],
      pageInfo: emptyPage,
      filters: { q: 'unknown patient', sourceType: 'SIMULATED', status: 'ALL' },
      onFiltersChange,
    })

    expect(screen.getByRole('heading', { name: 'No patients match these filters' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(onFiltersChange).toHaveBeenCalledWith({ q: '', sourceType: 'ALL', status: 'ALL' })
  })

  it('exposes only backend-supported patient sorting options', () => {
    const onSortChange = vi.fn()
    renderTable({
      patients: [{
        id: 'patient-1',
        patientCode: 'SS-1001',
        fullName: 'Alex Example',
        sourceType: 'PHYSICAL',
        status: 'ACTIVE',
      }],
      pageInfo: { ...emptyPage, content: [], totalElements: 1, totalPages: 1 },
      filters: { q: '', sourceType: 'ALL', status: 'ALL' },
      onFiltersChange: vi.fn(),
      onSortChange,
    })

    fireEvent.change(screen.getByRole('combobox', { name: 'Sort patients' }), {
      target: { value: 'patientCode:asc' },
    })

    expect(onSortChange).toHaveBeenCalledWith('patientCode', 'asc')
  })

  it('identifies latest prediction state as model status, not human review', () => {
    renderTable({
      patients: [{
        id: 'patient-1',
        patientCode: 'SS-1001',
        fullName: 'Alex Example',
        sourceType: 'SIMULATED',
        status: 'ACTIVE',
        reviewStatus: 'NONE',
      }],
    })

    expect(screen.getByRole('columnheader', { name: 'Model status' })).toBeInTheDocument()
    expect(screen.getByText('No prediction yet')).toBeInTheDocument()
  })
})
