import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const services = vi.hoisted(() => ({
  getReviewQueue: vi.fn(),
  reviewPrediction: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('../services/api/apiConfig', () => ({ useMockApi: false }))
vi.mock('../services/reviewService', () => ({
  getReviewQueue: services.getReviewQueue,
  reviewPrediction: services.reviewPrediction,
}))
vi.mock('sonner', () => ({ toast: { success: services.toastSuccess, error: vi.fn() } }))

import EventReviewPage from '../pages/reviews/EventReviewPage'

const pendingItem = {
  predictionId: 'pred-1',
  sessionId: 'session-1',
  sessionCode: 'SES-20261202-AAA111',
  sessionStatus: 'ACTIVE',
  patientId: 'patient-1',
  patientCode: 'PT-ABCD1234',
  patientName: 'Review Patient',
  patientAlias: 'Rev',
  sourceType: 'SIMULATED',
  modelVersion: 'phase7_model_c:1.0.0',
  windowStart: '2026-12-02T10:00:00Z',
  windowEnd: '2026-12-02T10:01:00Z',
  predictedClass: 'APNEA_EVENT',
  confidenceScore: 0.912,
  predictionStatus: 'NEEDS_REVIEW',
  inputQualityStatus: 'VALID',
  processedAt: '2026-12-02T10:01:02Z',
  reviewStatus: 'PENDING',
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
}

const reviewedItem = {
  ...pendingItem,
  predictionId: 'pred-2',
  reviewStatus: 'REVIEWED',
  reviewedBy: { id: 'u-1', username: 'nurse.demo' },
  reviewedAt: '2026-12-02T10:05:00Z',
  reviewNote: 'Looked at the trace',
}

const queue = (content) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0 })

function renderPage(path = '/alerts') {
  return render(<MemoryRouter initialEntries={[path]}><EventReviewPage /></MemoryRouter>)
}

describe('EventReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    services.getReviewQueue.mockResolvedValue(queue([pendingItem]))
  })

  it('lists windows that need review with patient, session and model score, never as a diagnosis', async () => {
    renderPage()

    expect(await screen.findByText('PT-ABCD1234')).toBeInTheDocument()
    expect(screen.getByText('SES-20261202-AAA111')).toBeInTheDocument()
    expect(screen.getByText('Model score 91.2%')).toBeInTheDocument()
    expect(screen.getByText('Possible event — review')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Report' })).toHaveAttribute('href', '/sessions/session-1/report')
    expect(services.getReviewQueue).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING', page: 0, size: 20 }))
    expect(screen.queryByText(/apnea (confirmed|detected)/i)).not.toBeInTheDocument()
  })

  it('shows an empty state when nothing needs review', async () => {
    services.getReviewQueue.mockResolvedValue(queue([]))
    renderPage()

    expect(await screen.findByText('Nothing needs review')).toBeInTheDocument()
  })

  it('reviews a window with a note and refreshes the queue', async () => {
    const user = userEvent.setup()
    services.getReviewQueue.mockResolvedValueOnce(queue([pendingItem])).mockResolvedValue(queue([]))
    services.reviewPrediction.mockResolvedValue({})
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Review window ending/ }))
    const dialog = screen.getByRole('alertdialog')
    await user.type(within(dialog).getByLabelText(/Note/), 'Checked the trace')
    await user.click(within(dialog).getByRole('button', { name: /Mark as reviewed/ }))

    await waitFor(() => expect(services.reviewPrediction).toHaveBeenCalledWith('session-1', 'pred-1', 'Checked the trace'))
    expect(services.toastSuccess).toHaveBeenCalledWith('Window marked as reviewed')
    expect(await screen.findByText('Nothing needs review')).toBeInTheDocument()
  })

  it('can be cancelled without saving anything', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Review window ending/ }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(services.reviewPrediction).not.toHaveBeenCalled()
  })

  it('shows who reviewed a window and has no review button for it', async () => {
    services.getReviewQueue.mockResolvedValue(queue([reviewedItem]))
    renderPage('/alerts?status=REVIEWED')

    expect(await screen.findByText(/nurse\.demo/)).toBeInTheDocument()
    expect(screen.getAllByText('Reviewed').length).toBeGreaterThan(1)
    expect(screen.getByText('Looked at the trace')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Review window ending/ })).not.toBeInTheDocument()
    expect(services.getReviewQueue).toHaveBeenCalledWith(expect.objectContaining({ status: 'REVIEWED' }))
  })

  it('switches the filter and asks the server for that view', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('PT-ABCD1234')

    await user.selectOptions(screen.getByLabelText('Show'), 'ALL')

    await waitFor(() => expect(services.getReviewQueue).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'ALL' })))
  })

  it('shows an error panel with retry when the queue cannot be loaded', async () => {
    services.getReviewQueue.mockRejectedValueOnce(new Error('Server unavailable')).mockResolvedValue(queue([pendingItem]))
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Server unavailable')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('PT-ABCD1234')).toBeInTheDocument()
  })
})
