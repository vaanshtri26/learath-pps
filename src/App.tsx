import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { simulateBB84, type AttackMode, type SimulationResult } from './bb84'
import { photonSymbol } from './polarization'
import type { ScrollJourneyRef } from './QStateLabStage3D'
import QuantumCircuitExplorer from './QuantumCircuitExplorer'
import QuantumStateLab from './QuantumStateLab'

const QStateLabStage3D = lazy(() => import('./QStateLabStage3D'))

interface StoryScene {
  id: string
  code: string
  short: string
  start: number
  end: number
  alert?: boolean
  showCircuit?: boolean
  kicker: string
  headline: string
  body: string
  annotationTitle: string
  annotationDetail: string
}

const STORY_SCENES: StoryScene[] = [
  {
    id: 'scene-01',
    code: '01',
    short: 'Lab',
    start: 0.0,
    end: 0.08,
    kicker: 'SCENE 01 // THE COMPLETE QUANTUM LABORATORY',
    headline: 'Inside the mechanics of quantum information.',
    body: 'From a single quantum state to a shared secret key. Scroll to move across the experimental workbench, enter the central optical apparatus, and follow a quantum signal through the BB84 protocol.',
    annotationTitle: 'WORKBENCH // CONCEPTUAL APPARATUS',
    annotationDetail: 'Overhead 3/4 view · Forest-green measurement grid · Brass & copper optical assembly.'
  },
  {
    id: 'scene-02',
    code: '02',
    short: 'Apparatus',
    start: 0.08,
    end: 0.16,
    kicker: 'SCENE 02 // ENTER THE APPARATUS',
    headline: 'Four conceptual stages inside one instrument.',
    body: 'The brass aperture rings unfold to reveal the conceptual signal path: photon preparation, polarization encoding, optical channel transmission, and basis-dependent detection.',
    annotationTitle: 'EDUCATIONAL MODEL // NOT HARDWARE SPEC',
    annotationDetail: 'Conceptual visualization of QKD signal stages; real optical hardware involves calibrated lasers & detectors.'
  },
  {
    id: 'scene-03',
    code: '03',
    short: 'Qubit',
    start: 0.16,
    end: 0.24,
    kicker: 'SCENE 03 // ZOOM INTO ONE QUBIT',
    headline: 'A qubit is a quantum two-level system.',
    body: 'Unlike a classical bit, a qubit’s state is a quantum state, and the result of measurement depends on the measurement basis. Here the photon’s linear polarization carries the encoded classical bit.',
    annotationTitle: 'STATE SPACE // POLARIZATION MODEL',
    annotationDetail: 'Equatorial ring & state vector distinguish the quantum state from the classical bit obtained after measurement.'
  },
  {
    id: 'scene-04',
    code: '04',
    short: '4 States',
    start: 0.24,
    end: 0.32,
    kicker: 'SCENE 04 // THE FOUR BB84 STATES',
    headline: 'Two mutually unbiased bases. Four states.',
    body: 'BB84 encodes bits in two bases: Rectilinear Z (+) uses H=0, V=1; Diagonal X (×) uses +45°=0, −45°=1. Matching bases yield the encoded bit in the ideal model; mismatched bases yield a 50/50 probabilistic outcome.',
    annotationTitle: 'BASIS FRAMES // Z (+) vs. X (×)',
    annotationDetail: 'No single measurement can perfectly distinguish all four non-orthogonal states.'
  },
  {
    id: 'scene-04b',
    code: '04B',
    short: 'Circuit',
    start: 0.32,
    end: 0.43,
    showCircuit: true,
    kicker: 'SCENE 04B // THE QUANTUM CIRCUIT EMERGES',
    headline: 'Polarization states straighten into circuit wires.',
    body: 'In the abstract qubit-circuit model, Alice starts in |0⟩, applies X if bit=1, then applies H if choosing the X basis — yielding H^θ X^b |0⟩. Step through the live circuit below.',
    annotationTitle: 'CIRCUIT MODEL // X THEN H → CHANNEL → M',
    annotationDetail: 'Classical basis reconciliation runs on a separate authenticated line beneath the quantum wire.'
  },
  {
    id: 'scene-05',
    code: '05',
    short: 'Alice',
    start: 0.43,
    end: 0.51,
    kicker: 'SCENE 05 // ALICE PREPARES THE SIGNAL',
    headline: 'Random bits. Random bases. Discrete pulses.',
    body: 'Pulling back from the circuit, Alice’s preparation station generates an independent random bit and basis for each pulse, launching polarized photon packets into the quantum channel.',
    annotationTitle: 'STATION A // ALICE (x = −4.30)',
    annotationDetail: 'Live bit & basis choices from the simulated BB84 run appear below.'
  },
  {
    id: 'scene-06',
    code: '06',
    short: 'Channel',
    start: 0.51,
    end: 0.59,
    kicker: 'SCENE 06 // THE QUANTUM CHANNEL',
    headline: 'Two separate channels: quantum and classical.',
    body: 'Polarized quantum states travel across the optical quantum channel toward Bob. Later, Alice and Bob compare basis choices over a separate authenticated public classical channel.',
    annotationTitle: 'OPTICAL RAIL // DUAL-CHANNEL ARCHITECTURE',
    annotationDetail: 'Quantum states carry raw entropy; authenticated classical messages prevent impersonation.'
  },
  {
    id: 'scene-07',
    code: '07',
    short: 'Bob',
    start: 0.59,
    end: 0.67,
    kicker: 'SCENE 07 // BOB MEASURES',
    headline: 'Measurement is not passive reading.',
    body: 'Bob independently chooses a random measurement basis (Z or X) for each incoming photon. Matching bases recover Alice’s bit deterministically; mismatched bases collapse probabilistically.',
    annotationTitle: 'STATION B // BOB (x = +4.30)',
    annotationDetail: 'Quantum state before measurement → selected basis → classical bit after detection.'
  },
  {
    id: 'scene-08',
    code: '08',
    short: 'Eve',
    start: 0.67,
    end: 0.75,
    alert: true,
    kicker: 'SCENE 08 // EVE AND DISTURBANCE',
    headline: 'Interception leaves a measurable disturbance.',
    body: 'In the educational intercept-and-resend model, Eve measures intercepted photons in a random basis and resends new states. Half the time she chooses the wrong basis, altering the state before Bob measures.',
    annotationTitle: 'INTERCEPTION // MIDPOINT (x = 0.00)',
    annotationDetail: 'Not every error proves Eve — optical noise and detector imperfections also cause bit errors.'
  },
  {
    id: 'scene-09',
    code: '09',
    short: 'Sifting',
    start: 0.75,
    end: 0.83,
    kicker: 'SCENE 09 // BASIS RECONCILIATION & SIFTING',
    headline: 'Compare bases publicly. Keep secret bits private.',
    body: 'Over the authenticated classical channel, Alice and Bob announce their basis choices — never their secret bits. Matching-basis events align into the retained sifted key (top); mismatches are discarded (bottom).',
    annotationTitle: 'SIFTING // ALIGNMENT MATRIX',
    annotationDetail: 'Roughly half of detected photons survive basis reconciliation.'
  },
  {
    id: 'scene-10',
    code: '10',
    short: 'QBER',
    start: 0.83,
    end: 0.90,
    kicker: 'SCENE 10 // QBER & THREAT TELEMETRY',
    headline: 'Measure the Quantum Bit Error Rate.',
    body: 'QBER = (erroneous bits in tested sifted sample / total tested sifted bits) × 100%. Idealized random-basis intercept-and-resend yields ~25% expected QBER, though finite runs vary and 25% is not a universal real-world threshold.',
    annotationTitle: 'TELEMETRY // LIVE SIMULATION READOUT',
    annotationDetail: 'QBER indicates channel disturbance — not the attacker’s identity or guaranteed security.'
  },
  {
    id: 'scene-11',
    code: '11',
    short: 'Final Key',
    start: 0.90,
    end: 0.95,
    kicker: 'SCENE 11 // FROM SIFTED BITS TO A FINAL KEY',
    headline: 'Sifting alone is not a secure key.',
    body: '1. Parameter estimation discloses & discards the test sample. 2. Error correction (Cascade) reconciles mismatches. 3. Privacy amplification compresses leaked parity bits into a shorter final shared key — or aborts.',
    annotationTitle: 'POST-PROCESSING // KEY DISTILLATION',
    annotationDetail: 'Test Cascade error correction and Web Crypto AES-GCM directly in the laboratory below.'
  },
  {
    id: 'scene-12',
    code: '12',
    short: 'Return',
    start: 0.95,
    end: 1.01,
    kicker: 'SCENE 12 // RETURN TO THE LABORATORY',
    headline: 'A quantum signal cannot be observed without consequences.',
    body: 'Q-STATE explores how quantum measurement can reveal disturbance and help two parties establish a shared secret key. Continue below to operate the interactive laboratory, quantum circuit, and 8,000-session dataset.',
    annotationTitle: 'Q-STATE // EXPERIMENT COMPLETE',
    annotationDetail: 'Returned to overhead workbench · Replay journey or open the interactive simulator below.'
  }
]

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

export default function App() {
  const runwayRef = useRef<HTMLDivElement | null>(null)
  const progressBarRef = useRef<HTMLDivElement | null>(null)
  const scrollJourneyRef = useRef<ScrollJourneyRef>({ progress: 0 })

  const [activeSceneIdx, setActiveSceneIdx] = useState(0)
  const [progressPct, setProgressPct] = useState(0)
  const [inLabZone, setInLabZone] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  )
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  )

  // Real BB84 simulation state shared with the Interactive Quantum State Laboratory
  const [photonCount, setPhotonCount] = useState(64)
  const [attackMode, setAttackMode] = useState<AttackMode>('none')
  const [channelNoiseRate, setChannelNoiseRate] = useState(0)
  const [useFixedSeed, setUseFixedSeed] = useState(true)
  const [seedInput, setSeedInput] = useState(2026)
  const [paused, setPaused] = useState(false)
  const [settingsDirty, setSettingsDirty] = useState(false)

  // Live narrative simulation (Eve ON, seed 2026) so Scenes 05–10 show authentic computed values
  const narrativeSim = useMemo(
    () => simulateBB84({ count: 64, eveEnabled: true, attackMode: 'intercept-resend', channelNoiseRate: 0, seed: 2026 }),
    []
  )

  const [labResult, setLabResult] = useState<SimulationResult | null>(() =>
    simulateBB84({ count: 64, eveEnabled: false, attackMode: 'none', channelNoiseRate: 0, seed: 2026 })
  )

  useEffect(() => {
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = () => setReducedMotion(mqMotion.matches)
    const onResize = () => setIsMobile(window.innerWidth < 768)
    mqMotion.addEventListener('change', onMotion)
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      mqMotion.removeEventListener('change', onMotion)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // Continuous scroll-progress mapping across the 13-scene runway
  useEffect(() => {
    let rafId = 0

    const syncScroll = () => {
      rafId = 0
      const runway = runwayRef.current
      if (!runway) return

      const rect = runway.getBoundingClientRect()
      const scrollable = Math.max(1, rect.height - window.innerHeight)
      const rawProgress = clamp01(-rect.top / scrollable)
      scrollJourneyRef.current.progress = rawProgress

      const totalPage = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      const pageRatio = clamp01(window.scrollY / totalPage)
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${pageRatio.toFixed(4)})`
      }

      const pct = Math.round(rawProgress * 100)
      setProgressPct(prev => (prev === pct ? prev : pct))

      const pastCinema = rect.bottom <= window.innerHeight * 0.45
      setInLabZone(prev => (prev === pastCinema ? prev : pastCinema))

      const idx = STORY_SCENES.findIndex(s => rawProgress >= s.start && rawProgress < s.end)
      const resolved = idx === -1 ? STORY_SCENES.length - 1 : idx
      setActiveSceneIdx(prev => (prev === resolved ? prev : resolved))
    }

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(syncScroll)
    }

    syncScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

  const scrollToScene = useCallback((sceneIndex: number) => {
    const runway = runwayRef.current
    if (!runway) return
    const sc = STORY_SCENES[sceneIndex]
    const scrollable = Math.max(1, runway.offsetHeight - window.innerHeight)
    const targetProgress = sc.start + (sc.end - sc.start) * 0.35
    const targetY = runway.offsetTop + targetProgress * scrollable
    window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [reducedMotion])

  const scrollToLab = useCallback(() => {
    const el = document.getElementById('lab')
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
  }, [reducedMotion])

  const runLabSimulation = () => {
    const next = simulateBB84({
      count: photonCount,
      eveEnabled: attackMode !== 'none',
      attackMode,
      channelNoiseRate,
      useWebCrypto: !useFixedSeed,
      seed: useFixedSeed ? seedInput : null
    })
    setLabResult(next)
    setSettingsDirty(false)
    setPaused(false)
  }

  const toggleLabEve = () => {
    const nextMode: AttackMode = attackMode === 'none' ? 'intercept-resend' : 'none'
    setAttackMode(nextMode)
    if (labResult) setSettingsDirty(true)
  }

  const currentScene = STORY_SCENES[activeSceneIdx]

  return (
    <div className="qs-root">
      {/* FIXED LABORATORY TOP BAR */}
      <header className="qs-topbar" role="banner">
        <a
          href="#cinema-runway"
          className="qs-brand"
          onClick={e => {
            e.preventDefault()
            window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
          }}
        >
          <span className="qs-mark">Q</span>
          <span>
            <strong>Q-STATE</strong>
            <small>QUANTUM WORKBENCH // BB84</small>
          </span>
        </a>

        <nav className="qs-act-nav" aria-label="Scroll story scenes">
          {STORY_SCENES.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              className={`qs-act-pill ${!inLabZone && activeSceneIdx === idx ? 'active' : ''}`}
              onClick={() => scrollToScene(idx)}
              aria-current={!inLabZone && activeSceneIdx === idx ? 'step' : undefined}
            >
              <em>{sc.code}</em>
              <span>{sc.short}</span>
            </button>
          ))}
          <button
            type="button"
            className={`qs-act-pill qs-lab-pill ${inLabZone ? 'active' : ''}`}
            onClick={scrollToLab}
          >
            <em>LAB</em>
            <span>Interactive</span>
          </button>
        </nav>

        <div className="qs-topbar-meta">
          <span className="qs-progress-readout">
            {inLabZone ? 'MODE // LAB' : `SCENE ${currentScene.code} // ${String(progressPct).padStart(2, '0')}%`}
          </span>
        </div>

        <div className="qs-progress-track" aria-hidden="true">
          <div className="qs-progress-bar" ref={progressBarRef} />
        </div>
      </header>

      <main>
        {/* ================================================================
            CONTINUOUS 13-SCENE SCROLL-CONTROLLED 3D WORKBENCH STORY
           ================================================================ */}
        <div id="cinema-runway" ref={runwayRef} className="cinema-runway">
          <div className={`cinema-sticky ${currentScene.alert ? 'is-alert' : ''}`}>
            <Suspense
              fallback={
                <div className="cinema-fallback" aria-hidden="true">
                  <span>CALIBRATING QUANTUM WORKBENCH...</span>
                </div>
              }
            >
              <QStateLabStage3D
                scrollRef={scrollJourneyRef}
                simulation={narrativeSim}
                reducedMotion={reducedMotion}
                isMobile={isMobile}
              />
            </Suspense>

            {/* Precision optical viewfinder brackets */}
            <div className="cinema-frame-overlay" aria-hidden="true">
              <span className="vf-corner vf-tl" />
              <span className="vf-corner vf-tr" />
              <span className="vf-corner vf-bl" />
              <span className="vf-corner vf-br" />
            </div>

            {/* Synchronized Editorial HUD */}
            <div className="cinema-hud">
              <div className={`cinema-hud-top ${currentScene.showCircuit ? 'is-circuit-mode' : ''}`}>
                <div className="cinema-copy-block" key={currentScene.id}>
                  <p className="cinema-kicker">{currentScene.kicker}</p>
                  {activeSceneIdx === 0 ? (
                    <h1 className="cinema-headline">{currentScene.headline}</h1>
                  ) : (
                    <h2 className="cinema-headline">{currentScene.headline}</h2>
                  )}
                  <p className="cinema-body">{currentScene.body}</p>

                  {/* Scene 04: Four BB84 states table */}
                  {activeSceneIdx === 3 && (
                    <div className="cinema-state-table" aria-label="BB84 polarization mapping">
                      <div><span>Z (+)</span><strong>↔ H (0°)</strong><em>BIT 0</em></div>
                      <div><span>Z (+)</span><strong>↕ V (90°)</strong><em>BIT 1</em></div>
                      <div><span>X (×)</span><strong>↗ +45°</strong><em>BIT 0</em></div>
                      <div><span>X (×)</span><strong>↘ −45°</strong><em>BIT 1</em></div>
                    </div>
                  )}

                  {/* Scene 04B: Live Interactive BB84 Quantum Circuit */}
                  {currentScene.showCircuit && (
                    <div className="cinema-circuit-embed">
                      <QuantumCircuitExplorer compact />
                    </div>
                  )}

                  {/* Scenes 05–08: Live simulated photon sequence */}
                  {activeSceneIdx >= 5 && activeSceneIdx <= 8 && (
                    <div className="cinema-packet-strip" aria-label="Live simulated photon sequence">
                      {narrativeSim.photons.slice(0, 8).map(p => (
                        <div
                          key={p.id}
                          className={`cinema-pkt ${activeSceneIdx === 8 && p.error ? 'is-err' : p.matched ? 'is-match' : ''}`}
                        >
                          <span>#{p.id}</span>
                          <strong>{photonSymbol(p.aliceBit, p.aliceBasis)}</strong>
                          <small>
                            {p.aliceBasis === '+' ? 'Z' : 'X'}→{p.bobBasis === '+' ? 'Z' : 'X'}
                          </small>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Scene 10: Real QBER & Telemetry strip */}
                  {activeSceneIdx === 10 && (
                    <div className="cinema-qber-strip">
                      <div>
                        <span>PREPARED / DETECTED</span>
                        <strong>{narrativeSim.photons.length} / {narrativeSim.detectedPhotons}</strong>
                      </div>
                      <div>
                        <span>SIFTED / DISCARDED</span>
                        <strong>{narrativeSim.siftedKey.length} / {narrativeSim.photons.length - narrativeSim.siftedKey.length}</strong>
                      </div>
                      <div>
                        <span>SAMPLE ERRORS</span>
                        <strong>{narrativeSim.sampleErrors} / {narrativeSim.sampleIndices.length}</strong>
                      </div>
                      <div>
                        <span>OBSERVED QBER (EVE ON)</span>
                        <strong className="is-alert">{narrativeSim.qber.toFixed(1)}%</strong>
                      </div>
                    </div>
                  )}

                  {/* Scene 12: Closing CTAs */}
                  {activeSceneIdx === 12 && (
                    <div className="cinema-cta-row">
                      <button type="button" className="qsl-btn-primary" onClick={scrollToLab}>
                        OPEN QUANTUM STATE LAB ↓
                      </button>
                      <button
                        type="button"
                        className="qsl-btn-secondary"
                        onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
                      >
                        ↻ REPLAY JOURNEY
                      </button>
                    </div>
                  )}
                </div>

                {!currentScene.showCircuit && (
                  <aside className="cinema-annotation" aria-label="Laboratory instrument readout">
                    <span className="cinema-ann-code">SCENE {currentScene.code} / 12</span>
                    <strong>{currentScene.annotationTitle}</strong>
                    <p>{currentScene.annotationDetail}</p>
                    <div className="cinema-ann-bar">
                      <span style={{ width: `${Math.max(4, progressPct)}%` }} />
                    </div>
                  </aside>
                )}
              </div>

              <div className="cinema-hud-bottom">
                <div className="cinema-coords">
                  <span>BENCH // 20×20mm GRID</span>
                  <span>PROTOCOL // BB84 (Z + X)</span>
                  <span>DATASET // 8,000 REAL SESSIONS</span>
                </div>
                <div className="cinema-scroll-cue">
                  {activeSceneIdx === 0 ? (
                    <button type="button" className="cinema-cue-btn" onClick={() => scrollToScene(1)}>
                      SCROLL TO ENTER APPARATUS ↓
                    </button>
                  ) : activeSceneIdx < 12 ? (
                    <span>SCROLL CONTINUOUSLY · REVERSE ANYTIME</span>
                  ) : (
                    <button type="button" className="cinema-cue-btn" onClick={scrollToLab}>
                      ENTER INTERACTIVE LAB ↓
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================
            INTERACTIVE QUANTUM STATE LABORATORY, CIRCUIT & TELEMETRY
           ================================================================ */}
        <QuantumStateLab
          result={labResult}
          photonCount={photonCount}
          attackMode={attackMode}
          channelNoiseRate={channelNoiseRate}
          useFixedSeed={useFixedSeed}
          seedInput={seedInput}
          paused={paused}
          settingsDirty={settingsDirty}
          onPhotonCountChange={n => {
            setPhotonCount(n)
            if (labResult) setSettingsDirty(true)
          }}
          onAttackModeChange={m => {
            setAttackMode(m)
            if (labResult) setSettingsDirty(true)
          }}
          onNoiseChange={r => {
            setChannelNoiseRate(r)
            if (labResult) setSettingsDirty(true)
          }}
          onUseFixedSeedChange={v => {
            setUseFixedSeed(v)
            if (labResult) setSettingsDirty(true)
          }}
          onSeedChange={s => {
            setSeedInput(s)
            if (labResult) setSettingsDirty(true)
          }}
          onToggleEve={toggleLabEve}
          onTogglePause={() => setPaused(p => !p)}
          onRun={runLabSimulation}
          onReset={() => {
            setLabResult(null)
            setSettingsDirty(false)
            setPaused(false)
          }}
        />
      </main>

      <footer className="qs-footer">
        <div className="qs-footer-inner">
          <div>
            <strong>Q-STATE</strong>
            <p>A quantum signal cannot be observed without consequences.</p>
          </div>
          <div className="qs-footer-meta">
            <span>EDUCATIONAL BB84 SIMULATOR · QUANTUM CIRCUIT + 8,000-SESSION DATASET</span>
            <button
              type="button"
              className="qsl-btn-secondary"
              onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
            >
              ↑ RETURN TO WORKBENCH
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
