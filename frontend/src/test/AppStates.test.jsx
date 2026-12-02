import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AccessDenied, ConfirmDialog, LoadingState } from '../components/common/AppStates'

describe('shared app states', () => {
  it('announces loading state accessibly', () => {
    render(<LoadingState label="Loading staff..." />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading staff...')
  })

  it('renders an access-denied state without exposing restricted content', () => {
    render(<AccessDenied />)

    expect(screen.getByRole('alert')).toHaveTextContent('You do not have permission to view this page.')
  })

  it('requires an explicit confirmation action', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()

    render(
      <ConfirmDialog
        open
        title="End monitoring session?"
        description="This stops the active monitoring session."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    )

    expect(screen.getByRole('alertdialog', { name: 'End monitoring session?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onConfirm).toHaveBeenCalledOnce()
    expect(onCancel).not.toHaveBeenCalled()
  })
})
