import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'

const LIVE_ONLY = 'Reviewing model windows is only supported with the live API.'

/** Marks a model-flagged (NEEDS_REVIEW) window as reviewed. The server records who and when. */
export async function reviewPrediction(sessionId, predictionId, note = '') {
  if (useMockApi) throw new Error(LIVE_ONLY)
  const trimmed = (note || '').trim()
  const body = trimmed ? { note: trimmed } : {}
  return httpClient.post(
    `/sessions/${encodeURIComponent(sessionId)}/predictions/${encodeURIComponent(predictionId)}/review`,
    body,
  )
}

/** The review queue across all sessions. status: PENDING (default), REVIEWED or ALL. */
export async function getReviewQueue(options = {}) {
  if (useMockApi) throw new Error(LIVE_ONLY)
  const { signal, status = 'PENDING', patientId, page = 0, size = 20 } = options
  const params = { status, page, size }
  if (patientId) params.patientId = patientId
  return httpClient.get('/prediction-reviews', { params, ...(signal ? { signal } : {}) })
}
