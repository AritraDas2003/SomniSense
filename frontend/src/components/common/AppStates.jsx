import { useEffect, useId, useRef } from 'react'
import {
  AlertCircle,
  Clock3,
  Info,
  Radio,
  SearchX,
  ShieldAlert,
} from 'lucide-react'

export function LoadingState({ label = 'Loading...', className = '' }) {
  return (
    <div className={`panel loading-panel ${className}`} role="status" aria-live="polite" aria-busy="true">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function LoadingSkeleton({ rows = 3, className = '' }) {
  const rowCount = Math.max(1, Math.min(8, Math.floor(Number(rows) || 1)))

  return (
    <div className={`space-y-3 ${className}`} role="status" aria-label="Loading content">
      {Array.from({ length: rowCount }, (_, index) => (
        <div
          key={index}
          className={`h-4 animate-pulse rounded bg-muted ${index === rowCount - 1 ? 'w-2/3' : 'w-full'}`}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

export function EmptyState({ title, description, action, icon: Icon = Info }) {
  return (
    <section className="panel flex flex-col items-center gap-3 px-6 py-10 text-center">
      <Icon className="size-6 text-muted-foreground" aria-hidden="true" />
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && <p className="max-w-xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </section>
  )
}

export function NoResultsState({ title = 'No results found', description, onClear, clearLabel = 'Clear filters' }) {
  return (
    <EmptyState
      title={title}
      description={description}
      icon={SearchX}
      action={onClear ? (
        <button type="button" className="button button-outline button-small" onClick={onClear}>
          {clearLabel}
        </button>
      ) : null}
    />
  )
}

export function InlineFieldError({ id, children }) {
  if (!children) return null

  return <p id={id} className="field-error" role="alert">{children}</p>
}

export function ErrorPanel({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}) {
  return (
    <section className="error-state" role="alert">
      <div>
        <strong>{title}</strong>
        {message && <p>{message}</p>}
      </div>
      {onRetry && (
        <button type="button" className="button button-outline" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </section>
  )
}

export function StaleDataBanner({ message = 'Showing the last successfully loaded data.', updatedAt, onRetry }) {
  return (
    <div className="stale-banner" role="status">
      <Clock3 size={17} aria-hidden="true" />
      <div>
        <strong>{updatedAt ? `Last updated ${updatedAt}` : 'Data may be out of date'}</strong>
        <span>{message}</span>
      </div>
      {onRetry && (
        <button type="button" className="button button-outline button-small" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function DisconnectedBanner({ message = 'The device is not reporting recent data.' }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm" role="status">
      <Radio className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <span>{message}</span>
    </div>
  )
}

export function MlUnavailableState({ message = 'Model analysis is currently unavailable. Sensor readings remain available.' }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground" role="status">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  )
}

export function AccessDenied({
  title = 'Access denied',
  message = 'You do not have permission to view this page.',
}) {
  return (
    <section className="panel flex items-start gap-3 p-5" role="alert">
      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div>
        <h1 className="text-base font-semibold text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
    </section>
  )
}

export function SessionExpiredNotice({ invalidated = false }) {
  return (
    <div className="session-expired-notice" role="status">
      {invalidated
        ? 'Your account changed or was signed out. Please sign in again.'
        : 'Your session expired. Sign in again to continue.'}
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  pending = false,
}) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef(null)
  const cancelButtonRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    const previousFocus = document.activeElement
    cancelButtonRef.current?.focus()
    return () => previousFocus?.focus?.()
  }, [open])

  if (!open) return null

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!pending) onCancel()
      return
    }

    if (event.key !== 'Tab') return

    const focusable = dialogRef.current?.querySelectorAll('button:not(:disabled)')
    if (!focusable?.length) return

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function handleBackdropMouseDown(event) {
    if (event.target === event.currentTarget && !pending) onCancel()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={handleBackdropMouseDown}
    >
      <section
        ref={dialogRef}
        className="w-full max-w-md rounded-lg border border-border bg-card p-5 text-card-foreground shadow-xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        {description && <p id={descriptionId} className="mt-2 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            className="button button-outline"
            disabled={pending}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  )
}
