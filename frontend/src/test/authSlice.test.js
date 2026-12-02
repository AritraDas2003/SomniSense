import { configureStore } from '@reduxjs/toolkit'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  logout: vi.fn(),
}))

vi.mock('../services/authService', () => ({
  getCurrentUser: vi.fn(),
  login: vi.fn(),
  logout: mocks.logout,
  MOCK_SESSION_STORAGE_KEY: 'somnisense.mock-user',
}))

vi.mock('../services/api/apiConfig', () => ({
  useMockApi: false,
}))

import authReducer, { signOutUser } from '../features/auth/authSlice'

const existingUser = {
  id: 'staff-1',
  username: 'somni.staff',
  role: 'ADMIN',
}

function createStore() {
  return configureStore({
    reducer: { auth: authReducer },
    preloadedState: {
      auth: {
        user: existingUser,
        status: 'authenticated',
        initialized: true,
        error: null,
        sessionExpired: false,
        sessionInvalidReason: null,
      },
    },
  })
}

describe('signOutUser', () => {
  beforeEach(() => {
    mocks.logout.mockReset()
  })

  it('clears auth state after the server confirms logout', async () => {
    mocks.logout.mockResolvedValue(undefined)
    const store = createStore()

    await store.dispatch(signOutUser()).unwrap()

    expect(store.getState().auth.user).toBeNull()
    expect(store.getState().auth.initialized).toBe(true)
  })

  it('propagates logout failures without claiming the session ended', async () => {
    mocks.logout.mockRejectedValue(new Error('Network unavailable'))
    const store = createStore()

    await expect(store.dispatch(signOutUser()).unwrap()).rejects.toThrow('Network unavailable')
    expect(store.getState().auth.user).toEqual(existingUser)
    expect(store.getState().auth.status).toBe('authenticated')
  })
})
