import { useEffect, useMemo, useState } from 'react'
import {
  DEMO_ALERT_QBER,
  securityExplanation,
  securityHeadline,
  type AttackMode,
  type Basis,
  type Photon,
  type SimulationResult
} from './bb84'
import { POLARIZATION_STATES, photonSymbol, type PolarizationId } from './polarization'
import ErrorCorrectionLab from './ErrorCorrectionLab'
import ThreatDetectorLab from './ThreatDetectorLab'
import ValidationLab from './ValidationLab'
import ProjectInfo from './ProjectInfo'
import ColabBridgeLab from './ColabBridgeLab'
import QuantumCircuitExplorer from './QuantumCircuitExplorer'
import IbmHardwareLab from './IbmHardwareLab'

export type LabModuleTab =
  | 'circuit'
  | 'photons'
  | 'distillation'
  | 'telemetry'
  | 'montecarlo'
  | 'reference'
  | 'colab'
  | 'ibm-hardware'
type TableFilter = 'all' | 'errors' | 'key'

interface QuantumStateLabProps {
  result: SimulationResult | null
  photonCount: number
  attackMode: AttackMode
  channelNoiseRate: number
  useFixedSeed: boolean
  seedInput: number
  paused: boolean
  settingsDirty: boolean
  requestedTab?: LabModuleTab
  onTabChange?: (tab: LabModuleTab) => void
  onPhotonCountChange: (n: number) => void
  onAttackModeChange: (m: AttackMode) => void
  onNoiseChange: (r: number) => void
  onUseFixedSeedChange: (v: boolean) => void
  onSeedChange: (s: number) => void
  onToggleEve: () => void
  onSelectScenario?: (mode: AttackMode, noise: number) => void
  onTogglePause: () => void
  onRun: () => void
  onReset: () => void
}

const DIAL_CYCLE_ORDER: PolarizationId[] = ['H', 'V', 'D', 'A']

function describePhotonStory(p: Photon): string {
  const sym = photonSymbol(p.aliceBit, p.aliceBasis)
  if (!p.matched) {
    return `Alice used ${p.aliceBasis}, Bob used ${p.bobBasis} → filters didn't match, so they safely threw it away.`
  }
  if (p.error) {
    const cause = p.eveBasis
      ? `Eve peeked with ${p.eveBasis} and disturbed the state`
      : 'Fiber noise flipped the polarization'
    return `Alice sent ${sym} (bit ${p.aliceBit}, ${p.aliceBasis}). ${cause}, so Bob's matching ${p.bobBasis} filter read ${p.bobBit} → bit error detected!`
  }
  const eveNote = p.eveBasis ? `Eve happened to guess ${p.eveBasis}. ` : ''
  return `Alice sent ${sym} (bit ${p.aliceBit}, ${p.aliceBasis}). ${eveNote}Bob used the matching ${p.bobBasis} filter and got ${p.bobBit} → kept for the secret key.`
}

export default function QuantumStateLab({
  result,
  photonCount,
  attackMode,
  channelNoiseRate,
  useFixedSeed,
  seedInput,
  paused,
  settingsDirty,
  requestedTab,
  onTabChange,
  onPhotonCountChange,
  onAttackModeChange,
  onNoiseChange,
  onUseFixedSeedChange,
  onSeedChange,
  onToggleEve,
  onSelectScenario,
  onTogglePause,
  onRun,
  onReset
}: QuantumStateLabProps) {
  // Interactive single-qubit basis toy
  const [selectedStateId, setSelectedStateId] = useState<PolarizationId>('H')
  const [bobBasis, setBobBasis] = useState<Basis>('+')
  const [trialOutcomes, setTrialOutcomes] = useState<number[]>([])
  const [shotBatchId, setShotBatchId] = useState(0)

  // Channel playback, advanced drawer & inspector
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [selectedPhotonId, setSelectedPhotonId] = useState<number>(1)
  const [activeWaveIdx, setActiveWaveIdx] = useState(0)
  const [internalTab, setInternalTab] = useState<LabModuleTab>(requestedTab ?? 'photons')
  const activeTab: LabModuleTab = requestedTab && onTabChange ? requestedTab : internalTab
  const setActiveTab = (tab: LabModuleTab) => {
    setInternalTab(tab)
    onTabChange?.(tab)
  }
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [showAllRows, setShowAllRows] = useState(false)

  const selectedState = POLARIZATION_STATES.find(s => s.id === selectedStateId)!
  const basisMatches = selectedState.basis === bobBasis
  const eveEnabled = attackMode !== 'none'

  const isCleanScenario = attackMode === 'none' && channelNoiseRate === 0
  const isNoisyScenario = attackMode === 'none' && channelNoiseRate >= 0.05

  // Animate packet pulse across the 12-photon light beam unless paused
  useEffect(() => {
    if (paused || !result) return
    const timer = window.setInterval(() => {
      setActiveWaveIdx(prev => (prev + 1) % Math.min(12, result.photons.length))
    }, 520)
    return () => window.clearInterval(timer)
  }, [paused, result])

  const cycleAliceAngle = () => {
    const idx = DIAL_CYCLE_ORDER.indexOf(selectedStateId)
    const nextId = DIAL_CYCLE_ORDER[(idx + 1) % DIAL_CYCLE_ORDER.length]
    setSelectedStateId(nextId)
    setTrialOutcomes([])
  }

  const runSingleQubitTrial = (shots: number) => {
    const next: number[] = []
    for (let i = 0; i < shots; i++) {
      if (basisMatches) next.push(selectedState.bit)
      else next.push(Math.random() < 0.5 ? 0 : 1)
    }
    setTrialOutcomes(next)
    setShotBatchId(prev => prev + 1)
  }

  const triggerScenario = (mode: AttackMode, noise: number) => {
    if (onSelectScenario) {
      onSelectScenario(mode, noise)
    } else {
      onAttackModeChange(mode)
      onNoiseChange(noise)
      onRun()
    }
  }

  const displayedPhoton = useMemo(() => {
    if (!result) return null
    return result.photons.find(p => p.id === selectedPhotonId) ?? result.photons[0] ?? null
  }, [result, selectedPhotonId])

  const filteredPhotons = useMemo(() => {
    if (!result) return []
    const base = result.photons.filter(p => {
      if (tableFilter === 'errors') return p.error
      if (tableFilter === 'key') return p.matched && !p.error
      return true
    })
    return showAllRows ? base : base.slice(0, 12)
  }, [result, tableFilter, showAllRows])

  const zeroCount = trialOutcomes.filter(b => b === 0).length
  const oneCount = trialOutcomes.length - zeroCount
  const aliceAngleDeg = -((selectedState.radians * 180) / Math.PI)
  const isAlert = result
    ? result.securityStatus === 'DISTURBANCE_DETECTED' || result.qber >= DEMO_ALERT_QBER
    : false

  return (
    <section id="lab" className="qsl-section" aria-label="Interactive Quantum State Laboratory">
      <div className="qsl-inner">
        <header className="qsl-header">
          <p className="qsl-kicker">INTERACTIVE PLAYGROUND // QUANTUM STATE LABORATORY</p>
          <h2 className="qsl-title">Test the physics yourself.</h2>
          <p className="qsl-lead">
            Spin a single photon filter, drop a spy onto a live quantum line, or dive into the
            recorded IBM Quantum hardware run. Every number below is computed live by{' '}
            <code>src/bb84.ts</code> — never hardcoded.
          </p>
        </header>

        {/* PART 1: PLAYFUL OPEN INTERACTIVE POLARIZATION TOY */}
        <div className="qsl-sandbox">
          <div className="qsl-sandbox-left">
            <p className="qsl-eyebrow">01 // SINGLE-PHOTON TOY</p>
            <h3 className="qsl-toy-title">Play with one quantum bit.</h3>
            <p className="qsl-muted">
              Pick an angle for Alice&apos;s filter and Bob&apos;s filter — or click directly on the
              dial — then fire a shot to see when quantum mechanics guarantees a match vs. flips a
              coin.
            </p>

            <div className="qsl-toy-group">
              <span className="qsl-eyebrow">ALICE&apos;S PHOTON ANGLE</span>
              <div className="qsl-pill-group" role="group" aria-label="Select BB84 photon state">
                {POLARIZATION_STATES.map(st => (
                  <button
                    key={st.id}
                    type="button"
                    className={`qsl-pill ${selectedStateId === st.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedStateId(st.id)
                      setTrialOutcomes([])
                    }}
                    aria-pressed={selectedStateId === st.id}
                  >
                    <span className="qsl-pill-sym" aria-hidden="true">
                      {st.symbol}
                    </span>{' '}
                    {st.id} {st.angle} · Bit {st.bit} ({st.basis})
                  </button>
                ))}
              </div>
            </div>

            <div className="qsl-toy-group">
              <span className="qsl-eyebrow">BOB&apos;S FILTER</span>
              <div className="qsl-pill-group" role="group" aria-label="Bob measurement filter">
                <button
                  type="button"
                  className={`qsl-pill ${bobBasis === '+' ? 'active' : ''}`}
                  onClick={() => {
                    setBobBasis('+')
                    setTrialOutcomes([])
                  }}
                  aria-pressed={bobBasis === '+'}
                >
                  + Straight (0° / 90°)
                </button>
                <button
                  type="button"
                  className={`qsl-pill ${bobBasis === '×' ? 'active' : ''}`}
                  onClick={() => {
                    setBobBasis('×')
                    setTrialOutcomes([])
                  }}
                  aria-pressed={bobBasis === '×'}
                >
                  × Diagonal (+45° / −45°)
                </button>
              </div>
            </div>

            <div className="qsl-trial-actions">
              <button
                type="button"
                className="qsl-btn-primary"
                onClick={() => runSingleQubitTrial(1)}
              >
                Fire 1 Shot
              </button>
              <button
                type="button"
                className="qsl-btn-secondary"
                onClick={() => runSingleQubitTrial(20)}
              >
                Fire 20 Shots
              </button>
            </div>

            <div className="qsl-toy-takeaway" aria-live="polite">
              <p className={`qsl-takeaway-line ${basisMatches ? 'is-match' : 'is-mismatch'}`}>
                {basisMatches
                  ? 'Same filter → 100% match every time.'
                  : 'Different filter → pure 50/50 coin flip!'}
              </p>
              <p className="qsl-muted">
                {basisMatches
                  ? `Bob aligns his ${bobBasis} filter with Alice's ${selectedState.angle} photon and always reads bit ${selectedState.bit}.`
                  : `Alice's ${selectedState.angle} photon hits Bob's ${bobBasis} filter at 45°, collapsing randomly to 0 or 1.`}
              </p>

              {trialOutcomes.length > 0 && (
                <div className="qsl-dot-burst-wrap" key={shotBatchId}>
                  <div
                    className="qsl-dot-burst"
                    aria-label={`${trialOutcomes.length} measured shots: ${zeroCount} zeros and ${oneCount} ones`}
                  >
                    {trialOutcomes.map((bit, idx) => (
                      <span
                        key={idx}
                        className={`qsl-burst-dot ${bit === 0 ? 'is-zero' : 'is-one'}`}
                        style={{ animationDelay: `${idx * 18}ms` }}
                        title={`Shot ${idx + 1}: bit ${bit}`}
                      >
                        {bit === 0 ? '●' : '○'}
                      </span>
                    ))}
                  </div>
                  <div className="qsl-shot-summary">
                    <span>
                      <strong className="accent-cyan">● 0s:</strong> {zeroCount}
                    </span>
                    <span>
                      <strong>○ 1s:</strong> {oneCount}
                    </span>
                    <code>{trialOutcomes.join('')}</code>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="qsl-sandbox-right">
            <div className="qsl-reticle-box">
              <button
                type="button"
                className="qsl-dial-btn"
                onClick={cycleAliceAngle}
                aria-label={`Interactive polarization dial. Current state ${selectedState.id} (${selectedState.angle}). Click to cycle Alice's angle.`}
              >
                <svg
                  viewBox="0 0 260 260"
                  className="qsl-reticle-svg"
                  aria-hidden="true"
                >
                  {/* Open scientific reticle rings */}
                  <circle
                    cx="130"
                    cy="130"
                    r="102"
                    fill="none"
                    stroke="#6E655E"
                    strokeOpacity="0.4"
                    strokeDasharray="3 5"
                  />
                  <circle
                    cx="130"
                    cy="130"
                    r="62"
                    fill="none"
                    stroke="#3A3330"
                    strokeOpacity="0.7"
                  />

                  {/* Subtle angle tick labels */}
                  <text x="238" y="134" textAnchor="start" className="qsl-dial-label">
                    0°
                  </text>
                  <text x="130" y="18" textAnchor="middle" className="qsl-dial-label">
                    90°
                  </text>
                  <text x="210" y="54" textAnchor="start" className="qsl-dial-label">
                    +45°
                  </text>
                  <text x="210" y="214" textAnchor="start" className="qsl-dial-label">
                    −45°
                  </text>

                  {/* Bob's analyzer axes (smoothly rotated) */}
                  <g
                    className="qsl-dial-rot"
                    style={{ transform: `rotate(${bobBasis === '×' ? 45 : 0}deg)` }}
                  >
                    <line
                      x1="28"
                      y1="130"
                      x2="232"
                      y2="130"
                      stroke="#A69C93"
                      strokeWidth="1.5"
                      strokeDasharray="5 5"
                      strokeOpacity="0.65"
                    />
                    <line
                      x1="130"
                      y1="28"
                      x2="130"
                      y2="232"
                      stroke="#A69C93"
                      strokeWidth="1.5"
                      strokeDasharray="5 5"
                      strokeOpacity="0.65"
                    />
                  </g>

                  {/* Alice's prepared photon polarization vector (smoothly rotated) */}
                  <g
                    className="qsl-dial-rot"
                    style={{ transform: `rotate(${aliceAngleDeg}deg)` }}
                  >
                    <line
                      x1="44"
                      y1="130"
                      x2="216"
                      y2="130"
                      stroke="#78B7C2"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                    <circle cx="44" cy="130" r="5.5" fill="#78B7C2" />
                    <circle cx="216" cy="130" r="5.5" fill="#78B7C2" />
                  </g>

                  <circle cx="130" cy="130" r="6" fill="#E6DFD5" />
                </svg>
              </button>
              <span className="qsl-dial-caption">
                Click dial to spin Alice&apos;s angle · <strong>{selectedState.id}</strong> (
                {selectedState.angle}) vs Bob <strong>{bobBasis}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* PART 2: 1-CLICK SCENARIO PILLS & COLLAPSIBLE ADVANCED CONTROLS */}
        <div className="qsl-control-deck">
          <div className="qsl-channel-intro">
            <p className="qsl-eyebrow">
              02 // LIVE QUANTUM CHANNEL{result ? ` · RUN #${result.runId}` : ''}
            </p>
            <h3 className="qsl-toy-title">Try a scenario with one click.</h3>
          </div>

          <div className="qsl-scenario-bar" role="group" aria-label="One-click channel scenarios">
            <button
              type="button"
              className={`qsl-scenario-pill ${isCleanScenario ? 'is-clean-active' : ''}`}
              onClick={() => triggerScenario('none', 0)}
              aria-pressed={isCleanScenario}
            >
              Clean Line (No Spy)
            </button>

            <button
              type="button"
              className={`qsl-scenario-pill eve-toggle ${eveEnabled ? 'is-eve-active active' : ''}`}
              onClick={onToggleEve}
              aria-pressed={eveEnabled}
            >
              Add Spy (Eve Listens)
            </button>

            <button
              type="button"
              className={`qsl-scenario-pill ${isNoisyScenario ? 'is-noise-active' : ''}`}
              onClick={() => triggerScenario('none', 0.05)}
              aria-pressed={isNoisyScenario}
            >
              Noisy Fiber (5% Noise)
            </button>

            <span className="qsl-bar-spacer" aria-hidden="true" />

            <button type="button" className="qsl-btn-primary simulate-top" onClick={onRun}>
              Send New Pulses ↻
            </button>

            <button
              type="button"
              className={`qsl-btn-ghost ${showAdvanced ? 'is-open' : ''}`}
              onClick={() => setShowAdvanced(prev => !prev)}
              aria-expanded={showAdvanced}
              aria-controls="qsl-advanced-controls"
            >
              Advanced controls {showAdvanced ? '▴' : '▾'}
            </button>
          </div>

          {showAdvanced && (
            <div id="qsl-advanced-controls" className="qsl-advanced-drawer">
              <div className="qsl-control-row">
                <label className="qsl-field">
                  <span>SIGNALS PREPARED</span>
                  <select
                    value={photonCount}
                    onChange={e => onPhotonCountChange(Number(e.target.value))}
                  >
                    <option value={16}>16 photons (quick inspect)</option>
                    <option value={32}>32 photons</option>
                    <option value={64}>64 photons (balanced)</option>
                    <option value={128}>128 photons (tighter QBER)</option>
                  </select>
                </label>

                <label className="qsl-field">
                  <span>CHANNEL MODE</span>
                  <select
                    value={attackMode}
                    onChange={e => onAttackModeChange(e.target.value as AttackMode)}
                  >
                    <option value="none">Clean Quantum Channel (No Eve)</option>
                    <option value="intercept-resend">
                      Eve: Intercept &amp; Resend (~25% expected QBER)
                    </option>
                    <option value="partial-intercept">
                      Eve: 50% Partial Intercept (~12.5% expected QBER)
                    </option>
                  </select>
                </label>

                <label className="qsl-field">
                  <span>SIMULATED FIBER NOISE</span>
                  <select
                    value={channelNoiseRate}
                    onChange={e => onNoiseChange(Number(e.target.value))}
                  >
                    <option value={0}>0% (ideal noiseless)</option>
                    <option value={0.02}>2% (low optical noise)</option>
                    <option value={0.05}>5% (elevated noise)</option>
                  </select>
                </label>

                <label className="qsl-field">
                  <span>REPRODUCIBILITY</span>
                  <select
                    value={useFixedSeed ? 'seeded' : 'random'}
                    onChange={e => onUseFixedSeedChange(e.target.value === 'seeded')}
                  >
                    <option value="random">Randomized Run</option>
                    <option value="seeded">Deterministic Seed (#{seedInput})</option>
                  </select>
                </label>
              </div>

              <div className="qsl-action-row">
                <button type="button" className="qsl-btn-secondary" onClick={onTogglePause}>
                  {paused ? '▶ Resume Stream' : '⏸ Pause Stream'}
                </button>
                <button type="button" className="qsl-btn-secondary" onClick={onReset}>
                  ✕ Reset
                </button>
                {useFixedSeed && (
                  <label className="qsl-seed-inline">
                    <span>SEED</span>
                    <input
                      type="number"
                      value={seedInput}
                      onChange={e => onSeedChange(Number(e.target.value) || 2026)}
                      aria-label="Deterministic simulation seed"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {settingsDirty && (
            <div className="stale-banner qsl-stale-banner" role="status">
              Settings changed — click <strong>Send New Pulses ↻</strong> to apply to the beam.
            </div>
          )}
        </div>

        {/* PART 3: GIANT OPEN TYPOGRAPHIC VERDICT + OPEN LIGHT-BEAM CHANNEL */}
        {result ? (
          <>
            {/* Giant Open Typographic Verdict & Metrics Strip */}
            <div className="qsl-results-panel" aria-live="polite">
              <div className="qsl-qber-hero">
                <strong className={`qsl-qber-big ${isAlert ? 'is-alert' : 'is-safe'}`}>
                  {result.qber.toFixed(1)}%
                </strong>
                <div className="qsl-verdict-copy">
                  <span className={`qsl-verdict-kicker ${isAlert ? 'is-alert' : 'is-safe'}`}>
                    {securityHeadline(result.securityStatus)}
                  </span>
                  <h3 className="qsl-verdict-headline">
                    {isAlert
                      ? 'Spy alert — error rate spiked above 15%!'
                      : 'Looks safe — errors are below 15%.'}
                  </h3>
                  <p className="qsl-honesty-note">
                    {securityExplanation(result.securityStatus)} In idealized full interception,
                    expected QBER is <strong>25%</strong> (finite runs vary; QBER signals
                    disturbance rather than proving intent).
                  </p>
                </div>
              </div>

              <dl className="qsl-metrics-dl">
                <div>
                  <dd>{result.photons.length}</dd>
                  <dt>sent</dt>
                </div>
                <div>
                  <dd>{result.siftedKey.length}</dd>
                  <dt>matched</dt>
                </div>
                <div>
                  <dd>{result.sampleIndices.length}</dd>
                  <dt>checked</dt>
                </div>
                <div>
                  <dd className={result.errors > 0 ? 'accent-red' : 'accent-cyan'}>
                    {result.errors}
                  </dd>
                  <dt>errors</dt>
                </div>
                <div>
                  <dd className="accent-cyan">{result.remainingAliceKey.length}</dd>
                  <dt>private bits</dt>
                </div>
              </dl>
            </div>

            {/* Open Flowing Light-Beam Channel */}
            <div className="qsl-channel-panel">
              <div className="qsl-beam-endpoints">
                <span className="qsl-endpoint is-alice">ALICE</span>
                {result.eveEnabled ? (
                  <span className="qsl-endpoint is-eve">
                    <i className="qsl-eve-dot" aria-hidden="true" />
                    EVE INTERCEPTING
                  </span>
                ) : (
                  <span className="qsl-endpoint is-clear">DIRECT QUANTUM BEAM</span>
                )}
                <span className="qsl-endpoint is-bob">BOB</span>
              </div>

              <div className="qsl-beam-stage">
                <div
                  className={`qsl-beam-line ${result.eveEnabled ? 'has-eve' : ''}`}
                  aria-hidden="true"
                />
                <div
                  className="qsl-stream-rail"
                  role="group"
                  aria-label="First 12 simulated photons along the quantum beam"
                >
                  {result.photons.slice(0, 12).map((p, idx) => {
                    const isSelected = displayedPhoton?.id === p.id
                    const isPulse = !paused && idx === activeWaveIdx
                    const stateClass = p.error
                      ? 'is-error'
                      : p.matched
                        ? 'is-kept'
                        : 'is-discarded'
                    return (
                      <div key={p.id} className="qsl-photon-slot">
                        <button
                          type="button"
                          className={`qsl-photon-node ${stateClass} ${isSelected ? 'is-selected' : ''} ${isPulse ? 'is-pulse' : ''}`}
                          onClick={() => setSelectedPhotonId(p.id)}
                          aria-pressed={isSelected}
                          aria-label={`Photon #${p.id}: ${p.error ? 'bit error' : p.matched ? `kept bit ${p.bobBit}` : 'discarded mismatch'}`}
                        >
                          <span className="qsl-node-sym">
                            {photonSymbol(p.aliceBit, p.aliceBasis)}
                          </span>
                        </button>
                        <span className="qsl-node-id">#{p.id}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {displayedPhoton && (
                <div className="qsl-photon-inspect" aria-live="polite">
                  <div className="photon-intelligence-title">
                    <h3>Photon #{displayedPhoton.id}</h3>
                    <span
                      className={`qsl-tag ${displayedPhoton.error ? 'is-error' : displayedPhoton.matched ? 'is-kept' : ''}`}
                    >
                      {displayedPhoton.error
                        ? 'BIT ERROR'
                        : displayedPhoton.matched
                          ? 'KEPT FOR KEY'
                          : 'DISCARDED'}
                    </span>
                  </div>
                  <p className="qsl-photon-story">{describePhotonStory(displayedPhoton)}</p>
                </div>
              )}
            </div>

            {/* PART 4: CLEAN BORDERLESS PILL NAVIGATION FOR THE 8 DEEP-DIVE TOOLS */}
            <div className="qsl-modules">
              <p className="qsl-eyebrow">03 // DEEP-DIVE INSTRUMENTS</p>
              <div className="qsl-tab-bar" role="tablist" aria-label="Scientific modules">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'circuit'}
                  className={`qsl-tab ${activeTab === 'circuit' ? 'active' : ''}`}
                  onClick={() => setActiveTab('circuit')}
                >
                  00 // QUANTUM CIRCUIT
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'photons'}
                  className={`qsl-tab ${activeTab === 'photons' ? 'active' : ''}`}
                  onClick={() => setActiveTab('photons')}
                >
                  01 // PHOTON LOG
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'distillation'}
                  className={`qsl-tab ${activeTab === 'distillation' ? 'active' : ''}`}
                  onClick={() => setActiveTab('distillation')}
                >
                  02 // KEY DISTILLATION &amp; AES-GCM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'telemetry'}
                  className={`qsl-tab ${activeTab === 'telemetry' ? 'active' : ''}`}
                  onClick={() => setActiveTab('telemetry')}
                >
                  03 // THREAT LAB (SIMULATED KAGGLE)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'montecarlo'}
                  className={`qsl-tab ${activeTab === 'montecarlo' ? 'active' : ''}`}
                  onClick={() => setActiveTab('montecarlo')}
                >
                  04 // MONTE CARLO (100 TRIALS)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'reference'}
                  className={`qsl-tab ${activeTab === 'reference' ? 'active' : ''}`}
                  onClick={() => setActiveTab('reference')}
                >
                  05 // TECHNICAL NOTES
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'colab'}
                  className={`qsl-tab ${activeTab === 'colab' ? 'active' : ''}`}
                  onClick={() => setActiveTab('colab')}
                >
                  06 // GOOGLE COLAB
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'ibm-hardware'}
                  className={`qsl-tab ${activeTab === 'ibm-hardware' ? 'active' : ''}`}
                  onClick={() => setActiveTab('ibm-hardware')}
                >
                  07 // IBM HARDWARE
                </button>
              </div>

              <div className="qsl-tab-body">
                {activeTab === 'circuit' && <QuantumCircuitExplorer initialEve={eveEnabled} />}
                {activeTab === 'photons' && (
                  <div className="qsl-log-wrap">
                    <div className="qsl-log-controls">
                      <label className="qsl-picker">
                        <span>INSPECT PHOTON:</span>
                        <select
                          id="photon-picker-select"
                          value={displayedPhoton?.id ?? 1}
                          onChange={e => setSelectedPhotonId(Number(e.target.value))}
                        >
                          {result.photons.map(p => (
                            <option key={p.id} value={p.id}>
                              Photon #{p.id} — {p.error ? 'ERROR' : p.matched ? 'KEPT' : 'DISCARDED'}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="qsl-pill-group">
                        <button
                          type="button"
                          className={`qsl-pill ${tableFilter === 'all' ? 'active' : ''}`}
                          onClick={() => setTableFilter('all')}
                        >
                          All ({result.photons.length})
                        </button>
                        <button
                          type="button"
                          className={`qsl-pill ${tableFilter === 'key' ? 'active' : ''}`}
                          onClick={() => setTableFilter('key')}
                        >
                          Kept ({result.photons.filter(p => p.matched && !p.error).length})
                        </button>
                        <button
                          type="button"
                          className={`qsl-pill ${tableFilter === 'errors' ? 'active' : ''}`}
                          onClick={() => setTableFilter('errors')}
                        >
                          Errors ({result.photons.filter(p => p.error).length})
                        </button>
                      </div>
                    </div>

                    <div className="table-wrap">
                      <table className="results">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Alice Bit</th>
                            <th>Alice Basis</th>
                            <th>State</th>
                            <th>Eve</th>
                            <th>Bob Basis</th>
                            <th>Bob Bit</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPhotons.map(p => (
                            <tr
                              key={p.id}
                              className={p.error ? 'row-err' : p.matched ? 'row-kept' : ''}
                              onClick={() => setSelectedPhotonId(p.id)}
                            >
                              <td>#{p.id}</td>
                              <td>{p.aliceBit}</td>
                              <td>{p.aliceBasis === '+' ? 'Z (+)' : 'X (×)'}</td>
                              <td>{photonSymbol(p.aliceBit, p.aliceBasis)}</td>
                              <td>
                                {p.eveBasis
                                  ? `${p.eveBasis === '+' ? 'Z' : 'X'}→${p.eveBit}`
                                  : '—'}
                              </td>
                              <td>{p.bobBasis === '+' ? 'Z (+)' : 'X (×)'}</td>
                              <td>{p.bobBit}</td>
                              <td>{p.error ? 'ERROR' : p.matched ? 'SIFTED' : 'DISCARDED'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {result.photons.length > 12 && (
                      <button
                        type="button"
                        className="qsl-btn-secondary"
                        onClick={() => setShowAllRows(prev => !prev)}
                      >
                        {showAllRows
                          ? 'Show First 12 Rows'
                          : `Show All ${result.photons.length} Photons`}
                      </button>
                    )}
                  </div>
                )}

                {activeTab === 'distillation' && (
                  <ErrorCorrectionLab key={result.runId} result={result} />
                )}
                {activeTab === 'telemetry' && <ThreatDetectorLab />}
                {activeTab === 'montecarlo' && <ValidationLab result={result} />}
                {activeTab === 'reference' && <ProjectInfo />}
                {activeTab === 'colab' && <ColabBridgeLab result={result} />}
                {activeTab === 'ibm-hardware' && <IbmHardwareLab />}
              </div>
            </div>
          </>
        ) : (
          <div className="qsl-empty-state">
            <p>
              Channel reset. Click <strong>Send New Pulses ↻</strong> or pick a scenario above to
              fire a fresh photon beam.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
