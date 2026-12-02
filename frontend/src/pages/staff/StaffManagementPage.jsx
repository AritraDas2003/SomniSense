import { useCallback, useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound, RefreshCw, Shield, UserPlus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  EmptyState,
  ErrorPanel,
  LoadingSkeleton,
  NoResultsState,
  StaleDataBanner,
} from '../../components/common/AppStates'
import PageHeader from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../hooks/useAuth'
import { useMockApi } from '../../services/api/apiConfig'
import {
  changeUserRole,
  createUser,
  deactivateUser,
  getUsers,
  reactivateUser,
  resetUserPassword,
} from '../../services/userService'
import { createStaffSchema } from './staffSchemas'

const PAGE_SIZE = 10
const DEFAULT_FILTERS = { q: '', role: 'ALL', active: 'ALL' }
const USER_FORM_FIELDS = new Set(['username', 'email', 'role'])

function formatDateTime(value) {
  if (!value) return 'Never'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function FieldError({ id, error }) {
  return error ? <small id={id} className="field-error" role="alert">{error.message}</small> : null
}

function applyServerFieldErrors(fieldErrors, setError) {
  if (!Array.isArray(fieldErrors)) return
  for (const item of fieldErrors) {
    if (USER_FORM_FIELDS.has(item?.field)) {
      setError(item.field, { type: 'server', message: item.message })
    }
  }
}

function isCurrentUser(account, currentUser) {
  return Boolean(currentUser?.id && account.id === currentUser.id)
    || Boolean(currentUser?.username && account.username === currentUser.username)
}

function activeFilterValue(value) {
  if (value === 'ACTIVE') return true
  if (value === 'INACTIVE') return false
  return undefined
}

export default function StaffManagementPage() {
  const { user: currentUser } = useAuth()
  const mockMode = useMockApi
  const requestController = useRef(null)
  const [pageData, setPageData] = useState({
    content: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [page, setPage] = useState(0)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [pendingAction, setPendingAction] = useState(null)
  const [actionPending, setActionPending] = useState(false)
  const [oneTimePassword, setOneTimePassword] = useState(null)

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createStaffSchema),
    defaultValues: { username: '', email: '', role: 'OPERATOR' },
  })

  const loadUsers = useCallback(async () => {
    requestController.current?.abort()
    const controller = new AbortController()
    requestController.current = controller
    setLoading(true)
    setLoadError('')
    try {
      const response = await getUsers({
        page,
        size: PAGE_SIZE,
        q: filters.q,
        role: filters.role,
        active: activeFilterValue(filters.active),
        sort: 'createdAt',
        direction: 'desc',
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      setPageData(response)
      setHasLoaded(true)
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'AbortError') return
      setLoadError(error.message || 'Staff accounts could not be loaded.')
    } finally {
      if (!controller.signal.aborted && requestController.current === controller) {
        setLoading(false)
        requestController.current = null
      }
    }
  }, [filters, page])

  useEffect(() => {
    const timer = window.setTimeout(() => loadUsers(), filters.q ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      requestController.current?.abort()
    }
  }, [filters.q, loadUsers, refreshVersion])

  async function submitCreate(values) {
    clearErrors()
    try {
      const response = await createUser(values)
      reset({ username: '', email: '', role: 'OPERATOR' })
      setOneTimePassword({
        username: response.user.username,
        value: response.temporaryPassword,
      })
      setFilters(DEFAULT_FILTERS)
      setPage(0)
      setRefreshVersion((version) => version + 1)
      toast.success(mockMode ? 'Mock staff record created.' : 'Staff account created. Share its temporary password securely.')
    } catch (error) {
      applyServerFieldErrors(error.fieldErrors, setError)
      setError('root.server', {
        type: 'server',
        message: error.message || 'The staff account could not be created.',
      })
    }
  }

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }))
    setPage(0)
  }

  function clearFilters() {
    setFilters(DEFAULT_FILTERS)
    setPage(0)
  }

  async function confirmAccountAction() {
    if (!pendingAction) return
    setActionPending(true)
    setActionError('')
    try {
      if (pendingAction.type === 'role') {
        await changeUserRole(pendingAction.account.id, pendingAction.role)
        toast.success(`${pendingAction.account.username}'s role was updated.`)
      } else if (pendingAction.type === 'deactivate') {
        await deactivateUser(pendingAction.account.id)
        toast.success(`${pendingAction.account.username}'s account was deactivated.`)
      } else {
        const response = await resetUserPassword(pendingAction.account.id)
        setOneTimePassword({
          username: pendingAction.account.username,
          value: response.temporaryPassword,
        })
        toast.success(mockMode ? 'Mock password generated for the demo account.' : 'Temporary password generated. Share it securely now.')
      }
      setPendingAction(null)
      await loadUsers()
    } catch (error) {
      setActionError(error.message || 'The staff account could not be updated.')
      setPendingAction(null)
    } finally {
      setActionPending(false)
    }
  }

  async function reactivateAccount(account) {
    setActionPending(true)
    setActionError('')
    try {
      await reactivateUser(account.id)
      toast.success(`${account.username}'s account was reactivated.`)
      await loadUsers()
    } catch (error) {
      setActionError(error.message || 'The staff account could not be reactivated.')
    } finally {
      setActionPending(false)
    }
  }

  const users = pageData.content || []
  const totalElements = pageData.totalElements || 0
  const totalPages = Math.max(1, pageData.totalPages || 0)
  const hasFilters = Boolean(filters.q.trim()) || filters.role !== 'ALL' || filters.active !== 'ALL'
  const currentPage = pageData.page ?? page
  const firstResult = totalElements ? currentPage * PAGE_SIZE + 1 : 0
  const lastResult = Math.min((currentPage + 1) * PAGE_SIZE, totalElements)
  const actionAccount = pendingAction?.account

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="ADMINISTRATION"
        title="Manage Staff"
        description={mockMode
          ? 'Explore staff-management workflows using in-memory demo accounts; changes are not sent to the backend.'
          : 'Create and maintain staff access. Account changes are enforced and audited by the server.'}
        actions={(
          <button type="button" className="button button-outline" onClick={() => loadUsers()} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
        )}
      />

      {mockMode && <div className="mock-pill w-fit">MOCK STAFF DATA</div>}

      {oneTimePassword && (
        <section className="panel border border-primary/30 bg-primary/5 p-5" role="status" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <p className="eyebrow">ONE-TIME CREDENTIAL</p>
              <h2 className="text-base font-semibold text-foreground">Temporary password for {oneTimePassword.username}</h2>
              <code className="block break-all rounded bg-muted px-3 py-2 font-mono text-lg text-foreground">
                {oneTimePassword.value}
              </code>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {mockMode
                  ? 'This is mock data only; the generated value is not linked to a backend account.'
                  : 'This password is shown only once and cannot be retrieved later. Share it securely and ask the staff member to change it after signing in.'}
              </p>
            </div>
            <button type="button" className="button button-outline button-small" onClick={() => setOneTimePassword(null)}>
              Dismiss password
            </button>
          </div>
        </section>
      )}

      <section className="panel p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="form-panel-icon"><UserPlus size={19} /></div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Create staff account</h2>
            <p className="text-sm text-muted-foreground">The service generates a 16-character temporary password; there is no password field.</p>
          </div>
        </div>
        <form className="space-y-4" onSubmit={handleSubmit(submitCreate)} noValidate>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="form-field">
              <span>Username</span>
              <input
                className="form-input"
                autoComplete="username"
                maxLength={50}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'staff-username-error' : undefined}
                {...register('username')}
              />
              <FieldError id="staff-username-error" error={errors.username} />
            </label>
            <label className="form-field">
              <span>Work email</span>
              <input
                className="form-input"
                type="email"
                autoComplete="email"
                maxLength={255}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'staff-email-error' : undefined}
                {...register('email')}
              />
              <FieldError id="staff-email-error" error={errors.email} />
            </label>
            <label className="form-field">
              <span>Initial role</span>
              <select className="select-control form-select" {...register('role')}>
                <option value="OPERATOR">Operator</option>
                <option value="ADMIN">Admin</option>
              </select>
              <FieldError id="staff-role-error" error={errors.role} />
            </label>
          </div>
          {errors.root?.server && <p className="field-error" role="alert">{errors.root.server.message}</p>}
          <button type="submit" className="button button-primary" disabled={isSubmitting}>
            <UserPlus size={16} /> {isSubmitting ? 'Creating account...' : 'Create staff account'}
          </button>
        </form>
      </section>

      {actionError && <div className="error-state" role="alert"><div><strong>Staff action was not completed</strong><p>{actionError}</p></div></div>}
      {loadError && !hasLoaded && (
        <ErrorPanel
          title="Staff accounts unavailable"
          message={loadError}
          onRetry={() => loadUsers()}
          retryLabel="Retry"
        />
      )}
      {loadError && hasLoaded && <StaleDataBanner message={loadError} onRetry={() => loadUsers()} />}

      <section className="panel overflow-hidden">
        <div className="table-toolbar">
          <div>
            <h2>Staff directory</h2>
            <p>{loading ? 'Loading staff accounts...' : `${totalElements} staff account${totalElements === 1 ? '' : 's'}${mockMode ? ' in mock data' : ''}`}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-border px-4 py-4">
          <label className="form-field min-w-[220px]">
            <span>Search username or email</span>
            <input
              className="form-input"
              type="search"
              value={filters.q}
              onChange={(event) => updateFilter('q', event.target.value)}
              placeholder="Search staff"
            />
          </label>
          <label className="form-field min-w-[150px]">
            <span>Role</span>
            <select className="select-control form-select" value={filters.role} onChange={(event) => updateFilter('role', event.target.value)}>
              <option value="ALL">All roles</option>
              <option value="ADMIN">Admin</option>
              <option value="OPERATOR">Operator</option>
            </select>
          </label>
          <label className="form-field min-w-[150px]">
            <span>Account status</span>
            <select className="select-control form-select" value={filters.active} onChange={(event) => updateFilter('active', event.target.value)}>
              <option value="ALL">All accounts</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
          {hasFilters && (
            <button type="button" className="button button-outline button-small" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>

        {loading && !hasLoaded ? (
          <LoadingSkeleton rows={5} className="p-5" />
        ) : !hasLoaded ? null : !users.length ? (
          hasFilters
            ? <NoResultsState title="No staff accounts match these filters" description="Change the search, role, or status filters and try again." onClear={clearFilters} />
            : <EmptyState title="No staff accounts yet" description="Create the first staff account using the form above." icon={Shield} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px] text-left text-sm">
                <thead className="border-y border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Staff member</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 font-medium">Last login</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((account) => {
                    const isSelf = isCurrentUser(account, currentUser)
                    return (
                      <tr key={account.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-3">
                          <strong className="block font-medium text-foreground">
                            {account.username}{isSelf ? <span className="ml-2 text-xs text-muted-foreground">(you)</span> : null}
                          </strong>
                          <span className="text-xs text-muted-foreground">{account.email}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="status-badge status-muted">{account.role}</span>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={account.active ? 'ACTIVE' : 'INACTIVE'} /></td>
                        <td className="px-4 py-3">{formatDateTime(account.createdAt)}</td>
                        <td className="px-4 py-3">{formatDateTime(account.lastLoginAt)}</td>
                        <td className="px-4 py-3">
                          {isSelf ? (
                            <span className="text-xs text-muted-foreground">Current account</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={actionPending}
                                onClick={() => setPendingAction({
                                  type: 'role',
                                  account,
                                  role: account.role === 'ADMIN' ? 'OPERATOR' : 'ADMIN',
                                })}
                                aria-label={`Change role for ${account.username}`}
                              >
                                {account.role === 'ADMIN' ? 'Set Operator' : 'Set Admin'}
                              </button>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={actionPending}
                                onClick={() => setPendingAction({ type: 'reset', account })}
                              >
                                <KeyRound size={14} /> Reset password
                              </button>
                              {account.active ? (
                                <button
                                  type="button"
                                  className="button button-outline button-small"
                                  disabled={actionPending}
                                  onClick={() => setPendingAction({ type: 'deactivate', account })}
                                >
                                  Deactivate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="button button-outline button-small"
                                  disabled={actionPending}
                                  onClick={() => reactivateAccount(account)}
                                >
                                  Reactivate
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-muted-foreground">
              <span>Showing {firstResult}–{lastResult} of {totalElements}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={loading || currentPage === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                >
                  Previous
                </button>
                <span>Page {currentPage + 1} of {totalPages}</span>
                <button
                  type="button"
                  className="button button-outline button-small"
                  disabled={loading || currentPage + 1 >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.type === 'role'
          ? 'Change this staff member’s role?'
          : pendingAction?.type === 'deactivate'
            ? 'Deactivate this staff account?'
            : 'Reset this staff member’s password?'}
        description={pendingAction?.type === 'role'
          ? `${actionAccount?.username} will become ${pendingAction?.role}. Their existing session may be invalidated on their next request.`
          : pendingAction?.type === 'deactivate'
            ? `${actionAccount?.username} will no longer be able to sign in, and their existing session will be invalidated on their next request. Account history is retained.`
            : `${actionAccount?.username} will receive a new one-time temporary password. Their existing session will be invalidated on their next request; the password will only be shown once.`}
        confirmLabel={pendingAction?.type === 'role'
          ? 'Change role'
          : pendingAction?.type === 'deactivate'
            ? 'Deactivate account'
            : 'Reset password'}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmAccountAction}
        pending={actionPending}
      />
    </div>
  )
}
