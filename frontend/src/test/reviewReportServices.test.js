import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../services/api/apiConfig.js', () => ({ useMockApi: false }))
vi.mock('../services/api/httpClient.js', () => ({ default: http }))

import { changePassword } from '../services/authService'
import { getSessionReport } from '../services/reportService'
import { getReviewQueue, reviewPrediction } from '../services/reviewService'
import { toPrediction } from '../features/monitoring/monitoringData'

describe('review service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('posts a trimmed note to the window-specific review endpoint', async () => {
    http.post.mockResolvedValue({})
    await reviewPrediction('ses 1', 'pred/1', '  looked at it  ')
    expect(http.post).toHaveBeenCalledWith('/sessions/ses%201/predictions/pred%2F1/review', { note: 'looked at it' })
  })

  it('sends an empty body when there is no note', async () => {
    http.post.mockResolvedValue({})
    await reviewPrediction('s', 'p', '   ')
    expect(http.post).toHaveBeenCalledWith('/sessions/s/predictions/p/review', {})
  })

  it('asks for the pending queue by default and passes filters and paging', async () => {
    http.get.mockResolvedValue({ content: [] })
    await getReviewQueue()
    expect(http.get).toHaveBeenLastCalledWith('/prediction-reviews', { params: { status: 'PENDING', page: 0, size: 20 } })

    await getReviewQueue({ status: 'REVIEWED', patientId: 'p-1', page: 2, size: 50 })
    expect(http.get).toHaveBeenLastCalledWith('/prediction-reviews', { params: { status: 'REVIEWED', patientId: 'p-1', page: 2, size: 50 } })
  })
})

describe('report service', () => {
  it('requests the server-built report for one session', async () => {
    http.get.mockResolvedValue({})
    await getSessionReport('ses/1')
    expect(http.get).toHaveBeenLastCalledWith('/sessions/ses%2F1/report', {})
  })
})

describe('change password', () => {
  it('gets a CSRF token, then posts only the two passwords', async () => {
    http.get.mockResolvedValue({})
    http.post.mockResolvedValue(undefined)
    await changePassword({ currentPassword: 'old-password-123', newPassword: 'new-password-1234' })
    expect(http.get).toHaveBeenCalledWith('/auth/csrf')
    expect(http.post).toHaveBeenLastCalledWith('/auth/password', { currentPassword: 'old-password-123', newPassword: 'new-password-1234' })
  })
})

describe('prediction mapping', () => {
  const base = {
    id: 'abcdef12-0000', windowStart: '2026-12-02T10:00:00Z', windowEnd: '2026-12-02T10:01:00Z',
    predictedClass: 'APNEA_EVENT', confidenceScore: 0.9, predictionStatus: 'NEEDS_REVIEW', inputQualityStatus: 'VALID',
    modelVersion: 'm', processedAt: '2026-12-02T10:01:02Z',
  }

  it('treats a flagged window without review data as pending', () => {
    expect(toPrediction(base)).toMatchObject({ reviewStatus: 'PENDING', reviewedBy: null, reviewNote: null })
  })

  it('reads the reviewer name, time and note', () => {
    const mapped = toPrediction({
      ...base, reviewStatus: 'REVIEWED', reviewedBy: { id: 'u', username: 'nurse' },
      reviewedAt: '2026-12-02T10:05:00Z', reviewNote: 'ok',
    })
    expect(mapped).toMatchObject({ reviewStatus: 'REVIEWED', reviewedBy: 'nurse', reviewNote: 'ok' })
    expect(mapped.reviewedAt).toBe(new Date('2026-12-02T10:05:00Z').getTime())
  })

  it('does not require review for unflagged windows', () => {
    expect(toPrediction({ ...base, predictionStatus: 'COMPLETED', predictedClass: 'NORMAL' }).reviewStatus).toBe('NOT_REQUIRED')
  })
})
