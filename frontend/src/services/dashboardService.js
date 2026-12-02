import { useMockApi } from './api/apiConfig.js'
import httpClient from './api/httpClient.js'
import * as mockMonitoringService from './mocks/mockMonitoringService.js'

function normalizeMockDashboard(mockData) {
  const summary = mockData?.summary || {}
  const activeSessions = summary.activeSessions ?? 0
  return {
    generatedAt: mockData?.generatedAt || new Date().toISOString(),
    modelVersion: mockData?.modelVersion || 'mock-model-c',
    summary: {
      patientCount: summary.patientCount ?? 0,
      activeSessions,
      activeSessionsReturned: summary.activeSessionsReturned ?? 0,
      activeSessionsTruncated: Boolean(summary.activeSessionsTruncated),
      itemsNeedingReview: summary.itemsNeedingReview ?? 0,
      dataIssues: summary.dataIssues ?? 0,
      activeSessionStatuses: summary.activeSessionStatuses || {
        completed: 0,
        needsReview: summary.itemsNeedingReview ?? 0,
        rejected: 0,
        error: 0,
        degradedWindows: 0,
        pendingRetryJobs: 0,
      },
    },
    activeSessionsList: mockData?.activeSessionsList || [],
    patients: mockData?.patients || [],
    dataMode: 'MOCK',
  }
}

export async function getDashboard({ signal } = {}) {
  if (useMockApi) {
    return normalizeMockDashboard(await mockMonitoringService.getDashboard())
  }

  const payload = signal
    ? await httpClient.get('/dashboard/summary', { signal })
    : await httpClient.get('/dashboard/summary')
  const summary = payload?.summary
  const summaryCounts = [
    summary?.patientCount,
    summary?.activeSessions,
    summary?.activeSessionsReturned,
    summary?.itemsNeedingReview,
    summary?.dataIssues,
    summary?.activeSessionStatuses?.completed,
    summary?.activeSessionStatuses?.needsReview,
    summary?.activeSessionStatuses?.rejected,
    summary?.activeSessionStatuses?.error,
    summary?.activeSessionStatuses?.degradedWindows,
    summary?.activeSessionStatuses?.pendingRetryJobs,
  ]

  if (
    summaryCounts.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    || typeof summary?.activeSessionsTruncated !== 'boolean'
    || !Array.isArray(payload?.activeSessionsList)
    || !Array.isArray(payload?.recentPatients)
  ) {
    throw new Error('The dashboard response was incomplete. Please try again.')
  }

  return {
    generatedAt: payload?.generatedAt || null,
    modelVersion: payload?.modelVersion || null,
    summary,
    activeSessionsList: payload.activeSessionsList,
    patients: payload.recentPatients,
    dataMode: 'LIVE',
  }
}
