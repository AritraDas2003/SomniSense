import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  user: { id: 'mock-admin-001', username: 'admin', role: 'ADMIN' },
  changeUserRole: vi.fn(),
  createUser: vi.fn(),
  deactivateUser: vi.fn(),
  getUsers: vi.fn(),
  reactivateUser: vi.fn(),
  resetUserPassword: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('../services/api/apiConfig', () => ({ useMockApi: false }))
vi.mock('../services/userService', () => ({
  changeUserRole: mocks.changeUserRole,
  createUser: mocks.createUser,
  deactivateUser: mocks.deactivateUser,
  getUsers: mocks.getUsers,
  reactivateUser: mocks.reactivateUser,
  resetUserPassword: mocks.resetUserPassword,
}))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess } }))

import StaffManagementPage from '../pages/staff/StaffManagementPage'

const admin = {
  id: 'mock-admin-001',
  username: 'admin',
  email: 'admin@somnisense.local',
  role: 'ADMIN',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  lastLoginAt: null,
}

const operator = {
  id: 'mock-operator-001',
  username: 'operator.one',
  email: 'operator.one@somnisense.local',
  role: 'OPERATOR',
  active: true,
  createdAt: '2026-01-02T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  lastLoginAt: null,
}

function userPage(content) {
  return {
    content,
    page: 0,
    size: 10,
    totalElements: content.length,
    totalPages: content.length ? 1 : 0,
  }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/staff']}>
      <Routes>
        <Route path="/staff" element={<StaffManagementPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('StaffManagementPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user = { id: admin.id, username: admin.username, role: admin.role }
    mocks.getUsers.mockResolvedValue(userPage([admin, operator]))
    mocks.createUser.mockResolvedValue({
      user: { ...operator, username: 'new.operator', email: 'new.operator@somnisense.local' },
      temporaryPassword: 'MockTemporary1234',
    })
    mocks.changeUserRole.mockResolvedValue({ ...operator, role: 'ADMIN' })
    mocks.deactivateUser.mockResolvedValue({ ...operator, active: false })
    mocks.reactivateUser.mockResolvedValue({ ...operator, active: true })
    mocks.resetUserPassword.mockResolvedValue({ temporaryPassword: 'ResetTemporary1234' })
    sessionStorage.clear()
  })

  it('lists staff while keeping actions hidden for the current administrator', async () => {
    renderPage()

    expect(await screen.findByText('operator.one@somnisense.local')).toBeInTheDocument()
    const selfRow = screen.getByRole('row', { name: /admin.*you/i })
    expect(within(selfRow).getByText('Current account')).toBeInTheDocument()
    expect(within(selfRow).queryByRole('button')).not.toBeInTheDocument()
  })

  it('validates and creates an account without asking for a password, then dismisses the one-time value', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('operator.one@somnisense.local')
    await user.type(screen.getByLabelText('Username'), 'new.operator')
    await user.type(screen.getByLabelText('Work email'), 'new.operator@somnisense.local')
    await user.click(screen.getByRole('button', { name: 'Create staff account' }))

    expect(await screen.findByText('MockTemporary1234')).toBeInTheDocument()
    expect(mocks.createUser).toHaveBeenCalledWith({
      username: 'new.operator',
      email: 'new.operator@somnisense.local',
      role: 'OPERATOR',
    })
    expect(mocks.createUser.mock.calls[0][0]).not.toHaveProperty('password')
    expect(sessionStorage.getItem('temporaryPassword')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Dismiss password' }))
    expect(screen.queryByText('MockTemporary1234')).not.toBeInTheDocument()
  })

  it('requires confirmation before changing a role', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('operator.one@somnisense.local')
    await user.click(screen.getByRole('button', { name: 'Change role for operator.one' }))
    const dialog = screen.getByRole('alertdialog')
    expect(mocks.changeUserRole).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Change role' }))

    await waitFor(() => {
      expect(mocks.changeUserRole).toHaveBeenCalledWith(operator.id, 'ADMIN')
      expect(mocks.getUsers).toHaveBeenCalledTimes(2)
    })
  })

  it('confirms password reset and shows the returned password only until dismissed', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('operator.one@somnisense.local')
    const operatorRow = screen.getByRole('row', { name: /operator\.one/ })
    await user.click(within(operatorRow).getByRole('button', { name: 'Reset password' }))
    const dialog = screen.getByRole('alertdialog')
    expect(mocks.resetUserPassword).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }))

    expect(await screen.findByText('ResetTemporary1234')).toBeInTheDocument()
    expect(mocks.resetUserPassword).toHaveBeenCalledWith(operator.id)
    await user.click(screen.getByRole('button', { name: 'Dismiss password' }))
    expect(screen.queryByText('ResetTemporary1234')).not.toBeInTheDocument()
  })
})
