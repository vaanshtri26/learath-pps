import { useEffect, useMemo, useState } from 'react'
import {
  securityExplanation,
  securityHeadline,
  type AttackMode,
  type Basis,
  type SimulationResult
} from './bb84'
import { POLARIZATION_STATES, photonSymbol, type PolarizationId } from './polarization'
import ErrorCorrectionLab from './ErrorCorrectionLab'
import ThreatDetectorLab from './ThreatDetectorLab'
import ValidationLab from './ValidationLab'
import ProjectInfo from './ProjectInfo'
import ColabBridgeLab from './ColabBridgeLab'
import QuantumCircuitExplorer from './QuantumCircuitExplorer'

type LabModuleTab = 'circuit' | 'photons' | 'distillation' | 'telemetry' | 'montecarlo' | 'reference' | 'colab'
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
  onPhotonCountChange: (n: number) => void
  onAttackModeChange: (m: AttackMode) => void
  onNoiseChange: (r: number) => void
  onUseFixedSeedChange: (v: boolean) => void
  onSeedChange: (s: number) => void
  onToggleEve: () => void
  onTogglePause: () => void
  onRun: () => void
  onReset: () => void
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
  onPhotonCountChange,
  onAttackModeChange,
  onNoiseChange,
  onUseFixedSeedChange,
  onSeedChange,
  onToggleEve,
  onTogglePause,
  onRun,
  onReset
}: QuantumStateLabProps) {
  // Interactive single-qubit basis sandbox
  const [selectedStateId, setSelectedStateId] = useState<PolarizationId>('H')
  const [bobBasis, setBobBasis] = useState<Basis>('+')
  const [trialOutcomes, setTrialOutcomes] = useState<number[]>([])

  // Channel playback & inspector
  const [selectedPhotonId, setSelectedPhotonId] = useState<number>(1)
  const [activeWaveIdx, setActiveWaveIdx] = useState(0)
  const [activeTab, setActiveTab] = useState<LabModuleTab>('photons')
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [showAllRows, setShowAllRows] = useState(false)

  const selectedState = POLARIZATION_STATES.find(s => s.id === selectedStateId)!
  const basisMatches = selectedState.basis === bobBasis
  const eveEnabled = attackMode !== 'none'

  // Animate packet pulse across the 12-photon channel visualizer unless paused
  useEffect(() => {
    if (paused || !result) return
    const timer = window.setInterval(() => {
      setActiveWaveIdx(prev => (prev + 1) % Math.min(12, result.photons.length))
    }, 520)
    return () => window.clearInterval(timer)
  }, [paused, result])

  const runSingleQubitTrial = (shots: number) => {
    const next: number[] = []
    for (let i = 0; i < shots; i++) {
      if (basisMatches) next.push(selectedState.bit)
      else next.push(Math.random() < 0.5 ? 0 : 1)
    }
    setTrialOutcomes(next)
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

  return (
    <section id="lab" className="qsl-section" aria-label="Interactive Quantum State Laboratory">
      <div className="qsl-inner">
        <header className="qsl-header">
          <p className="qsl-kicker">INTERACTIVE INSTRUMENT // QUANTUM STATE LABORATORY</p>
          <h2 className="qsl-title">Test the physics yourself.</h2>
          <p className="qsl-lead">
            Every readout below is computed live from the simulated BB84 photon sequence in{' '}
            <code>src/bb84.ts</code> — never hardcoded. Experiment with single-qubit measurement
            bases, run full transmissions with or without Eve, and inspect real 8,000-session QKD
            threat telemetry.
          </p>
        </header>

        {/* PART 1: SINGLE-QUBIT POLARIZATION & BASIS ANALYZER */}
        <div className="qsl-sandbox">
          <div className="qsl-sandbox-left">
            <p className="qsl-eyebrow">01 // SINGLE-QUBIT BASIS ANALYZER</p>
            <h3>Prepare a BB84 State &amp; Choose Bob&apos;s Basis</h3>
            <p className="qsl-muted">
              Consistent encoding across the entire simulator: Rectilinear <code>Z (+)</code> uses{' '}
              <code>H=0</code>, <code>V=1</code>; Diagonal <code>X (×)</code> uses{' '}
              <code>+45°=0</code>, <code>−45°=1</code>.
            </p>

            <div className="qsl-state-grid" role="group" aria-label="Select BB84 photon state">
              {POLARIZATION_STATES.map(st => (
                <button
                  key={st.id}
                  type="button"
                  className={`qsl-state-btn ${selectedStateId === st.id ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedStateId(st.id)
                    setTrialOutcomes([])
                  }}
                >
                  <span className="qsl-symbol">{st.symbol}</span>
                  <span>
                    <strong>
                      {st.id} ({st.angle})
                    </strong>
                    <small>
                      {st.basis === '+' ? 'Z (+)' : 'X (×)'} · Bit {st.bit}
                    </small>
                  </span>
                </button>
              ))}
            </div>

            <div className="qsl-basis-row">
              <span className="qsl-eyebrow">BOB&apos;S MEASUREMENT BASIS</span>
              <div className="qsl-pill-group">
                <button
                  type="button"
                  className={`qsl-pill ${bobBasis === '+' ? 'active' : ''}`}
                  onClick={() => {
                    setBobBasis('+')
                    setTrialOutcomes([])
                  }}
                >
                  Z (+) Rectilinear (0° / 90°)
                </button>
                <button
                  type="button"
                  className={`qsl-pill ${bobBasis === '×' ? 'active' : ''}`}
                  onClick={() => {
                    setBobBasis('×')
                    setTrialOutcomes([])
                  }}
                >
                  X (×) Diagonal (+45° / −45°)
                </button>
              </div>
            </div>

            <div className="qsl-trial-actions">
              <button type="button" className="qsl-btn-primary" onClick={() => runSingleQubitTrial(1)}>
                MEASURE 1 PHOTON
              </button>
              <button type="button" className="qsl-btn-secondary" onClick={() => runSingleQubitTrial(20)}>
                MEASURE 20 SHOTS
              </button>
            </div>
          </div>

          <div className="qsl-sandbox-right">
            <div className="qsl-reticle-box">
              <svg viewBox="0 0 220 220" className="qsl-reticle-svg" aria-label="Polarization analyzer reticle">
                <circle cx="110" cy="110" r="88" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 4" />
                <circle cx="110" cy="110" r="52" fill="none" stroke="currentColor" strokeOpacity="0.12" />
                {/* Bob's analyzer axes */}
                <g transform={bobBasis === '×' ? 'rotate(45 110 110)' : undefined} opacity="0.45">
                  <line x1="22" y1="110" x2="198" y2="110" stroke="#e2a856" strokeWidth="1.5" strokeDasharray="4 4" />
                  <line x1="110" y1="22" x2="110" y2="198" stroke="#e2a856" strokeWidth="1.5" strokeDasharray="4 4" />
                </g>
                {/* Alice's prepared photon polarization vector */}
                <g transform={`rotate(${-((selectedState.radians * 180) / Math.PI)} 110 110)`}>
                  <line x1="36" y1="110" x2="184" y2="110" stroke="#8fd3f4" strokeWidth="3.2" strokeLinecap="round" />
                  <circle cx="36" cy="110" r="4.5" fill="#8fd3f4" />
                  <circle cx="184" cy="110" r="4.5" fill="#8fd3f4" />
                </g>
                <circle cx="110" cy="110" r="5" fill="#efe7dc" />
              </svg>

              <div className="qsl-reticle-readout">
                <div className={`qsl-match-badge ${basisMatches ? 'is-match' : 'is-mismatch'}`}>
                  {basisMatches
                    ? `BASES MATCH (${bobBasis === '+' ? 'Z' : 'X'}) — DETERMINISTIC BIT ${selectedState.bit}`
                    : 'BASES MISMATCH — 50% BIT 0 / 50% BIT 1'}
                </div>
                <p className="qsl-muted">
                  {basisMatches
                    ? `Bob aligns his analyzer with Alice's ${selectedState.basis === '+' ? 'Z (+)' : 'X (×)'} basis, recovering bit ${selectedState.bit} with 100% certainty in the ideal noiseless model.`
                    : `Alice's ${selectedState.angle} photon projects equally onto Bob's mutually unbiased ${bobBasis === '+' ? 'Z (+)' : 'X (×)'} axes, producing a random bit.`}
                </p>
                {trialOutcomes.length > 0 && (
                  <div className="qsl-shot-summary">
                    <span>SHOTS: {trialOutcomes.length}</span>
                    <span>BIT 0: {zeroCount}</span>
                    <span>BIT 1: {oneCount}</span>
                    <code>{trialOutcomes.join('')}</code>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* PART 2: FULL BB84 CHANNEL EXPERIMENT CONTROLS */}
        <div className="qsl-control-deck">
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
                <option value="intercept-resend">Eve: Intercept &amp; Resend (~25% expected QBER)</option>
                <option value="partial-intercept">Eve: 50% Partial Intercept (~12.5% expected QBER)</option>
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
                <option value="seeded">Deterministic Seed (#{seedInput})</option>
                <option value="random">Randomized Run</option>
              </select>
            </label>
          </div>

          <div className="qsl-action-row">
            <button type="button" className="qsl-btn-primary simulate-top" onClick={onRun}>
              {result ? '↻ RERUN BB84 EXPERIMENT' : '▶ RUN BB84 EXPERIMENT'}
            </button>
            <button
              type="button"
              className={`qsl-btn-eve eve-toggle ${eveEnabled ? 'active' : ''}`}
              onClick={onToggleEve}
            >
              {eveEnabled ? 'EVE: ACTIVE (INTERCEPT-RESEND)' : 'EVE: OFF (CLEAN CHANNEL)'}
            </button>
            <button type="button" className="qsl-btn-secondary" onClick={onTogglePause}>
              {paused ? '▶ RESUME STREAM' : '⏸ PAUSE STREAM'}
            </button>
            <button type="button" className="qsl-btn-secondary" onClick={onReset}>
              ✕ RESET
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

          {settingsDirty && (
            <div className="stale-banner qsl-stale-banner" role="status">
              Settings changed — previous run preserved below. Click <strong>RERUN BB84 EXPERIMENT</strong> to apply.
            </div>
          )}
        </div>

        {/* LIVE CHANNEL TRANSMISSION VISUALIZER + REAL RESULTS PANEL */}
        {result ? (
          <>
            <div className="qsl-live-grid">
              {/* Animated 12-Photon Channel Stream */}
              <div className="qsl-channel-panel">
                <div className="qsl-panel-head">
                  <div>
                    <p className="qsl-eyebrow">SIMULATED QUANTUM CHANNEL · RUN #{result.runId}</p>
                    <h3>Alice → {result.eveEnabled ? 'Eve (Intercept) → ' : ''}Bob Transmission Stream</h3>
                  </div>
                  <span className={`qsl-status-pill ${result.securityStatus === 'DISTURBANCE_DETECTED' ? 'is-alert' : 'is-safe'}`}>
                    {securityHeadline(result.securityStatus)}
                  </span>
                </div>

                <div className="qsl-stream-rail" role="list" aria-label="First 12 simulated photons">
                  {result.photons.slice(0, 12).map((p, idx) => {
                    const isSelected = displayedPhoton?.id === p.id
                    const isPulse = !paused && idx === activeWaveIdx
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="listitem"
                        className={`qsl-photon-node ${p.error ? 'is-error' : p.matched ? 'is-kept' : 'is-discarded'} ${isSelected ? 'is-selected' : ''} ${isPulse ? 'is-pulse' : ''}`}
                        onClick={() => setSelectedPhotonId(p.id)}
                      >
                        <span className="qsl-node-id">#{p.id}</span>
                        <span className="qsl-node-sym">{photonSymbol(p.aliceBit, p.aliceBasis)}</span>
                        <span className="qsl-node-meta">
                          A:{p.aliceBasis === '+' ? 'Z' : 'X'} · B:{p.bobBasis === '+' ? 'Z' : 'X'}
                        </span>
                        <span className="qsl-node-tag">
                          {p.error ? 'ERR' : p.matched ? `KEY ${p.bobBit}` : 'DROP'}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {displayedPhoton && (
                  <div className="qsl-photon-inspect">
                    <div className="photon-intelligence-title">
                      <h3>Photon #{displayedPhoton.id}</h3>
                      <span className={`qsl-tag ${displayedPhoton.error ? 'is-error' : displayedPhoton.matched ? 'is-kept' : ''}`}>
                        {displayedPhoton.error
                          ? 'MATCHED BASIS · BIT ERROR'
                          : displayedPhoton.matched
                            ? 'MATCHED BASIS · RETAINED'
                            : 'MISMATCHED BASIS · DISCARDED'}
                      </span>
                    </div>
                    <div className="qsl-inspect-steps">
                      <div>
                        <span>1. ALICE PREPARED</span>
                        <strong>
                          Bit {displayedPhoton.aliceBit} · {displayedPhoton.aliceBasis === '+' ? 'Z (+)' : 'X (×)'} ·{' '}
                          {photonSymbol(displayedPhoton.aliceBit, displayedPhoton.aliceBasis)}
                        </strong>
                      </div>
                      <div>
                        <span>2. EVE INTERCEPTION</span>
                        <strong>
                          {displayedPhoton.eveBasis
                            ? `Measured in ${displayedPhoton.eveBasis === '+' ? 'Z (+)' : 'X (×)'} → bit ${displayedPhoton.eveBit}`
                            : 'None (direct optical path)'}
                        </strong>
                      </div>
                      <div>
                        <span>3. BOB MEASURED</span>
                        <strong>
                          Basis {displayedPhoton.bobBasis === '+' ? 'Z (+)' : 'X (×)'} → Bit {displayedPhoton.bobBit}
                        </strong>
                      </div>
                      <div>
                        <span>4. SIFTING OUTCOME</span>
                        <strong>
                          {displayedPhoton.matched
                            ? displayedPhoton.error
                              ? 'Bases matched, but bit flipped!'
                              : 'Bases matched — bit kept in sifted key'
                            : 'Bases differed — discarded publicly'}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Real Computed Results Panel */}
              <div className="qsl-results-panel">
                <p className="qsl-eyebrow">
                  LIVE SIMULATION METRICS · {result.seedUsed !== null ? `SEED #${result.seedUsed}` : 'RANDOMIZED'}
                </p>
                <div className="qsl-qber-hero">
                  <span>OBSERVED SAMPLE QBER</span>
                  <strong className={result.qber >= 11 ? 'is-alert' : 'is-safe'}>
                    {result.qber.toFixed(1)}%
                  </strong>
                </div>

                <dl className="qsl-metrics-dl">
                  <div>
                    <dt>Signals Prepared</dt>
                    <dd>{result.photons.length}</dd>
                  </div>
                  <div>
                    <dt>Detections</dt>
                    <dd>{result.detectedPhotons}</dd>
                  </div>
                  <div>
                    <dt>Matching Bases</dt>
                    <dd>{result.siftedKey.length}</dd>
                  </div>
                  <div>
                    <dt>Discarded Events</dt>
                    <dd>{result.photons.length - result.siftedKey.length}</dd>
                  </div>
                  <div>
                    <dt>Sifted-Key Length</dt>
                    <dd>{result.siftedKey.length} bits</dd>
                  </div>
                  <div>
                    <dt>Disclosed Sample Size</dt>
                    <dd>{result.sampleIndices.length} bits</dd>
                  </div>
                  <div>
                    <dt>Errors in Sample</dt>
                    <dd>{result.sampleErrors}</dd>
                  </div>
                  <div>
                    <dt>Retained Private Bits</dt>
                    <dd>{result.remainingAliceKey.length} bits</dd>
                  </div>
                  <div>
                    <dt>Session Status</dt>
                    <dd>{result.securityStatus === 'DISTURBANCE_DETECTED' ? 'ABORTED (HIGH QBER)' : 'KEY CANDIDATE READY'}</dd>
                  </div>
                </dl>

                <p className="qsl-honesty-note">
                  {securityExplanation(result.securityStatus)} Note: In the idealized random-basis intercept-and-resend model,
                  expected QBER is <strong>25%</strong>, though finite runs vary. QBER signals disturbance
                  rather than proving an attacker, and 25% is not a universal real-world threshold.
                </p>
              </div>
            </div>

            {/* DEEP-DIVE INSTRUMENT TABS */}
            <div className="qsl-modules">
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
                  03 // THREAT TELEMETRY (8,000 ROWS)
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
                              <td>{p.eveBasis ? `${p.eveBasis === '+' ? 'Z' : 'X'}→${p.eveBit}` : '—'}</td>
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
                        {showAllRows ? 'SHOW FIRST 12 ROWS' : `SHOW ALL ${result.photons.length} PHOTONS`}
                      </button>
                    )}
                  </div>
                )}

                {activeTab === 'distillation' && <ErrorCorrectionLab result={result} />}
                {activeTab === 'telemetry' && <ThreatDetectorLab />}
                {activeTab === 'montecarlo' && <ValidationLab result={result} />}
                {activeTab === 'reference' && <ProjectInfo />}
                {activeTab === 'colab' && <ColabBridgeLab result={result} />}
              </div>
            </div>
          </>
        ) : (
          <div className="qsl-empty-state">
            <p>Channel reset. Click <strong>RUN BB84 EXPERIMENT</strong> above to generate a fresh photon transmission.</p>
          </div>
        )}
      </div>
    </section>
  )
}
