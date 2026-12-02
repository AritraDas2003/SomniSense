import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
}))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    signIn: mocks.signIn,
    sessionExpired: false,
    sessionInvalidReason: null,
    error: null,
  }),
}))

vi.mock('../services/api/apiConfig', () => ({
  useMockApi: false,
}))

import LoginPage from '../pages/auth/LoginPage'

function Destination() {
  const location = useLocation()
  return <div>Destination: {location.pathname}</div>
}

function renderLogin(initialEntry = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    mocks.signIn.mockReset()
  })

  it('submits username or email and returns to the requested page', async () => {
    const user = userEvent.setup()
    mocks.signIn.mockResolvedValue({ role: 'OPERATOR' })
    renderLogin({
      pathname: '/login',
      state: { from: { pathname: '/patients/new' } },
    })

    await user.type(screen.getByRole('textbox', { name: 'Username or work email' }), 'staff@example.local')
    await user.type(screen.getByLabelText('Password'), 'correct-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => {
      expect(mocks.signIn).toHaveBeenCalledWith({
        login: 'staff@example.local',
        password: 'correct-password',
      })
    })
    expect(await screen.findByText('Destination: /patients/new')).toBeInTheDocument()
  })

  it('shows a safe inline error when credentials are rejected', async () => {
    const user = userEvent.setup()
    mocks.signIn.mockRejectedValue(new Error('Invalid username/email or password'))
    renderLogin()

    await user.type(screen.getByRole('textbox', { name: 'Username or work email' }), 'unknown')
    await user.type(screen.getByLabelText('Password'), 'incorrect-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username/email or password')
  })

  it('supports revealing and hiding the password', () => {
    renderLogin()

    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')
  })
})
