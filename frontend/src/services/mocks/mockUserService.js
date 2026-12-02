const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const users = [
  {
    id: 'mock-admin-001',
    username: 'admin',
    email: 'admin@somnisense.local',
    role: 'ADMIN',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastLoginAt: null,
  },
  {
    id: 'mock-operator-001',
    username: 'operator',
    email: 'operator@somnisense.local',
    role: 'OPERATOR',
    active: true,
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    lastLoginAt: null,
  },
]
let nextUserId = 1

function wait(milliseconds = 240, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The request was cancelled.', 'AbortError'))
      return
    }

    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort)
      resolve()
    }, milliseconds)

    function handleAbort() {
      window.clearTimeout(timer)
      reject(new DOMException('The request was cancelled.', 'AbortError'))
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
  })
}

function createMockError(message, status, code, fieldErrors = []) {
  return Object.assign(new Error(message), { status, code, fieldErrors })
}

function generateTemporaryPassword() {
  const values = new Uint32Array(16)
  globalThis.crypto.getRandomValues(values)
  return Array.from(values, (value) => TEMP_PASSWORD_ALPHABET[value % TEMP_PASSWORD_ALPHABET.length]).join('')
}

function findUserOrThrow(userId) {
  const user = users.find((candidate) => candidate.id === userId)
  if (!user) throw createMockError('The requested staff account could not be found.', 404, 'RESOURCE_NOT_FOUND')
  return user
}

function ensureAnotherActiveAdminRemains(leavingUser) {
  const hasAnotherAdmin = users.some((user) =>
    user.id !== leavingUser.id && user.active && user.role === 'ADMIN')
  if (!hasAnotherAdmin) {
    throw createMockError('At least one active administrator must remain.', 409, 'LAST_ACTIVE_ADMIN')
  }
}

export async function listUsers(options = {}) {
  const { page = 0, size = 20, role, active, q = '', sort = 'createdAt', direction = 'desc', signal } = options
  await wait(240, signal)
  if (!['username', 'createdAt', 'lastLoginAt'].includes(sort) || !['asc', 'desc'].includes(direction)) {
    throw createMockError('The requested staff sort is not supported.', 400, 'INVALID_REQUEST')
  }

  const query = q.trim().toLowerCase()
  const filtered = users
    .filter((user) => !role || role === 'ALL' || user.role === role)
    .filter((user) => active === undefined || user.active === active)
    .filter((user) => !query || `${user.username} ${user.email}`.toLowerCase().includes(query))
    .sort((left, right) => {
      const leftValue = left[sort]
      const rightValue = right[sort]
      const comparison = leftValue == null
        ? (rightValue == null ? 0 : 1)
        : rightValue == null
          ? -1
          : String(leftValue).localeCompare(String(rightValue))
      return (direction === 'asc' ? comparison : -comparison) || left.id.localeCompare(right.id)
    })

  const totalElements = filtered.length
  const totalPages = Math.ceil(totalElements / size)
  const safePage = Math.max(0, Math.min(page, Math.max(0, totalPages - 1)))
  return {
    content: filtered.slice(safePage * size, (safePage + 1) * size).map((user) => ({ ...user })),
    page: safePage,
    size,
    totalElements,
    totalPages,
  }
}

export async function createUser(input) {
  await wait()
  const username = input.username.trim().toLowerCase()
  const email = input.email.trim().toLowerCase()
  if (users.some((user) => user.username === username)) {
    throw createMockError('Username is already taken.', 409, 'CONFLICT')
  }
  if (users.some((user) => user.email === email)) {
    throw createMockError('Email is already in use.', 409, 'CONFLICT')
  }

  const temporaryPassword = generateTemporaryPassword()
  const now = new Date().toISOString()
  const user = {
    id: `mock-user-${nextUserId++}`,
    username,
    email,
    role: input.role,
    active: true,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  }
  users.unshift(user)
  return { user: { ...user }, temporaryPassword }
}

export async function changeUserRole(userId, { role }) {
  await wait()
  const user = findUserOrThrow(userId)
  if (user.role === role) return { ...user }
  if (user.active && user.role === 'ADMIN' && role !== 'ADMIN') ensureAnotherActiveAdminRemains(user)
  Object.assign(user, { role, updatedAt: new Date().toISOString() })
  return { ...user }
}

export async function deactivateUser(userId) {
  await wait()
  const user = findUserOrThrow(userId)
  if (!user.active) return { ...user }
  if (user.role === 'ADMIN') ensureAnotherActiveAdminRemains(user)
  Object.assign(user, { active: false, updatedAt: new Date().toISOString() })
  return { ...user }
}

export async function reactivateUser(userId) {
  await wait()
  const user = findUserOrThrow(userId)
  if (!user.active) Object.assign(user, { active: true, updatedAt: new Date().toISOString() })
  return { ...user }
}

export async function resetUserPassword(userId) {
  await wait()
  const user = findUserOrThrow(userId)
  const temporaryPassword = generateTemporaryPassword()
  Object.assign(user, { updatedAt: new Date().toISOString() })
  return { temporaryPassword }
}
