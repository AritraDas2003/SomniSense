import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  changePassword: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { username: 'nurse.demo', email: 'nurse@example.local', role: 'OPERATOR', lastLoginAt: '2026-12-01T10:00:00Z' },
  }),
}))
vi.mock('../services/api/apiConfig', () => ({ useMockApi: false }))
vi.mock('../services/authService', () => ({ changePassword: mocks.changePassword }))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess } }))

import AccountPage from '../pages/account/AccountPage'

function renderPage() {
  return render(<MemoryRouter><AccountPage /></MemoryRouter>)
}

async function fill(user, current, next, confirm) {
  await user.type(screen.getByLabelText(/^Current password/), current)
  await user.type(screen.getByLabelText(/^New password/), next)
  await user.type(screen.getByLabelText(/^Repeat new password/), confirm)
  await user.click(screen.getByRole('button', { name: 'Change password' }))
}

describe('AccountPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the signed-in account without any password value', () => {
    renderPage()
    expect(screen.getByText('nurse.demo')).toBeInTheDocument()
    expect(screen.getByText('nurse@example.local')).toBeInTheDocument()
    expect(screen.getByText('OPERATOR')).toBeInTheDocument()
  })

  it('validates length, matching and difference before calling the server', async () => {
    const user = userEvent.setup()
    renderPage()

    await fill(user, 'old-password-123', 'short', 'short')
    expect(await screen.findByText('The new password must be at least 12 characters.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^New password/))
    await user.clear(screen.getByLabelText(/^Repeat new password/))
    await user.type(screen.getByLabelText(/^New password/), 'a-long-new-password')
    await user.type(screen.getByLabelText(/^Repeat new password/), 'a-different-one-1')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('The two new passwords do not match.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^New password/))
    await user.clear(screen.getByLabelText(/^Repeat new password/))
    await user.type(screen.getByLabelText(/^New password/), 'old-password-123')
    await user.type(screen.getByLabelText(/^Repeat new password/), 'old-password-123')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Choose a password different from the current one.')).toBeInTheDocument()

    expect(mocks.changePassword).not.toHaveBeenCalled()
  })

  it('sends only the current and new password, then clears the form', async () => {
    mocks.changePassword.mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPage()

    await fill(user, 'old-password-123', 'a-brand-new-password', 'a-brand-new-password')

    await waitFor(() => expect(mocks.changePassword).toHaveBeenCalledWith({
      currentPassword: 'old-password-123',
      newPassword: 'a-brand-new-password',
    }))
    expect(await screen.findByText('Your password was changed.')).toBeInTheDocument()
    expect(mocks.toastSuccess).toHaveBeenCalled()
    expect(screen.getByLabelText(/^Current password/)).toHaveValue('')
    expect(screen.getByLabelText(/^New password/)).toHaveValue('')
  })

  it('shows a wrong current password on that field', async () => {
    mocks.changePassword.mockRejectedValue(Object.assign(new Error('Current password is incorrect'), { code: 'CURRENT_PASSWORD_INCORRECT' }))
    const user = userEvent.setup()
    renderPage()

    await fill(user, 'not-the-password', 'a-brand-new-password', 'a-brand-new-password')

    expect(await screen.findByText('The current password is incorrect.')).toBeInTheDocument()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
  })

  it('shows any other server error without leaking details', async () => {
    mocks.changePassword.mockRejectedValue(new Error('The service is unavailable.'))
    const user = userEvent.setup()
    renderPage()

    await fill(user, 'old-password-123', 'a-brand-new-password', 'a-brand-new-password')

    expect(await screen.findByText('The service is unavailable.')).toBeInTheDocument()
  })
})
