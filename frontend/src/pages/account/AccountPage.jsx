import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { CircleUserRound, KeyRound } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import PageHeader from '../../components/common/PageHeader'
import { useAuth } from '../../hooks/useAuth'
import { useMockApi } from '../../services/api/apiConfig'
import { changePassword } from '../../services/authService'
import { changePasswordSchema, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './accountSchemas'

const EMPTY_FORM = { currentPassword: '', newPassword: '', confirmPassword: '' }

function FieldError({ id, error }) {
  return error ? <small id={id} className="field-error" role="alert">{error.message}</small> : null
}

function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function AccountPage() {
  const { user } = useAuth()
  const mockMode = useMockApi
  const [saved, setSaved] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: EMPTY_FORM })

  async function submit(values) {
    clearErrors()
    setSaved(false)
    try {
      await changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword })
      reset(EMPTY_FORM)
      setSaved(true)
      toast.success('Password changed. Other devices were signed out.')
    } catch (error) {
      if (error?.code === 'CURRENT_PASSWORD_INCORRECT') {
        setError('currentPassword', { type: 'server', message: 'The current password is incorrect.' })
        return
      }
      let mapped = false
      for (const item of error?.fieldErrors || []) {
        if (item?.field === 'newPassword' || item?.field === 'currentPassword') {
          setError(item.field, { type: 'server', message: item.message })
          mapped = true
        }
      }
      if (!mapped) {
        setError('root.server', { type: 'server', message: error?.message || 'The password could not be changed.' })
      }
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="ACCOUNT"
        title="Account and password"
        description="Review your sign-in details and change your own password."
      />

      <section className="panel p-5" aria-labelledby="account-details-heading">
        <div className="mb-4 flex items-center gap-3">
          <div className="form-panel-icon"><CircleUserRound size={19} /></div>
          <h2 id="account-details-heading" className="text-base font-semibold text-foreground">Your account</h2>
        </div>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-muted-foreground">Username</dt><dd className="font-medium text-foreground">{user?.username || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Email</dt><dd className="font-medium text-foreground">{user?.email || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Role</dt><dd className="font-medium text-foreground">{user?.role || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Last sign-in</dt><dd className="font-medium text-foreground">{formatDateTime(user?.lastLoginAt)}</dd></div>
        </dl>
      </section>

      <section className="panel p-5" aria-labelledby="change-password-heading">
        <div className="mb-4 flex items-center gap-3">
          <div className="form-panel-icon"><KeyRound size={19} /></div>
          <div>
            <h2 id="change-password-heading" className="text-base font-semibold text-foreground">Change password</h2>
            <p className="text-sm text-muted-foreground">
              Use {PASSWORD_MIN_LENGTH} to {PASSWORD_MAX_LENGTH} characters. Changing it signs you out on other devices; this one stays signed in.
            </p>
          </div>
        </div>

        {mockMode && (
          <p className="mb-4 text-sm text-muted-foreground" role="status">
            Mock mode: passwords cannot be changed. Run against the live API to use this form.
          </p>
        )}

        <form className="max-w-md space-y-4" onSubmit={handleSubmit(submit)} noValidate>
          <label className="form-field">
            <span>Current password</span>
            <input
              className="form-input"
              type="password"
              autoComplete="current-password"
              maxLength={PASSWORD_MAX_LENGTH}
              aria-invalid={Boolean(errors.currentPassword)}
              aria-describedby={errors.currentPassword ? 'current-password-error' : undefined}
              {...register('currentPassword')}
            />
            <FieldError id="current-password-error" error={errors.currentPassword} />
          </label>
          <label className="form-field">
            <span>New password</span>
            <input
              className="form-input"
              type="password"
              autoComplete="new-password"
              maxLength={PASSWORD_MAX_LENGTH}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={errors.newPassword ? 'new-password-error' : undefined}
              {...register('newPassword')}
            />
            <FieldError id="new-password-error" error={errors.newPassword} />
          </label>
          <label className="form-field">
            <span>Repeat new password</span>
            <input
              className="form-input"
              type="password"
              autoComplete="new-password"
              maxLength={PASSWORD_MAX_LENGTH}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={errors.confirmPassword ? 'confirm-password-error' : undefined}
              {...register('confirmPassword')}
            />
            <FieldError id="confirm-password-error" error={errors.confirmPassword} />
          </label>
          {errors.root?.server && <p className="field-error" role="alert">{errors.root.server.message}</p>}
          {saved && <p className="text-sm text-foreground" role="status">Your password was changed.</p>}
          <button type="submit" className="button button-primary" disabled={isSubmitting || mockMode}>
            <KeyRound size={16} /> {isSubmitting ? 'Changing password...' : 'Change password'}
          </button>
        </form>
      </section>
    </div>
  )
}
