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
import { SCENARIOS } from '../monitoringConfig'

export default function SimulatorControls({ sessionId, simulation, busyAction, onRun }) {
  // null = the user has not chosen yet, so show what the current run uses.
  const [chosenScenario, setChosenScenario] = useState(null)
  const [chosenSeed, setChosenSeed] = useState(null)
  const scenarioId = chosenScenario ?? simulation?.scenarioId ?? 'normal_sleep'
  const seed = chosenSeed ?? String(simulation?.seed ?? 42)
  const running = simulation?.status === 'RUNNING'
  const paused = simulation?.status === 'PAUSED'
  const locked = running || paused || Boolean(busyAction)

  const action = (label, text, Icon, run, variant = 'outline') => (
    <Button type="button" size="sm" variant={variant} disabled={Boolean(busyAction)} onClick={() => onRun(label, run)}>
      <Icon /> {busyAction === label ? 'Working...' : text}
    </Button>
  )

  return (
    <section className="monitor-card monitor-simulator-card" aria-label="Simulator controls">
      <div className="monitor-section-heading monitor-section-heading-compact">
        <div><span className="monitor-eyebrow">DATA SOURCE</span><h2>Simulator</h2></div>
        {simulation && (
          <div className="monitor-sim-meta">
            <StatusBadge status={simulation.status} />
            <span>{simulation.scenarioId}</span>
            <span>step {simulation.lastStep ?? 0}</span>
            <span>gen #{simulation.workerGeneration ?? 0}</span>
          </div>
        )}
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
          <input aria-label="Simulation seed" type="number" value={seed} disabled={locked} onChange={(event) => setChosenSeed(event.target.value)} />
        </label>
        <div className="monitor-simulator-actions">
          {!running && !paused && action('Start simulator', 'Start simulator', Play, () => startSimulation(sessionId, { scenarioId, seed }), 'default')}
          {running && action('Pause simulator', 'Pause simulator', Pause, () => pauseSimulation(sessionId))}
          {paused && action('Resume simulator', 'Resume simulator', Play, () => resumeSimulation(sessionId), 'default')}
          {(running || paused) && action('Stop simulator', 'Stop simulator', Square, () => stopSimulation(sessionId))}
        </div>
      </div>
    </section>
  )
}
