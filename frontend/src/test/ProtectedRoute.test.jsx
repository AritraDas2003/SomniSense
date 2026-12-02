import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  auth: null,
}))

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => mocks.auth,
}))

import { ProtectedRoute } from '../app/router'

describe('ProtectedRoute', () => {
  beforeEach(() => {
    mocks.auth = {
      user: { username: 'operator', role: 'OPERATOR' },
      isAuthenticated: true,
      initialized: true,
    }
  })

  it('renders access denied when the signed-in user lacks an allowed role', () => {
    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route path="/staff" element={<p>Staff management</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to view this page.')
    expect(screen.queryByText('Staff management')).not.toBeInTheDocument()
  })

  it('renders the protected content for an allowed role', () => {
    mocks.auth.user.role = 'ADMIN'

    render(
      <MemoryRouter initialEntries={['/staff']}>
        <Routes>
          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route path="/staff" element={<p>Staff management</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Staff management')).toBeInTheDocument()
  })
})
