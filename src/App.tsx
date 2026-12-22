import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import './App.css'
import {
  securityExplanation,
  securityHeadline,
  simulateBB84,
  type AttackMode,
  type SimulationResult
} from './bb84'
import { POLARIZATION_STATES, photonSymbol, type PolarizationId } from './polarization'
import { QKD_MODEL_DATA } from './threatClassifier'
import {
  BackgroundGridField,
  SteppedWaveform,
  TelemetryMarquee,
  type ThemeMode
} from './DiagnosticWidgets'
import PhotonCore from './PhotonCore'
import MeasurementLab from './MeasurementLab'
import KeyGenerationLab from './KeyGenerationLab'
import ErrorCorrectionLab from './ErrorCorrectionLab'
import ProtocolExplorer from './ProtocolExplorer'
import ProjectInfo from './ProjectInfo'
import ValidationLab from './ValidationLab'
import ThreatDetectorLab from './ThreatDetectorLab'

const QuantumScene3D = lazy(() => import('./QuantumScene3D'))

type Workspace = 'dashboard' | 'simulation' | 'network' | 'photons' | 'analytics' | 'labs'
type LabSubTab = 'polarization' | 'key-pipeline' | 'validation' | 'guide'
type TableFilter = 'all' | 'errors' | 'key'

const NAV_ITEMS: { id: Workspace; label: string; icon: string; detail: string }[] = [
  { id: 'dashboard', label: 'Overview', icon: '⌂', detail: 'Story & guided tour' },
  { id: 'simulation', label: 'BB84 Simulation', icon: '◈', detail: 'Configure & run' },
  { id: 'network', label: '3D Network', icon: '◎', detail: 'Interactive channel' },
  { id: 'photons', label: 'Photon Inspector', icon: '✧', detail: 'Trace photon states' },
  { id: 'analytics', label: 'Threat Intelligence', icon: '▥', detail: 'Real Kaggle dataset' },
  { id: 'labs', label: 'Quantum Labs', icon: '⚗', detail: 'Hands-on experiments' }
]

const GUIDED_TOUR_STEPS = [
  {
    title: '1. Alice prepares polarized photons',
    body: 'Alice picks random 0/1 bits and encodes each photon with a rectilinear (+) or diagonal (×) polarization filter—like vertical vs. diagonal sunglasses.',
    actionLabel: 'Open BB84 Simulation →',
    target: 'simulation' as Workspace
  },
  {
    title: '2. Eve disturbs the channel',
    body: 'If Eve intercepts and resends photons, she guesses the wrong filter ~50% of the time, introducing ~25% errors (QBER) among Alice and Bob’s matching-basis bits.',
    actionLabel: 'Inspect 3D Channel →',
    target: 'network' as Workspace
  },
  {
    title: '3. Extract a key & test AES-GCM',
    body: 'Alice and Bob sacrifice 25% of sifted bits publicly to estimate QBER, discard those revealed bits, reconcile remaining bits via Cascade parity checks, compress via Toeplitz hash, and test Web Crypto AES-GCM.',
    actionLabel: 'Open Key Extraction Lab →',
    target: 'labs' as Workspace
  },
  {
    title: '4. Catch attacks that QBER misses',
    body: 'On the supplied 8,000-row Kaggle dataset, a QBER ≥ 15% rule catches only 57.0% of attacks (missing PNS, RNG bias, and Detector Blinding). Our 5-feature Gaussian Naive Bayes model catches 99.3% on held-out test rows.',
    actionLabel: 'Open Threat Intelligence Lab →',
    target: 'analytics' as Workspace
  }
]

const ATTACK_MODE_LABELS: Record<AttackMode, string> = {
  none: 'Clean Channel (No Eve)',
  'intercept-resend': 'Eve: Intercept-and-Resend (BB84)',
  pns: 'Illustrative Toy: PNS (Low QBER)',
  'rng-bias': 'Illustrative Toy: Biased RNG',
  'detector-blinding': 'Illustrative Toy: Detector Blinding'
}

function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('qshield-theme')
      return saved === 'light' ? 'light' : 'dark'
    } catch {
      return 'dark'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem('qshield-theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  const toggleTheme = () => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))

  const [photonCount, setPhotonCount] = useState(64)
  const [attackMode, setAttackMode] = useState<AttackMode>('none')
  const [channelNoiseRate, setChannelNoiseRate] = useState(0)
  const [useWebCrypto, setUseWebCrypto] = useState(true)

  const [result, setResult] = useState<SimulationResult | null>(null)
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [animationKey, setAnimationKey] = useState(0)
  const [selectedBB84PhotonId, setSelectedBB84PhotonId] = useState<number | null>(null)
  const [photonPickerId, setPhotonPickerId] = useState<number | null>(null)
  const [selectedPhoton, setSelectedPhoton] = useState<PolarizationId>('H')
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace>('dashboard')
  const [activeLabTab, setActiveLabTab] = useState<LabSubTab>('polarization')
  const [tableFilter, setTableFilter] = useState<TableFilter>('all')
  const [showAllPhotons, setShowAllPhotons] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState(0)

  const eveEnabled = attackMode !== 'none'
  const selectedBB84Photon = result?.photons.find(photon => photon.id === selectedBB84PhotonId) ?? null
  const selectedState = POLARIZATION_STATES.find(state => state.id === selectedPhoton)!

  const runSimulation = (overrideAttack?: AttackMode) => {
    const effectiveAttack = overrideAttack ?? attackMode
    const nextResult = simulateBB84({
      count: photonCount,
      eveEnabled: effectiveAttack !== 'none',
      attackMode: effectiveAttack,
      channelNoiseRate,
      useWebCrypto
    })
    setResult(nextResult)
    setSettingsDirty(false)
    setSelectedBB84PhotonId(nextResult.photons[0]?.id ?? null)
    setPhotonPickerId(nextResult.photons[0]?.id ?? null)
    setAnimationKey(previous => previous + 1)
  }

  const toggleEve = () => {
    const nextMode: AttackMode = attackMode === 'none' ? 'intercept-resend' : 'none'
    setAttackMode(nextMode)
    if (result) setSettingsDirty(true)
  }

  const handleAttackChange = (mode: AttackMode) => {
    setAttackMode(mode)
    if (result) setSettingsDirty(true)
  }

  const handlePhotonSelect = (id: number | null) => {
    setSelectedBB84PhotonId(id)
    if (id !== null) setPhotonPickerId(id)
  }

  const navigate = (workspace: Workspace, labTab?: LabSubTab) => {
    setActiveWorkspace(workspace)
    if (labTab) setActiveLabTab(labTab)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filteredPhotons = useMemo(() => {
    if (!result) return []
    const base = result.photons.filter(p => {
      if (tableFilter === 'errors') return p.error
      if (tableFilter === 'key') return p.matched && !p.error
      return true
    })
    return showAllPhotons ? base : base.slice(0, 12)
  }, [result, tableFilter, showAllPhotons])

  const dsMetrics = QKD_MODEL_DATA.metrics
  const dsProfile = QKD_MODEL_DATA.profile

  return (
    <div className="app qshield-app">
      <BackgroundGridField theme={theme} />
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">Q</div>
          <div>
            <strong>Q-SHIELD</strong>
            <span>BB84 QKD &amp; TELEMETRY</span>
          </div>
        </div>

        <div className="sidebar-caption">WORKSPACES</div>
        <nav className="workspace-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeWorkspace === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id)}
              aria-current={activeWorkspace === item.id ? 'page' : undefined}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-copy">
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </span>
              {activeWorkspace === item.id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <span className={`system-indicator ${result ? 'running' : ''}`} />
          <div>
            <strong>{result ? `RUN #${result.runId} COMPLETE` : 'READY TO SIMULATE'}</strong>
            <small>{eveEnabled ? ATTACK_MODE_LABELS[attackMode] : 'Clean channel configured'}</small>
          </div>
        </div>
      </aside>

      <div className="app-main-shell">
        <header className="topbar">
          <div className="topbar-title">
            <span>Q-SHIELD</span>
            <b>//</b>
            <strong>{NAV_ITEMS.find(item => item.id === activeWorkspace)?.label}</strong>
          </div>
          <div className="topbar-right">
            <div className="topbar-status">
              <span className="status-pulse" />
              <span>CHANNEL</span>
              <i />
              <em className={eveEnabled ? 'eve-status' : ''}>
                {eveEnabled ? ATTACK_MODE_LABELS[attackMode].toUpperCase() : 'STATUS // NOMINAL'}
              </em>
            </div>
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'Paper Stone light' : 'Phosphor Charcoal dark'} theme`}
            >
              {theme === 'dark' ? 'PAPER // LIGHT' : 'PHOSPHOR // DARK'}
            </button>
          </div>
        </header>

        <main className="main workspace-main">
          {activeWorkspace === 'dashboard' && (
            <div className="workspace-page dashboard-page">
              {/* ACT 1: BOLD EDITORIAL HERO + INTERACTIVE PARTICLE PHOTON CORE */}
              <section className="dashboard-hero">
                <div className="dashboard-hero-copy">
                  <p className="tag">Q-SHIELD · EDUCATIONAL BB84 &amp; QKD TELEMETRY</p>
                  <h1>
                    Quantum physics exposes eavesdroppers.<br />
                    <span>Telemetry catches the quiet ones.</span>
                  </h1>
                  <p>
                    Q-SHIELD is an interactive BB84 quantum key distribution simulator paired with a real
                    8,000-session QKD attack dataset. Follow one photon from Alice to Bob, watch Eve disturb
                    polarization states, and see why multi-metric telemetry beats a QBER-only alarm.
                  </p>
                  <div className="dashboard-actions">
                    <button type="button" className="primary-action" onClick={() => navigate('simulation')}>
                      EXPLORE THE SIMULATION <span>→</span>
                    </button>
                    <button type="button" className="secondary-action" onClick={() => navigate('analytics')}>
                      INSPECT REAL DATASET
                    </button>
                    <button type="button" className="secondary-action" onClick={() => setTourOpen(open => !open)}>
                      {tourOpen ? 'HIDE 30-SEC TOUR' : '30-SEC GUIDED TOUR'}
                    </button>
                  </div>
                </div>

                <PhotonCore eveActive={eveEnabled} theme={theme} />
              </section>

              <SteppedWaveform result={result} />

              {tourOpen && (
                <section className="guided-tour-panel" aria-label="Beginner guided tour">
                  <div className="guided-tour-header">
                    <div>
                      <span className="tag">30-SECOND GUIDED TOUR · STEP {tourStep + 1} OF {GUIDED_TOUR_STEPS.length}</span>
                      <h3>{GUIDED_TOUR_STEPS[tourStep].title}</h3>
                    </div>
                    <div className="guided-tour-dots">
                      {GUIDED_TOUR_STEPS.map((step, idx) => (
                        <button
                          key={step.title}
                          type="button"
                          className={idx === tourStep ? 'active' : ''}
                          onClick={() => setTourStep(idx)}
                          aria-label={`Tour step ${idx + 1}`}
                        />
                      ))}
                    </div>
                  </div>
                  <p>{GUIDED_TOUR_STEPS[tourStep].body}</p>
                  <div className="guided-tour-actions">
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={tourStep === 0}
                      onClick={() => setTourStep(s => s - 1)}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="primary-action"
                      onClick={() => {
                        const target = GUIDED_TOUR_STEPS[tourStep].target
                        navigate(target, target === 'labs' ? 'key-pipeline' : undefined)
                      }}
                    >
                      {GUIDED_TOUR_STEPS[tourStep].actionLabel}
                    </button>
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={tourStep === GUIDED_TOUR_STEPS.length - 1}
                      onClick={() => setTourStep(s => s + 1)}
                    >
                      Next Tip
                    </button>
                  </div>
                </section>
              )}

              {/* ACT 2: WARM-IVORY EDITORIAL BREAK — PLAIN-ENGLISH STORY */}
              <section className="story-ivory-band" aria-label="How BB84 works in plain English">
                <div className="story-band-header">
                  <span className="ivory-eyebrow">01 / HOW IT WORKS — ZERO JARGON</span>
                  <h2>Four steps from single photons to a shared secret key.</h2>
                  <p>
                    Think of photon polarization like sunglasses filters oriented either upright (<code>+</code>)
                    or tilted at 45° (<code>×</code>). Measuring with the wrong filter scrambles the answer.
                  </p>
                </div>

                <div className="story-steps-grid">
                  <article className="story-step-card">
                    <span className="story-step-num">01</span>
                    <h3>Alice &amp; Bob</h3>
                    <p>Alice encodes random 0/1 bits into <code>↔ ↕ ↗ ↘</code> photons; Bob picks random filters to measure them.</p>
                  </article>
                  <article className="story-step-card">
                    <span className="story-step-num">02</span>
                    <h3>Basis Sifting</h3>
                    <p>They compare filter choices publicly (never the bits) and keep only positions where filters matched.</p>
                  </article>
                  <article className="story-step-card">
                    <span className="story-step-num">03</span>
                    <h3>Eve &amp; QBER</h3>
                    <p>If Eve intercepts photons, wrong-filter guesses leave ~25% mismatches (Quantum Bit Error Rate).</p>
                  </article>
                  <article className="story-step-card">
                    <span className="story-step-num">04</span>
                    <h3>Key Extraction</h3>
                    <p>Revealed check bits are discarded, errors reconciled via parity checks, and keys compressed via Toeplitz hash.</p>
                  </article>
                </div>
              </section>

              {/* ACT 3: BURGUNDY DIAGNOSTIC PANEL — REAL DATASET EVIDENCE */}
              <section className="story-diagnostic-band" aria-label="Real dataset telemetry proof">
                <div className="story-diagnostic-copy">
                  <span className="tag">02 / BEYOND QBER · SUPPLIED KAGGLE DATASET PROOF</span>
                  <h2>QBER alone misses {(100 - dsMetrics.binary.qberOnlyRule.detectionRate * 100).toFixed(1)}% of attacks in the dataset.</h2>
                  <p>
                    On <strong>{dsProfile.rows.toLocaleString()}</strong> real QKD sessions (8 classes × 1,000),
                    stealth attacks like <strong>Photon Number Splitting</strong>, <strong>Weak RNG</strong>, and{' '}
                    <strong>Detector Blinding</strong> keep QBER near 2%. A Gaussian Naive Bayes model trained on
                    5 telemetry features lifts held-out attack detection from{' '}
                    <strong>{(dsMetrics.binary.qberOnlyRule.detectionRate * 100).toFixed(1)}%</strong> to{' '}
                    <strong>{(dsMetrics.binary.naiveBayes.detectionRate * 100).toFixed(1)}%</strong>{' '}
                    (with {(dsMetrics.binary.naiveBayes.falsePositiveRate * 100).toFixed(1)}% false positives on normal traffic).
                  </p>
                  <div className="dashboard-actions">
                    <button type="button" className="primary-action" onClick={() => navigate('analytics')}>
                      OPEN THREAT INTELLIGENCE LAB <span>→</span>
                    </button>
                    <button type="button" className="secondary-action" onClick={() => navigate('network')}>
                      OPEN 3D CHANNEL
                    </button>
                    <button type="button" className="secondary-action" onClick={() => navigate('labs', 'key-pipeline')}>
                      KEY EXTRACTION &amp; AES-GCM
                    </button>
                  </div>
                </div>

                <div className="diagnostic-readout-stack">
                  <div className="diagnostic-readout">
                    <span>SUPPLIED DATASET</span>
                    <strong>{dsProfile.rows.toLocaleString()} rows</strong>
                    <small>8 classes · 0 missing · 0 duplicates</small>
                  </div>
                  <div className="diagnostic-readout">
                    <span>HELD-OUT 8-CLASS ACCURACY</span>
                    <strong className="accent-cyan">{(dsMetrics.accuracy * 100).toFixed(2)}%</strong>
                    <small>{dsMetrics.correct} / {QKD_MODEL_DATA.model.testRows} unseen test rows</small>
                  </div>
                  <div className="diagnostic-readout">
                    <span>LATEST SIMULATION RUN</span>
                    <strong>{result ? `${result.qber.toFixed(1)}% QBER` : 'Not run yet'}</strong>
                    <small>{result ? `${result.siftedPhotons} sifted bits from ${result.photons.length} photons` : 'Click Explore the Simulation to start'}</small>
                  </div>
                </div>
              </section>

              <p className="educational-note">
                Q-SHIELD is an educational software simulator and dataset-analysis demonstrator. It does not perform
                physical quantum transmission or provide formal production cryptographic security.
              </p>
            </div>
          )}

          {activeWorkspace === 'simulation' && (
            <div className="workspace-page">
              <div className="page-heading">
                <p className="tag">WORKSPACE / 01</p>
                <h1>BB84 Simulation</h1>
                <p>Configure photon batch size, channel noise, and threat mode, then initialize transmission.</p>
              </div>

              <div className="simulation-layout">
                <div className="simulation-control-column">
                  <section className="command-control-panel workspace-panel">
                    <div className="command-panel-heading">
                      <p className="tag">PROTOCOL CONTROL</p>
                      <h2>BB84 Channel Configurator</h2>
                      <p>Standard BB84 modes model exact polarization math; stealth modes are illustrative toy models.</p>
                    </div>

                    <div className="sim-config-grid">
                      <label>
                        <span>Photon Batch Size</span>
                        <select
                          value={photonCount}
                          onChange={e => {
                            setPhotonCount(Number(e.target.value))
                            if (result) setSettingsDirty(true)
                          }}
                        >
                          <option value={32}>32 photons (quick demo)</option>
                          <option value={64}>64 photons (recommended)</option>
                          <option value={128}>128 photons (stable QBER)</option>
                          <option value={256}>256 photons (tight variance)</option>
                        </select>
                      </label>

                      <label>
                        <span>Channel / Attack Mode</span>
                        <select
                          value={attackMode}
                          onChange={e => handleAttackChange(e.target.value as AttackMode)}
                        >
                          <option value="none">Clean Channel (No Eve)</option>
                          <option value="intercept-resend">Eve: Intercept-Resend (BB84 ~25% QBER)</option>
                          <option value="pns">Illustrative Toy: PNS (Low QBER)</option>
                          <option value="rng-bias">Illustrative Toy: Biased RNG</option>
                          <option value="detector-blinding">Illustrative Toy: Detector Blinding</option>
                        </select>
                      </label>

                      <label>
                        <span>Simulated Fiber Noise</span>
                        <select
                          value={channelNoiseRate}
                          onChange={e => {
                            setChannelNoiseRate(Number(e.target.value))
                            if (result) setSettingsDirty(true)
                          }}
                        >
                          <option value={0}>0% (ideal noiseless)</option>
                          <option value={0.02}>2% (typical fiber)</option>
                          <option value={0.05}>5% (noisy fiber)</option>
                        </select>
                      </label>

                      <label>
                        <span>Bit Randomness</span>
                        <select
                          value={useWebCrypto ? 'crypto' : 'math'}
                          onChange={e => {
                            setUseWebCrypto(e.target.value === 'crypto')
                            if (result) setSettingsDirty(true)
                          }}
                        >
                          <option value="crypto">Web Crypto CSPRNG</option>
                          <option value="math">Math.random() PRNG</option>
                        </select>
                      </label>
                    </div>

                    <div className="transmission-stage">
                      <section
                        className={`network ${result ? 'transmitting' : ''} ${eveEnabled ? 'has-eve' : ''}`}
                        key={animationKey}
                      >
                        <div className="participant">
                          <div className="avatar">A</div>
                          <h3>Alice</h3>
                          <p>Sender</p>
                        </div>

                        <div className="channel">
                          <div className="channel-line">
                            <span className="travelling-photon">
                              {result
                                ? photonSymbol(result.photons[0].aliceBit, result.photons[0].aliceBasis)
                                : '✦'}
                            </span>
                          </div>

                          {eveEnabled && (
                            <div className="eve-interceptor">
                              <div className="eve-circle">E</div>
                              <span>{attackMode === 'intercept-resend' ? 'EVE INTERCEPTING' : 'TOY ATTACK'}</span>
                            </div>
                          )}

                          <span className="channel-label">QUANTUM CHANNEL</span>
                        </div>

                        <div className="participant">
                          <div className="avatar bob">B</div>
                          <h3>Bob</h3>
                          <p>Receiver</p>
                        </div>
                      </section>

                      <button type="button" className="simulate simulate-top" onClick={() => runSimulation()}>
                        {result ? '↻ RE-RUN BB84 SIMULATION →' : '⚛ INITIALIZE BB84 SIMULATION →'}
                      </button>

                      {settingsDirty && result && (
                        <p className="stale-banner" role="status">
                          Settings changed — click <strong>Re-run BB84 Simulation</strong> to update results below. Previous run preserved.
                        </p>
                      )}
                    </div>

                    <section className="eve-panel">
                      <div>
                        <h3>Quick Eve Toggle (Intercept-and-Resend)</h3>
                        <p>Switches Eve ON/OFF while keeping your previous results visible until you re-run.</p>
                      </div>
                      <button
                        type="button"
                        className={`eve-toggle ${eveEnabled ? 'active' : ''}`}
                        onClick={toggleEve}
                        aria-pressed={eveEnabled}
                      >
                        {eveEnabled ? 'EVE: ON' : 'EVE: OFF'}
                      </button>
                    </section>
                  </section>
                </div>

                <div className="simulation-info-card">
                  <p className="tag">HOW TO READ THIS RUN</p>
                  <h3>4 Steps of BB84</h3>
                  <ol>
                    <li>
                      <b>1. Alice prepares</b>
                      <span>Encodes random 0/1 bits using rectilinear (+) or diagonal (×) polarization.</span>
                    </li>
                    <li>
                      <b>2. Bob measures</b>
                      <span>Picks a random basis per photon; wrong choices yield random 50/50 bits.</span>
                    </li>
                    <li>
                      <b>3. Basis sifting</b>
                      <span>They announce bases publicly and keep only matching-basis positions.</span>
                    </li>
                    <li>
                      <b>4. Sample QBER check</b>
                      <span>25% of sifted bits are compared publicly and discarded; remaining bits go to Key Extraction.</span>
                    </li>
                  </ol>
                  {result && (
                    <div className="quick-jump-actions">
                      <button type="button" className="secondary-action" onClick={() => navigate('labs', 'key-pipeline')}>
                        Open Key Extraction &amp; AES-GCM →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <section className="attack-visualization">
                <div className="lab-heading">
                  <p className="tag">SIMULATED CHANNEL OUTPUT</p>
                  <h2>Transmission Summary &amp; QBER Monitor</h2>
                  <p>Distinguishes Eve’s incompatible-basis guesses from actual observed bit errors on sifted bits.</p>
                </div>

                {!result ? (
                  <div className="monitor-empty">
                    <span>◉</span>
                    <p>Click <strong>Initialize BB84 Simulation</strong> above to transmit photons.</p>
                  </div>
                ) : (
                  <>
                    <div className="attack-stat-grid">
                      <div className="attack-stat">
                        <p>PHOTONS SENT / DETECTED</p>
                        <h3>{result.photons.length} / {result.detectedPhotons}</h3>
                        <small>Detection rate: {(result.signalDetectionRate * 100).toFixed(1)}%</small>
                      </div>
                      <div className="attack-stat">
                        <p>SIFTED KEY BITS</p>
                        <h3>{result.siftedPhotons}</h3>
                        <small>{result.sampleIndices.length} sampled · {result.remainingAliceKey.length} private kept</small>
                      </div>
                      <div className="attack-stat">
                        <p>EVE INCOMPATIBLE BASES</p>
                        <h3>{result.disturbedPhotons}</h3>
                        <small>Photons where Eve guessed wrong basis</small>
                      </div>
                      <div className="attack-stat">
                        <p>OBSERVED SIFTED ERRORS</p>
                        <h3>{result.errors}</h3>
                        <small>Public sample errors: {result.sampleErrors} / {result.sampleIndices.length} ({result.sampleQber.toFixed(1)}%)</small>
                      </div>
                    </div>

                    <div className="qber-monitor">
                      <div className="qber-heading">
                        <div>
                          <p className="tag">SECURITY METRIC (SIMULATED)</p>
                          <h3>Quantum Bit Error Rate (QBER)</h3>
                        </div>
                        <strong>{result.qber.toFixed(1)}%</strong>
                      </div>

                      <div className="qber-track">
                        <div
                          className={`qber-fill ${result.qber >= 15 ? 'qber-danger' : ''}`}
                          style={{ width: `${Math.min(result.qber, 100)}%` }}
                        />
                      </div>

                      <div className="qber-details">
                        <span>0% (Clean)</span>
                        <span>15% Demo Alert Threshold</span>
                        <span>25% Ideal Eve Expected</span>
                      </div>

                      <p className="qber-explanation">
                        Full sifted QBER = ({result.errors} ÷ {result.siftedPhotons}) × 100 = {result.qber.toFixed(1)}% ·
                        25% public sample QBER = {result.sampleQber.toFixed(1)}% (finite samples fluctuate).
                      </p>
                    </div>

                    <div
                      className={`security-alert ${
                        result.securityStatus === 'DISTURBANCE_DETECTED'
                          ? 'alert-danger'
                          : result.securityStatus === 'EVE_DISABLED' && result.attackMode === 'none'
                            ? 'alert-safe'
                            : 'alert-warning'
                      }`}
                    >
                      <span className="alert-symbol">
                        {result.securityStatus === 'DISTURBANCE_DETECTED'
                          ? '⚠'
                          : result.attackMode !== 'none'
                            ? '!'
                            : '✓'}
                      </span>
                      <div>
                        <h3>
                          {result.attackMode !== 'none' && result.attackMode !== 'intercept-resend'
                            ? `Illustrative Toy Stealth Mode (${ATTACK_MODE_LABELS[result.attackMode]})`
                            : securityHeadline(result.securityStatus)}
                        </h3>
                        <p>
                          {result.attackMode !== 'none' && result.attackMode !== 'intercept-resend'
                            ? 'Notice QBER stayed low in this toy model! Visit Threat Intelligence Lab to inspect real multi-attack telemetry from the 8,000-row Kaggle dataset.'
                            : securityExplanation(result.securityStatus)}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </section>

              {result && (
                <section className="results">
                  <div className="results-toolbar">
                    <div>
                      <h2>Photon Transmission Log</h2>
                      <p className="result-description">
                        Showing {filteredPhotons.length} of {result.photons.length} photons (click any row to trace in Photon Inspector).
                      </p>
                    </div>
                    <div className="results-filters">
                      <button
                        type="button"
                        className={`filter-pill ${tableFilter === 'all' ? 'active' : ''}`}
                        onClick={() => setTableFilter('all')}
                      >
                        All ({result.photons.length})
                      </button>
                      <button
                        type="button"
                        className={`filter-pill ${tableFilter === 'key' ? 'active' : ''}`}
                        onClick={() => setTableFilter('key')}
                      >
                        Key Bits ({result.siftedPhotons - result.errors})
                      </button>
                      <button
                        type="button"
                        className={`filter-pill ${tableFilter === 'errors' ? 'active' : ''}`}
                        onClick={() => setTableFilter('errors')}
                      >
                        Errors ({result.errors})
                      </button>
                      <button
                        type="button"
                        className="filter-pill"
                        onClick={() => setShowAllPhotons(prev => !prev)}
                      >
                        {showAllPhotons ? 'Show First 12' : `Show All ${result.photons.length}`}
                      </button>
                    </div>
                  </div>

                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>Photon</th>
                          <th>Alice</th>
                          <th>Eve</th>
                          <th>Bob</th>
                          <th>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPhotons.map(photon => (
                          <tr
                            key={photon.id}
                            className={selectedBB84PhotonId === photon.id ? 'selected-row' : ''}
                            onClick={() => {
                              handlePhotonSelect(photon.id)
                              navigate('photons')
                            }}
                          >
                            <td>#{photon.id}</td>
                            <td>
                              {photonSymbol(photon.aliceBit, photon.aliceBasis)}{' '}
                              <small>{photon.aliceBasis}</small>
                            </td>
                            <td>
                              {photon.eveBit !== null && photon.eveBasis
                                ? (
                                  <>
                                    {photonSymbol(photon.eveBit, photon.eveBasis)}{' '}
                                    <small>{photon.eveBasis}</small>
                                  </>
                                )
                                : '—'}
                            </td>
                            <td>
                              {photonSymbol(photon.bobBit, photon.bobBasis)}{' '}
                              <small>{photon.bobBasis}</small>
                            </td>
                            <td>
                              <span className={photon.error ? 'error' : photon.matched ? 'matched' : 'discarded'}>
                                {photon.error ? 'ERROR' : photon.matched ? 'KEY BIT' : photon.detected ? 'DISCARDED' : 'LOST'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeWorkspace === 'network' && (
            <div className="workspace-page network-page">
              <div className="page-heading">
                <p className="tag">WORKSPACE / 02</p>
                <h1>Live 3D Quantum Network</h1>
                <p>
                  Initialize BB84 or toggle Eve directly here, drag to rotate, and click any photon sphere on the
                  lower rail to compare Alice’s prepared polarization against Bob’s measured polarization.
                </p>
              </div>
              <div className="network-workspace-card">
                <Suspense fallback={<div className="scene-loading">Loading interactive 3D quantum channel...</div>}>
                  <QuantumScene3D
                    eveEnabled={eveEnabled}
                    result={result}
                    animationKey={animationKey}
                    selectedPhotonId={selectedBB84PhotonId}
                    onPhotonSelect={handlePhotonSelect}
                    onInitialize={() => runSimulation()}
                    onToggleEve={() => {
                      const nextMode: AttackMode = attackMode === 'none' ? 'intercept-resend' : 'none'
                      setAttackMode(nextMode)
                      runSimulation(nextMode)
                    }}
                    selectedPhoton={selectedBB84Photon}
                    theme={theme}
                  />
                </Suspense>
              </div>

              {selectedBB84Photon && (
                <div className="network-selected-bar">
                  <span>
                    Inspecting <strong>Photon #{selectedBB84Photon.id}</strong> — Alice:{' '}
                    {photonSymbol(selectedBB84Photon.aliceBit, selectedBB84Photon.aliceBasis)} ({selectedBB84Photon.aliceBasis}) →
                    Bob: {photonSymbol(selectedBB84Photon.bobBit, selectedBB84Photon.bobBasis)} ({selectedBB84Photon.bobBasis})
                  </span>
                  <button type="button" className="secondary-action" onClick={() => navigate('photons')}>
                    View Full 4-Step Trace →
                  </button>
                </div>
              )}
            </div>
          )}

          {activeWorkspace === 'photons' && (
            <div className="workspace-page">
              <div className="page-heading">
                <p className="tag">WORKSPACE / 03</p>
                <h1>Photon State Inspector</h1>
                <p>Inspect the step-by-step BB84 bits, bases, interception, and sifting outcome for any photon.</p>
              </div>

              <section className="photon-intelligence">
                <div className="lab-heading">
                  <p className="tag">LIVE PHOTON TRACE</p>
                  <h2>Photon Intelligence</h2>
                  <p>Pick any photon from the current simulation run (photons #1–#12 are also animated in the 3D Network).</p>
                </div>

                <div className="photon-picker">
                  <label htmlFor="photon-picker-select">SELECT PHOTON TO INSPECT</label>
                  <div className="photon-picker-controls">
                    <select
                      id="photon-picker-select"
                      value={photonPickerId ?? ''}
                      onChange={event => {
                        const val = event.target.value === '' ? null : Number(event.target.value)
                        setPhotonPickerId(val)
                        setSelectedBB84PhotonId(val)
                      }}
                      disabled={!result}
                    >
                      {!result && <option value="">Run a simulation first</option>}
                      {result?.photons.map(photon => (
                        <option key={photon.id} value={photon.id}>
                          Photon #{photon.id} — {photon.error ? 'ERROR' : photon.matched ? 'KEY BIT' : photon.detected ? 'DISCARDED' : 'LOST'}
                        </option>
                      ))}
                    </select>
                    {!result && (
                      <button type="button" className="photon-picker-button" onClick={() => runSimulation()}>
                        RUN SIMULATION <span>→</span>
                      </button>
                    )}
                  </div>
                </div>

                {!result || !selectedBB84Photon ? (
                  <div className="monitor-empty">
                    <span>◉</span>
                    <p>Initialize a BB84 simulation to load photon state traces.</p>
                  </div>
                ) : (
                  <div className="photon-intelligence-card">
                    <div className="photon-intelligence-title">
                      <div>
                        <p className="tag">SELECTED TRANSMISSION</p>
                        <h3>Photon #{selectedBB84Photon.id}</h3>
                      </div>
                      <span className={selectedBB84Photon.error ? 'error' : selectedBB84Photon.matched ? 'matched' : 'discarded'}>
                        {selectedBB84Photon.error ? 'ERROR' : selectedBB84Photon.matched ? 'KEY BIT' : selectedBB84Photon.detected ? 'DISCARDED' : 'LOST'}
                      </span>
                    </div>

                    <div className="photon-intelligence-grid">
                      <div className="photon-data-cell">
                        <p>ALICE · PREPARED</p>
                        <strong>{photonSymbol(selectedBB84Photon.aliceBit, selectedBB84Photon.aliceBasis)}</strong>
                        <span>Bit {selectedBB84Photon.aliceBit} · Basis {selectedBB84Photon.aliceBasis}</span>
                      </div>
                      <div className="photon-data-cell">
                        <p>EVE · INTERCEPTED</p>
                        <strong>
                          {selectedBB84Photon.eveBit !== null && selectedBB84Photon.eveBasis
                            ? photonSymbol(selectedBB84Photon.eveBit, selectedBB84Photon.eveBasis)
                            : '—'}
                        </strong>
                        <span>
                          {selectedBB84Photon.eveBit !== null && selectedBB84Photon.eveBasis
                            ? `Bit ${selectedBB84Photon.eveBit} · Basis ${selectedBB84Photon.eveBasis}`
                            : 'No interception'}
                        </span>
                      </div>
                      <div className="photon-data-cell">
                        <p>BOB · MEASURED</p>
                        <strong>{photonSymbol(selectedBB84Photon.bobBit, selectedBB84Photon.bobBasis)}</strong>
                        <span>Bit {selectedBB84Photon.bobBit} · Basis {selectedBB84Photon.bobBasis}</span>
                      </div>
                    </div>

                    <div className="quantum-state-inspector">
                      <div className="quantum-state-inspector-heading">
                        <div>
                          <p className="tag">STATE TRACE</p>
                          <h3>4-Step Quantum State Timeline</h3>
                        </div>
                        <span className="state-trace-live">PHOTON #{selectedBB84Photon.id}</span>
                      </div>

                      <div className="quantum-state-timeline">
                        <div className="quantum-state-step alice-step">
                          <span className="quantum-state-step-number">01</span>
                          <div className="quantum-state-step-copy">
                            <strong>Alice prepares</strong>
                            <span>{photonSymbol(selectedBB84Photon.aliceBit, selectedBB84Photon.aliceBasis)} · Bit {selectedBB84Photon.aliceBit} · Basis {selectedBB84Photon.aliceBasis}</span>
                            <small>Encoded polarization state</small>
                          </div>
                          <b>PREPARED</b>
                        </div>

                        <div className="quantum-state-connector" />

                        <div className={`quantum-state-step eve-step ${result.eveEnabled ? 'step-active' : 'step-muted'}`}>
                          <span className="quantum-state-step-number">02</span>
                          <div className="quantum-state-step-copy">
                            <strong>{result.eveEnabled ? 'Eve interacts' : 'Eve bypassed'}</strong>
                            <span>
                              {selectedBB84Photon.eveBit !== null && selectedBB84Photon.eveBasis
                                ? `${photonSymbol(selectedBB84Photon.eveBit, selectedBB84Photon.eveBasis)} · Bit ${selectedBB84Photon.eveBit} · Basis ${selectedBB84Photon.eveBasis}`
                                : 'No active measurement by Eve'}
                            </span>
                            <small>
                              {selectedBB84Photon.eveDisturbed
                                ? 'Eve picked an incompatible basis and disturbed the quantum state.'
                                : result.eveEnabled
                                  ? 'Eve did not disturb this photon’s basis.'
                                  : 'Clean fiber link.'}
                            </small>
                          </div>
                          <b>{selectedBB84Photon.eveDisturbed ? 'DISTURBED' : result.eveEnabled ? 'OBSERVED' : 'BYPASSED'}</b>
                        </div>

                        <div className="quantum-state-connector" />

                        <div className="quantum-state-step bob-step">
                          <span className="quantum-state-step-number">03</span>
                          <div className="quantum-state-step-copy">
                            <strong>Bob measures</strong>
                            <span>{photonSymbol(selectedBB84Photon.bobBit, selectedBB84Photon.bobBasis)} · Bit {selectedBB84Photon.bobBit} · Basis {selectedBB84Photon.bobBasis}</span>
                            <small>
                              {selectedBB84Photon.channelNoiseFlipped
                                ? 'Simulated fiber noise flipped Bob’s measured bit.'
                                : selectedBB84Photon.matched
                                  ? 'Bob chose Alice’s basis.'
                                  : 'Bob chose the other basis.'}
                            </small>
                          </div>
                          <b>{selectedBB84Photon.detected ? 'MEASURED' : 'LOST'}</b>
                        </div>

                        <div className="quantum-state-connector" />

                        <div className={`quantum-state-step sift-step ${selectedBB84Photon.matched ? 'step-active' : 'step-muted'}`}>
                          <span className="quantum-state-step-number">04</span>
                          <div className="quantum-state-step-copy">
                            <strong>{selectedBB84Photon.matched ? 'Sifting: keep bit' : 'Sifting: discard bit'}</strong>
                            <span>
                              {selectedBB84Photon.matched
                                ? selectedBB84Photon.error ? 'Basis matched · bit mismatch (QBER error)' : 'Basis matched · bit agrees'
                                : 'Basis mismatch or missed detection · excluded'}
                            </span>
                            <small>Only matching-basis detections enter the sifted key.</small>
                          </div>
                          <b>{selectedBB84Photon.matched ? (selectedBB84Photon.error ? 'ERROR' : 'RETAINED') : 'DISCARDED'}</b>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeWorkspace === 'analytics' && (
            <div className="workspace-page">
              <div className="page-heading">
                <p className="tag">WORKSPACE / 04</p>
                <h1>Threat Intelligence Lab</h1>
                <p>Explore the real 8,000-row Kaggle QKD attack dataset and benchmark multi-feature detection vs. QBER-only alarms.</p>
              </div>

              <ThreatDetectorLab />
            </div>
          )}

          {activeWorkspace === 'labs' && (
            <div className="workspace-page">
              <div className="page-heading">
                <p className="tag">WORKSPACE / 05</p>
                <h1>Quantum Laboratory</h1>
                <p>Explore polarization physics, extract &amp; encrypt with BB84 keys, and run statistical tests.</p>
              </div>

              <div className="lab-subtabs" role="tablist" aria-label="Laboratory sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeLabTab === 'polarization'}
                  className={`lab-subtab ${activeLabTab === 'polarization' ? 'active' : ''}`}
                  onClick={() => setActiveLabTab('polarization')}
                >
                  1. Polarization &amp; Measurement
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeLabTab === 'key-pipeline'}
                  className={`lab-subtab ${activeLabTab === 'key-pipeline' ? 'active' : ''}`}
                  onClick={() => setActiveLabTab('key-pipeline')}
                >
                  2. Key Extraction &amp; AES-GCM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeLabTab === 'validation'}
                  className={`lab-subtab ${activeLabTab === 'validation' ? 'active' : ''}`}
                  onClick={() => setActiveLabTab('validation')}
                >
                  3. Monte Carlo Validation
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeLabTab === 'guide'}
                  className={`lab-subtab ${activeLabTab === 'guide' ? 'active' : ''}`}
                  onClick={() => setActiveLabTab('guide')}
                >
                  4. Protocol Guide &amp; Docs
                </button>
              </div>

              {activeLabTab === 'polarization' && (
                <>
                  <section className="quantum-lab">
                    <div className="lab-heading">
                      <p className="tag">FUNDAMENTALS</p>
                      <h2>Four BB84 Polarization States</h2>
                      <p>Select a state to see its angle, basis (+ or ×), classical bit, and Dirac ket notation.</p>
                    </div>

                    <div className="polarization-grid">
                      {POLARIZATION_STATES.map(state => (
                        <button
                          key={state.id}
                          type="button"
                          className={`polarization-card ${selectedPhoton === state.id ? 'selected' : ''}`}
                          onClick={() => setSelectedPhoton(state.id)}
                          aria-pressed={selectedPhoton === state.id}
                        >
                          <span className="photon-symbol">{state.symbol}</span>
                          <h3>{state.name}</h3>
                          <span className="state-basis">{state.basis} BASIS</span>
                          <p>Bit: {state.bit}</p>
                        </button>
                      ))}
                    </div>

                    <div className="photon-inspector">
                      <p className="tag">SELECTED PHOTON</p>
                      <div className="inspector-content">
                        <div className="inspector-symbol">{selectedState.symbol}</div>
                        <div>
                          <h3>{selectedState.name}</h3>
                          <p>{selectedState.description}</p>
                          <p>Polarization: {selectedState.angle}</p>
                          <p>Measurement basis: {selectedState.basis}</p>
                          <p>Classical bit: {selectedState.bit}</p>
                        </div>
                        <div className="quantum-ket">{selectedState.ket}</div>
                      </div>
                    </div>
                  </section>
                  <MeasurementLab />
                </>
              )}

              {activeLabTab === 'key-pipeline' && (
                <>
                  <KeyGenerationLab result={result} onRunSimulation={() => runSimulation()} />
                  <ErrorCorrectionLab
                    key={result?.runId ?? 'empty'}
                    result={result}
                    onRunSimulation={() => runSimulation()}
                  />
                </>
              )}

              {activeLabTab === 'validation' && <ValidationLab result={result} />}

              {activeLabTab === 'guide' && (
                <>
                  <ProtocolExplorer />
                  <ProjectInfo />
                </>
              )}
            </div>
          )}
        </main>

        <footer className="app-footer">
          <span>Q-SHIELD // EDUCATIONAL BB84 SIMULATOR &amp; KAGGLE QKD TELEMETRY LAB</span>
          <span>CLIENT-SIDE ONLY // NOT PHYSICAL QUANTUM HARDWARE</span>
        </footer>
        <TelemetryMarquee result={result} eveEnabled={eveEnabled} theme={theme} />
      </div>
    </div>
  )
}

export default App
