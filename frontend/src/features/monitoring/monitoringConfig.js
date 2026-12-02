// Fixed settings of the monitoring workspace. Values mirror the backend scheduler and the frozen Model C.

export const WINDOW_SETTINGS = {
  windowLengthSeconds: 60,
  strideSeconds: 10,
}

// Model C is binary. REJECTED and ERROR are not classes: they mark windows the model did not classify.
export const CLASS_CONFIG = {
  NORMAL: { label: 'Normal', color: 'var(--success)' },
  APNEA_EVENT: { label: 'Possible event — review', color: 'var(--danger)' },
  REJECTED: { label: 'Data quality issue', color: 'var(--muted-foreground)' },
  ERROR: { label: 'Evaluation error', color: 'var(--warning)' },
}

export const SCENARIOS = [
  { id: 'normal_sleep', label: 'Normal sleep breathing (normal_sleep)' },
  { id: 'severe_osa', label: 'Severe OSA (severe_osa)' },
  { id: 'cheyne_stokes_csa', label: 'Cheyne-Stokes CSA (cheyne_stokes_csa)' },
  { id: 'moderate_hypopnea', label: 'Moderate hypopnea (moderate_hypopnea)' },
]

export const SIMULATION_LIMITS = {
  cadenceHz: { min: 0.1, max: 10.0 },
  playbackSpeed: { min: 0.5, max: 60.0 },
}

export const QUALITY_PRESETS = [
  { id: 'CLEAN', label: 'Clean (no degradation)' },
  { id: 'NOISY', label: 'Noisy' },
  { id: 'TRANSIENT_DROPOUT', label: 'Transient dropout' },
  { id: 'DEGRADED', label: 'Degraded' },
  { id: 'PROLONGED_DISCONNECT', label: 'Prolonged disconnect' },
]

export const TIME_RANGES = [
  { id: '15m', label: '15 min', milliseconds: 15 * 60_000 },
  { id: '30m', label: '30 min', milliseconds: 30 * 60_000 },
  { id: '1h', label: '1 hour', milliseconds: 60 * 60_000 },
  { id: '3h', label: '3 hours', milliseconds: 180 * 60_000 },
  { id: 'full', label: 'Full session', milliseconds: Number.POSITIVE_INFINITY },
]

/** How often the page asks the backend for new readings while a session is active. */
export const POLL_INTERVAL_MS = 2_000
/** Patient, session and device details change rarely: refresh them every Nth poll. */
export const DETAILS_EVERY_N_POLLS = 5
/** A reading older than this is shown as STALE (same threshold as the backend). */
export const STALE_AFTER_MS = 30_000
/** Readings are 1 Hz; a longer silence than this is drawn as a gap. */
export const GAP_AFTER_MS = 5_000
/** A reading that arrived this long after it was measured counts as delayed. */
export const DELAYED_AFTER_MS = 5_000
