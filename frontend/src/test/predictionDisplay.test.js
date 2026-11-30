import { describe, expect, it } from 'vitest'
import {
  formatConfidenceScore,
  formatQualityReasons,
  NON_DIAGNOSTIC_NOTICE,
  UNCALIBRATED_SCORE_NOTE,
} from '../lib/predictionDisplay'

describe('Phase 3C predictionDisplay helpers', () => {
  it('never displays >= 50.0% for sub-threshold NORMAL boundary scores', () => {
    const subThreshold = [0.499999, 0.4999994, 0.4999995, 0.4999996, 0.4999999]
    for (const score of subThreshold) {
      const formatted = formatConfidenceScore(score)
      expect(formatted).toBe('49.9999%')
      expect(Number.parseFloat(formatted)).toBeLessThan(50)
    }

    expect(formatConfidenceScore(0.5)).toBe('50.0%')
    expect(formatConfidenceScore(0.5000001)).toBe('50.0%')
    expect(formatConfidenceScore(0.5000005)).toBe('50.0%')
    expect(formatConfidenceScore(0.080353)).toBe('8.0%')
    expect(formatConfidenceScore(0.912)).toBe('91.2%')
    expect(formatConfidenceScore(null)).toBe('—')
  })

  it('formats structured sensorQuality reason codes and preserves non-diagnostic wording', () => {
    expect(UNCALIBRATED_SCORE_NOTE).toContain('not a calibrated probability')
    expect(NON_DIAGNOSTIC_NOTICE).toBe('Model output only. This is not a diagnosis.')
    expect(
      formatQualityReasons(
        { reasonCodes: ['SPO2_FLATLINE_SUSPECTED', 'JOINT_SIGNAL_FREEZE'] },
        null,
      ),
    ).toBe('SpO2 channel flatline suspected · Both channels frozen simultaneously')
    expect(formatQualityReasons(null, 'SPO2:OUT_OF_MODEL_RANGE')).toBe(
      'SpO2 outside Model C valid range (50-100%)',
    )
  })
})
