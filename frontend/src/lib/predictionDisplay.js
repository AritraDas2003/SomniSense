export const UNCALIBRATED_SCORE_NOTE =
  'Model score (uncalibrated). This value is not a calibrated probability of sleep apnea and is not a diagnosis.'

export const NON_DIAGNOSTIC_NOTICE = 'Model output only. This is not a diagnosis.'

const REASON_CODE_LABELS = {
  SPO2_FLATLINE_SUSPECTED: 'SpO2 channel flatline suspected',
  HR_FLATLINE_SUSPECTED: 'Heart-rate channel flatline suspected',
  JOINT_SIGNAL_FREEZE: 'Both channels frozen simultaneously',
  EXCESSIVE_SIGNAL_NOISE: 'Excessive high-frequency signal noise',
  POSSIBLE_MOTION_ARTIFACT: 'Possible transient motion artifact',
  SENSOR_DRIFT_SUSPECTED: 'Abnormal baseline drift or step shift',
  STALE_SENSOR_DATA: 'Stale sensor stream (no recent window samples)',
  PARTIAL_CHANNEL_FAILURE: 'Single-channel integrity uncertainty',
  OUT_OF_MODEL_RANGE: 'Reading outside Model C valid domain',
  'SPO2:OUT_OF_MODEL_RANGE': 'SpO2 outside Model C valid range (50-100%)',
  'HR:OUT_OF_MODEL_RANGE': 'Heart rate outside Model C valid range (30-220 bpm)',
  'SPO2:REJECT_EMPTY': 'No valid SpO2 samples in window',
  'HR:REJECT_EMPTY': 'No valid heart-rate samples in window',
  'SPO2:REJECT_INVALID_VALUES': 'SpO2 values malformed or out of physical storage bounds',
  'HR:REJECT_INVALID_VALUES': 'Heart-rate values malformed or out of physical storage bounds',
  QUALITY_ENGINE_INTERNAL_ERROR: 'Signal-quality engine encountered an internal error',
}

/**
 * Formats a Model C score in [0, 1] as a percentage without ever displaying >= 50.0%
 * for a sub-threshold (< 0.50) NORMAL classification.
 */
export function formatConfidenceScore(score) {
  if (score == null) return '—'
  const num = Number(score)
  if (!Number.isFinite(num)) return '—'
  const pct = num * 100
  if (num < 0.5 && Number(pct.toFixed(1)) >= 50.0) {
    const truncated = Math.floor(num * 1_000_000) / 10_000
    return `${truncated.toFixed(4)}%`
  }
  return `${pct.toFixed(1)}%`
}

export function formatQualityReasonCode(code) {
  if (!code) return ''
  if (REASON_CODE_LABELS[code]) return REASON_CODE_LABELS[code]
  if (code.includes('REJECT_GAP_DOMINATED_')) {
    return `Excessive signal gap (${code.split('_').pop()})`
  }
  if (code.includes('REJECT_INSUFFICIENT_COVERAGE_')) {
    return `Insufficient window coverage (${code.split('_').pop()})`
  }
  if (code.includes('SENSITIVITY_ONLY_')) {
    return 'Partial-coverage or gap-degraded signal'
  }
  return code
}

export function formatQualityReasons(sensorQuality, fallbackErrorMessage) {
  const codes = sensorQuality?.reasonCodes
  if (Array.isArray(codes) && codes.length > 0) {
    return codes.map(formatQualityReasonCode).join(' · ')
  }
  if (fallbackErrorMessage) {
    return String(fallbackErrorMessage)
      .split(';')
      .map((item) => formatQualityReasonCode(item.trim()))
      .filter(Boolean)
      .join(' · ')
  }
  return ''
}
