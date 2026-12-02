import { describe, expect, it } from 'vitest'
import { getDashboard, getPatients } from '../services/mocks/mockMonitoringService'

describe('mock patient sorting', () => {
  it('uses the same patient-code ordering available from the backend', async () => {
    const page = await getPatients({
      page: 0,
      size: 10,
      sort: 'patientCode',
      direction: 'asc',
    })

    expect(page.content.map((patient) => patient.patientCode)).toEqual([
      'SS-2401',
      'SS-2402',
      'SS-2403',
    ])
  })

  it('keeps mock dashboard session counts aligned with the sessions it displays', async () => {
    const dashboard = await getDashboard()

    expect(dashboard.activeSessionsList).toHaveLength(dashboard.summary.activeSessions)
    expect(dashboard.summary.activeSessionsReturned).toBe(dashboard.activeSessionsList.length)
    expect(dashboard.summary.itemsNeedingReview).toBe(
      dashboard.summary.activeSessionStatuses.needsReview,
    )
  })
})
