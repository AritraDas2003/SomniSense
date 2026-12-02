import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  auth: null,
  toastError: vi.fn(),
}))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => mocks.auth,
}))

vi.mock('sonner', () => ({
  toast: { error: mocks.toastError },
}))

import AppLayout from '../components/layout/AppLayout'

function renderLayout(role, signOut = vi.fn()) {
  mocks.auth = {
    user: { username: 'somni.staff', email: 'staff@example.local', role },
    signOut,
  }

  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="*" element={<AppLayout />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AppLayout', () => {
  beforeEach(() => {
    mocks.toastError.mockReset()
    localStorage.clear()
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockImplementation((media) => ({
        matches: false,
        media,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    })
  })

  it('shows the staff management link only to admins', () => {
    const { unmount } = renderLayout('ADMIN')
    expect(screen.getByRole('link', { name: 'Manage Staff' })).toHaveAttribute('href', '/staff')

    unmount()
    renderLayout('OPERATOR')
    expect(screen.queryByText('Manage Staff')).not.toBeInTheDocument()
  })

  it('provides a direct Add Patient link and closes mobile navigation with Escape', () => {
    renderLayout('OPERATOR')

    expect(screen.getByRole('link', { name: 'Add Patient' })).toHaveAttribute('href', '/patients/new')
    expect(screen.getByRole('link', { name: 'Monitoring Sessions' })).toHaveAttribute('href', '/sessions')

    const openNavigation = screen.getByRole('button', { name: 'Open navigation' })
    fireEvent.click(openNavigation)
    expect(openNavigation).toHaveAttribute('aria-expanded', 'true')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(openNavigation).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps the session active and reports an unconfirmed server logout', async () => {
    const signOut = vi.fn().mockRejectedValue(new Error('Network unavailable'))
    renderLayout('ADMIN', signOut)

    fireEvent.click(screen.getByRole('button', { name: /somni\.staff/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Could not confirm sign out with the server. Please try again.',
      )
    })
    expect(signOut).toHaveBeenCalledOnce()
    expect(screen.getByRole('banner')).toHaveTextContent('Overview')
  })

  it('navigates to login after the server confirms logout', async () => {
    renderLayout('ADMIN', vi.fn().mockResolvedValue(undefined))

    fireEvent.click(screen.getByRole('button', { name: /somni\.staff/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    await waitFor(() => expect(screen.getByText('SomniSense')).toBeInTheDocument())
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})
