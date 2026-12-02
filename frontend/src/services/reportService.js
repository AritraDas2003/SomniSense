import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'

/** The complete session report, gathered by the server. Generating it is audited. */
export async function getSessionReport(sessionId, options = {}) {
  if (useMockApi) throw new Error('Session reports are only available with the live API.')
  const { signal } = options
  return httpClient.get(`/sessions/${encodeURIComponent(sessionId)}/report`, signal ? { signal } : {})
}
