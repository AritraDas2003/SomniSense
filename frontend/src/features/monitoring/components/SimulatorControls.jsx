import { useState } from 'react'
import { Pause, Play, Square } from 'lucide-react'
import { StatusBadge } from '../../../components/common/StatusBadge'
import { Button } from '../../../components/ui/button'
import {
  pauseSimulation,
  resumeSimulation,
  startSimulation,
  stopSimulation,
} from '../../../services/patientService'
import { QUALITY_PRESETS, SCENARIOS, SIMULATION_LIMITS } from '../monitoringConfig'

function formatUpdatedAt(value) {
  if (!value) return 'Not reported'
  const timestamp = new Date(value)
  return Number.isNaN(timestamp.getTime()) ? 'Unavailable' : timestamp.toLocaleString()
}

export default function SimulatorControls({ sessionId, simulation, busyAction, onRun }) {
  // null = the user has not chosen yet, so show what the current run uses.
  const [chosenScenario, setChosenScenario] = useState(null)
  const [chosenSeed, setChosenSeed] = useState(null)
  const [chosenCadence, setChosenCadence] = useState(null)
  const [chosenPlaybackSpeed, setChosenPlaybackSpeed] = useState(null)
  const [chosenQualityPreset, setChosenQualityPreset] = useState(null)
  const scenarioId = chosenScenario ?? simulation?.scenarioId ?? 'normal_sleep'
  const seed = chosenSeed ?? String(simulation?.seed ?? 42)
  const cadenceHz = chosenCadence ?? String(simulation?.cadenceHz ?? 1.0)
  const playbackSpeed = chosenPlaybackSpeed ?? String(simulation?.playbackSpeed ?? 1.0)
  const qualityPreset = chosenQualityPreset ?? simulation?.qualityPreset ?? ''
  const lastStep = Number(simulation?.lastStep ?? 0)
  const status = simulation?.status
  const running = simulation?.status === 'RUNNING'
  const paused = simulation?.status === 'PAUSED'
  const resumable = ['PAUSED', 'STOPPED'].includes(status)
    || (status === 'FAILED' && lastStep > 0)
  const startable = !simulation
    || status === 'PENDING'
    || (status === 'FAILED' && lastStep === 0)
  const locked = Boolean(simulation) || Boolean(busyAction)
  const cadence = Number(cadenceHz)
  const speed = Number(playbackSpeed)
  const parsedSeed = seed === '' ? null : Number(seed)
  const settingsError = seed !== '' && (!Number.isSafeInteger(parsedSeed) || parsedSeed < 0)
    ? 'Seed must be a non-negative whole number within the safe integer range.'
    : !Number.isFinite(cadence)
      || cadence < SIMULATION_LIMITS.cadenceHz.min
      || cadence > SIMULATION_LIMITS.cadenceHz.max
      ? 'Cadence must be between 0.1 and 10 Hz.'
      : !Number.isFinite(speed)
        || speed < SIMULATION_LIMITS.playbackSpeed.min
        || speed > SIMULATION_LIMITS.playbackSpeed.max
        ? 'Playback speed must be between 0.5 and 60.'
        : ''

  const action = (label, text, Icon, run, variant = 'outline', disabled = false) => (
    <Button type="button" size="sm" variant={variant} disabled={Boolean(busyAction) || disabled} onClick={() => onRun(label, run)}>
      <Icon /> {busyAction === label ? 'Working...' : text}
    </Button>
  )

  return (
    <section className="monitor-card monitor-simulator-card" aria-label="Simulator controls">
      <div className="monitor-section-heading monitor-section-heading-compact">
        <div><span className="monitor-eyebrow">DATA SOURCE</span><h2>Simulator</h2></div>
        {simulation && <StatusBadge status={simulation.status} />}
      </div>
      <div className="monitor-simulator-row">
        <label>
          <span>Simulator scenario</span>
          <select aria-label="Simulation scenario" value={scenarioId} disabled={locked} onChange={(event) => setChosenScenario(event.target.value)}>
            {SCENARIOS.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.label}</option>)}
          </select>
        </label>
        <label>
          <span>Seed</span>
          <input aria-label="Simulation seed" type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" value={seed} disabled={locked} onChange={(event) => setChosenSeed(event.target.value)} />
        </label>
        <label>
          <span>Cadence (Hz)</span>
          <input aria-label="Simulation cadence (Hz)" type="number" min={SIMULATION_LIMITS.cadenceHz.min} max={SIMULATION_LIMITS.cadenceHz.max} step="0.1" value={cadenceHz} disabled={locked} onChange={(event) => setChosenCadence(event.target.value)} />
        </label>
        <label>
          <span>Playback speed</span>
          <input aria-label="Simulation playback speed" type="number" min={SIMULATION_LIMITS.playbackSpeed.min} max={SIMULATION_LIMITS.playbackSpeed.max} step="0.1" value={playbackSpeed} disabled={locked} onChange={(event) => setChosenPlaybackSpeed(event.target.value)} />
        </label>
        <label>
          <span>Quality preset</span>
          <select aria-label="Simulation quality preset" value={qualityPreset} disabled={locked} onChange={(event) => setChosenQualityPreset(event.target.value)}>
            <option value="">Default</option>
            {QUALITY_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
          </select>
        </label>
        <div className="monitor-simulator-actions">
          {startable && action(
            'Start simulator',
            'Start simulator',
            Play,
            () => startSimulation(sessionId, {
              scenarioId,
              seed,
              cadenceHz: cadence,
              playbackSpeed: speed,
              qualityPreset: qualityPreset || undefined,
            }),
            'default',
            Boolean(settingsError),
          )}
          {running && action('Pause simulator', 'Pause simulator', Pause, () => pauseSimulation(sessionId))}
          {resumable && action('Resume simulator', 'Resume simulator', Play, () => resumeSimulation(sessionId), 'default')}
          {(running || paused) && action('Stop simulator', 'Stop simulator', Square, () => stopSimulation(sessionId))}
        </div>
      </div>
      {settingsError && startable && <p className="monitor-simulator-feedback" role="alert">{settingsError}</p>}
      {simulation ? (
        <div className="monitor-simulator-state" role="status">
          <div><span>Last ingested step</span><strong>{Number.isFinite(lastStep) ? lastStep : '—'}</strong></div>
          <div><span>Last backend update</span><strong>{formatUpdatedAt(simulation.updatedAt)}</strong></div>
        </div>
      ) : (
        <p className="monitor-simulator-feedback" role="status">No simulator run has been started for this session.</p>
      )}
      {status === 'COMPLETED' && (
        <p className="monitor-simulator-feedback" role="status">This run is complete. Start a new monitoring session to begin another simulation.</p>
      )}
    </section>
  )
}
