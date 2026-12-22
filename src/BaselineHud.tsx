import { useMemo } from 'react'
import {
  APP_QBER_ALERT_THRESHOLD_PERCENT,
  computeHardwareQberFromRawCounts,
  IBM_HARDWARE_RESULTS
} from './ibmHardware'
import {
  computeDetectorPosterior,
  computeEveDiagnosticFromRawCounts,
  computeEvidenceCounterReadout,
  computeEvidenceStage,
  computeProcessStepState,
  findNoEveHardwareCircuit,
  formatUtcTimestamp,
  getPrepareStateDescriptor,
  orderEvidenceWells,
  type BaselineInteractiveState,
  type BaselineScene,
  type DetectorPoolMode,
  type EveBasisMode,
  type EvidenceWell,
  type QubitBasis,
  type QubitBit
} from './baselineStory'

export interface BaselineHudProps {
  scene: BaselineScene
  sceneLocalProgress: number
  interactive: BaselineInteractiveState
  reducedMotion: boolean
  isMobile: boolean
  hoveredWellIndex: number | null
  selectedWellIndex: number | null
  onHoverWell: (wellIndex: number | null) => void
  onSelectWell: (wellIndex: number | null) => void
  onScrollToScene: (sceneIndex: number) => void
  onOpenIbmHardwareTab: () => void
  onOpenBb84Simulator: () => void
  onRotateSpecimen: (dYaw: number, dPitch: number) => void
  onResetSpecimen: () => void
  // G3 interactive callbacks
  onSetAliceBit: (bit: QubitBit) => void
  onSetAliceBasis: (basis: QubitBasis) => void
  onProcessPlayToggle: () => void
  onProcessStep: () => void
  onProcessReset: () => void
  onSetBobBasis: (basis: QubitBasis) => void
  onMeasureReplay: () => void
  onMeasureReset: () => void
  onSetEveBasisMode: (mode: EveBasisMode) => void
  onDetectorDraw10: () => void
  onDetectorGuess: (guess: DetectorPoolMode) => void
  onDetectorNewRound: () => void
}

function formatCounts(counts: Record<string, number> | null): string {
  if (!counts) return '— (No Eve)'
  const entries = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))
  return entries.map(([bit, n]) => `${bit}: ${n.toLocaleString()}`).join(' · ')
}

const DETECTOR_MAX_SHOTS = 120

export default function BaselineHud({
  scene,
  sceneLocalProgress,
  interactive,
  reducedMotion,
  isMobile,
  hoveredWellIndex,
  selectedWellIndex,
  onHoverWell,
  onSelectWell,
  onScrollToScene,
  onOpenIbmHardwareTab,
  onOpenBb84Simulator,
  onRotateSpecimen,
  onResetSpecimen,
  onSetAliceBit,
  onSetAliceBasis,
  onProcessPlayToggle,
  onProcessStep,
  onProcessReset,
  onSetBobBasis,
  onMeasureReplay,
  onMeasureReset,
  onSetEveBasisMode,
  onDetectorDraw10,
  onDetectorGuess,
  onDetectorNewRound
}: BaselineHudProps) {
  const hwData = IBM_HARDWARE_RESULTS
  const recomputed = useMemo(
    () => computeHardwareQberFromRawCounts(hwData.raw_counts),
    [hwData.raw_counts]
  )
  const eveDiag = useMemo(
    () => computeEveDiagnosticFromRawCounts(hwData.raw_counts),
    [hwData.raw_counts]
  )
  const wells = useMemo(
    () => orderEvidenceWells(hwData.raw_counts),
    [hwData.raw_counts]
  )

  const evidenceStage = computeEvidenceStage(reducedMotion ? 1 : sceneLocalProgress)
  const activeWell: EvidenceWell | null =
    selectedWellIndex !== null ? wells[selectedWellIndex] ?? null : null

  const displayedNoEve = computeEvidenceCounterReadout(
    recomputed.noEve,
    evidenceStage.counterFill,
    reducedMotion
  )
  const displayedEve = computeEvidenceCounterReadout(
    recomputed.eve,
    evidenceStage.counterFill,
    reducedMotion
  )

  // Scene 02 Prepare descriptor
  const prepDesc = getPrepareStateDescriptor(interactive.aliceBit, interactive.aliceBasis)

  // Scene 03 Process step state
  const effectiveProcessP =
    interactive.processManualProgress !== null
      ? interactive.processManualProgress
      : sceneLocalProgress
  const procState = computeProcessStepState(
    effectiveProcessP,
    interactive.aliceBit,
    interactive.aliceBasis
  )

  // Scene 04 Measure matching No-Eve circuit lookup
  const measureCircuit = useMemo(
    () =>
      findNoEveHardwareCircuit(
        hwData.raw_counts,
        interactive.aliceBit,
        interactive.aliceBasis,
        interactive.bobBasis
      ),
    [hwData.raw_counts, interactive.aliceBit, interactive.aliceBasis, interactive.bobBasis]
  )
  const basesMatch = interactive.aliceBasis === interactive.bobBasis

  // Scene 07 Detector live stats & Bayesian posterior
  const detectorDrawnCount = interactive.detectorDrawnShots.length
  const detectorErrors = useMemo(
    () => interactive.detectorDrawnShots.reduce((acc, v) => acc + (v === 1 ? 1 : 0), 0),
    [interactive.detectorDrawnShots]
  )
  const detectorPosterior = useMemo(
    () =>
      computeDetectorPosterior(
        detectorDrawnCount,
        detectorErrors,
        recomputed.noEve.qber,
        recomputed.eve.qber
      ),
    [detectorDrawnCount, detectorErrors, recomputed.noEve.qber, recomputed.eve.qber]
  )
  const detectorRows = useMemo(() => {
    const rows: number[][] = []
    for (let i = 0; i < interactive.detectorDrawnShots.length; i += 10) {
      rows.push(interactive.detectorDrawnShots.slice(i, i + 10))
    }
    return rows
  }, [interactive.detectorDrawnShots])

  const sceneHeadline =
    scene.index === 6
      ? `${recomputed.totalShots.toLocaleString()} hardware shots. One unmistakable gap.`
      : scene.headline

  const activeEveGroup =
    interactive.eveBasisMode === 'same' ? eveDiag.sameBasis : eveDiag.wrongBasis

  return (
    <div key={scene.code} className={`bl-hud bl-hud-scene-${scene.code} bl-scene-enter`}>
        {/* ============================================================
            SCENE 00 // BOOT
           ============================================================ */}
        {scene.index === 0 && (
          <div className="bl-boot-layout">
            <div className="bl-boot-top">
              <p className="bl-kicker">{scene.label}</p>
              <h1 className="bl-h1">{sceneHeadline}</h1>
            </div>
            <div className="bl-boot-bottom">
              <p className="bl-lead">{scene.body}</p>
              <button
                type="button"
                className="bl-cue-btn"
                onClick={() => onScrollToScene(1)}
              >
                SCROLL TO BEGIN ↓
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 01 // THE SPECIMEN
           ============================================================ */}
        {scene.index === 1 && (
          <div className="bl-specimen-layout">
            <div className="bl-specimen-copy">
              <p className="bl-kicker">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>
              <p className="bl-body">{scene.body}</p>
              <p className="bl-disclosure" role="note">
                Illustration of superconducting qubit q{hwData.physical_qubit} ({hwData.backend}, no
                photons transmitted)
              </p>
              <div className="bl-specimen-controls">
                <span className="bl-interact-hint">DRAG TO ROTATE · HOVER TO PULL APART</span>
                <div className="bl-kbd-rot-row" role="group" aria-label="Rotate Bloch specimen">
                  <button
                    type="button"
                    className="bl-ctrl-btn"
                    onClick={() => onRotateSpecimen(-0.35, 0)}
                    aria-label="Rotate specimen left"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="bl-ctrl-btn"
                    onClick={() => onRotateSpecimen(0.35, 0)}
                    aria-label="Rotate specimen right"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    className="bl-ctrl-btn"
                    onClick={() => onRotateSpecimen(0, -0.25)}
                    aria-label="Tilt specimen up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="bl-ctrl-btn"
                    onClick={() => onRotateSpecimen(0, 0.25)}
                    aria-label="Tilt specimen down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="bl-ctrl-btn bl-ctrl-reset"
                    onClick={onResetSpecimen}
                  >
                    RESET VIEW
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 02 // PREPARE · ALICE ENCODES
           ============================================================ */}
        {scene.index === 2 && (
          <div className="bl-specimen-layout">
            <div className="bl-stage-panel">
              <p className="bl-kicker">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>
              <p className="bl-body">{scene.body}</p>

              <div className="bl-control-grid">
                <div className="bl-control-block">
                  <span className="bl-control-label">BIT</span>
                  <div className="bl-seg-group" role="group" aria-label="Alice classical bit">
                    <button
                      type="button"
                      className={`bl-seg-btn ${interactive.aliceBit === 0 ? 'is-active' : ''}`}
                      onClick={() => onSetAliceBit(0)}
                      aria-pressed={interactive.aliceBit === 0}
                    >
                      0
                    </button>
                    <button
                      type="button"
                      className={`bl-seg-btn ${interactive.aliceBit === 1 ? 'is-active' : ''}`}
                      onClick={() => onSetAliceBit(1)}
                      aria-pressed={interactive.aliceBit === 1}
                    >
                      1
                    </button>
                  </div>
                </div>

                <div className="bl-control-block">
                  <span className="bl-control-label">BASIS</span>
                  <div className="bl-seg-group" role="group" aria-label="Alice encoding basis">
                    <button
                      type="button"
                      className={`bl-seg-btn ${interactive.aliceBasis === 'Z' ? 'is-active' : ''}`}
                      onClick={() => onSetAliceBasis('Z')}
                      aria-pressed={interactive.aliceBasis === 'Z'}
                    >
                      Z (+)
                    </button>
                    <button
                      type="button"
                      className={`bl-seg-btn ${interactive.aliceBasis === 'X' ? 'is-active' : ''}`}
                      onClick={() => onSetAliceBasis('X')}
                      aria-pressed={interactive.aliceBasis === 'X'}
                    >
                      X (×)
                    </button>
                  </div>
                </div>
              </div>

              <div className="bl-state-readout" aria-live="polite">
                <span className="bl-state-meta">
                  ({interactive.aliceBit}, {interactive.aliceBasis}) →
                </span>
                <strong className="bl-state-ket">
                  {prepDesc.ket} · {prepDesc.analogy}
                </strong>
                <span className="bl-state-kbd">KEYS: 0 / 1 · Z / X</span>
              </div>

              <p className="bl-disclosure" role="note">
                Polarization angles (H, V, +45°, −45°) are a visual analogy for superconducting
                qubit q{hwData.physical_qubit} Z/X states.
              </p>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 03 // PROCESS · CIRCUIT & PULSE
           ============================================================ */}
        {scene.index === 3 && (
          <div className="bl-specimen-layout">
            <div className="bl-stage-panel">
              <p className="bl-kicker">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>

              <div className="bl-formula-box" aria-live="polite">
                <span className="bl-control-label">ALICE PREPARATION OPERATOR (FROM SCENE 02)</span>
                <strong className="bl-formula-mono">{prepDesc.operatorFormula}</strong>
              </div>

              <ol className="bl-gate-rail" aria-label="Quantum gate pipeline status">
                <li className={procState.stageIndex === 0 ? 'is-current' : 'is-passed'}>
                  <span>01</span>
                  <b>INIT |0⟩</b>
                </li>
                <li
                  className={`${procState.stageIndex === 1 ? 'is-current' : procState.stageIndex > 1 ? 'is-passed' : ''} ${interactive.aliceBit === 1 ? 'is-armed' : 'is-bypass'}`}
                >
                  <span>02</span>
                  <b>{interactive.aliceBit === 1 ? 'X GATE' : 'X (OFF)'}</b>
                </li>
                <li
                  className={`${procState.stageIndex === 2 ? 'is-current' : procState.stageIndex > 2 ? 'is-passed' : ''} ${interactive.aliceBasis === 'X' ? 'is-armed' : 'is-bypass'}`}
                >
                  <span>03</span>
                  <b>{interactive.aliceBasis === 'X' ? 'H GATE' : 'H (OFF)'}</b>
                </li>
                <li className={procState.stageIndex === 3 ? 'is-current' : ''}>
                  <span>04</span>
                  <b>STATE READY</b>
                </li>
              </ol>

              <div className="bl-process-status">
                <span>ACTIVE: {procState.activeLabel}</span>
                <span>PULSE: {Math.round(effectiveProcessP * 100)}%</span>
              </div>

              <div className="bl-action-row" role="group" aria-label="Pulse playback controls">
                <button
                  type="button"
                  className="bl-btn-primary"
                  onClick={onProcessPlayToggle}
                >
                  {interactive.processPlaying ? 'PAUSE' : 'PLAY'}
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={onProcessStep}
                >
                  STEP
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={onProcessReset}
                >
                  RESET
                </button>
              </div>

              <p className="bl-disclosure" role="note">
                Illustrative gate pulses &amp; state turn (superconducting hardware uses calibrated
                microwave pulses on q{hwData.physical_qubit}).
              </p>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 04 // MEASURE · BOB PROBES
           ============================================================ */}
        {scene.index === 4 && (
          <div className="bl-measure-layout">
            <div className="bl-stage-panel">
              <p className="bl-kicker">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>

              <div className="bl-control-block">
                <div className="bl-control-head">
                  <span className="bl-control-label">
                    BOB BASIS (ALICE USED {interactive.aliceBasis})
                  </span>
                  <span className={`bl-match-pill ${basesMatch ? 'is-matched' : 'is-mismatched'}`}>
                    {basesMatch ? 'MATCHED' : 'MISMATCHED'}
                  </span>
                </div>
                <div className="bl-seg-group" role="group" aria-label="Bob measurement basis">
                  <button
                    type="button"
                    className={`bl-seg-btn ${interactive.bobBasis === 'Z' ? 'is-active' : ''}`}
                    onClick={() => onSetBobBasis('Z')}
                    aria-pressed={interactive.bobBasis === 'Z'}
                  >
                    Z (+)
                  </button>
                  <button
                    type="button"
                    className={`bl-seg-btn ${interactive.bobBasis === 'X' ? 'is-active' : ''}`}
                    onClick={() => onSetBobBasis('X')}
                    aria-pressed={interactive.bobBasis === 'X'}
                  >
                    X (×)
                  </button>
                </div>
              </div>

              {measureCircuit && (
                <div className="bl-circuit-readout">
                  <span className="bl-control-label">RECORDED {hwData.backend.toUpperCase()} CIRCUIT</span>
                  <strong className="bl-circuit-line">
                    {measureCircuit.name}: {formatCounts(measureCircuit.bob_counts)}
                  </strong>
                  <span className="bl-replay-note">
                    Replay drawn from recorded aggregate counts (shot order not exported).
                  </span>
                </div>
              )}

              <div className="bl-action-row">
                <button
                  type="button"
                  className="bl-btn-primary"
                  onClick={onMeasureReplay}
                >
                  MEASURE (REPLAY)
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={onMeasureReset}
                >
                  RESET SUPERPOSITION
                </button>
              </div>
            </div>

            {/* Crisp 0 / 1 Readout Badge paired with collapsed center pixel */}
            <div
              className={`bl-measure-badge ${interactive.measureCollapsed ? 'is-collapsed' : ''} ${interactive.measureCollapsed && interactive.measureReplay?.isHardwareError ? 'is-error' : ''}`}
              aria-live="polite"
            >
              <span className="bl-measure-badge-kicker">
                {interactive.measureCollapsed
                  ? interactive.measureReplay?.isHardwareError
                    ? 'HARDWARE ERROR SHOT'
                    : basesMatch
                      ? 'COLLAPSED · MATCHED'
                      : 'COLLAPSED · MISMATCHED'
                  : 'SUPERPOSITION'}
              </span>
              <strong className="bl-measure-badge-bit">
                {interactive.measureCollapsed && interactive.measureReplay !== null
                  ? interactive.measureReplay.measuredBit
                  : '?'}
              </strong>
              <span className="bl-measure-badge-sub">
                {interactive.measureCollapsed && interactive.measureReplay !== null
                  ? `ALICE SENT ${interactive.aliceBit} · REPLAY #${Math.max(1, interactive.measureDrawCount)}`
                  : 'SCROLL PAST 45% OR CLICK MEASURE'}
              </span>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 05 // INTRUDER · EVE INTERCEPTS
           ============================================================ */}
        {scene.index === 5 && (
          <div className="bl-specimen-layout">
            <div className="bl-stage-panel is-alert">
              <p className="bl-kicker is-vermilion">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>

              <div className="bl-control-block">
                <span className="bl-control-label">EVE INTERCEPTION BASIS</span>
                <div className="bl-seg-group" role="group" aria-label="Eve basis choice">
                  <button
                    type="button"
                    className={`bl-seg-btn ${interactive.eveBasisMode === 'same' ? 'is-active' : ''}`}
                    onClick={() => onSetEveBasisMode('same')}
                    aria-pressed={interactive.eveBasisMode === 'same'}
                  >
                    SAME AS ALICE
                  </button>
                  <button
                    type="button"
                    className={`bl-seg-btn ${interactive.eveBasisMode === 'wrong' ? 'is-active is-vermilion' : ''}`}
                    onClick={() => onSetEveBasisMode('wrong')}
                    aria-pressed={interactive.eveBasisMode === 'wrong'}
                  >
                    WRONG BASIS
                  </button>
                </div>
              </div>

              <div className="bl-eve-stat-grid" aria-live="polite">
                <div
                  className={`bl-qber-card ${interactive.eveBasisMode === 'wrong' ? 'is-vermilion' : 'is-quantum'}`}
                >
                  <span className="bl-qber-label">
                    {interactive.eveBasisMode === 'same'
                      ? 'EVE SAME BASIS (REAL HARDWARE)'
                      : 'EVE WRONG BASIS (REAL HARDWARE)'}
                  </span>
                  <strong className="bl-qber-value">
                    {activeEveGroup.errorPercent.toFixed(2)}%
                    <small> ± {activeEveGroup.stdErrorPercent.toFixed(2)}%</small>
                  </strong>
                  <span className="bl-qber-counts">
                    {activeEveGroup.wrongBits.toLocaleString()} /{' '}
                    {activeEveGroup.totalShots.toLocaleString()} wrong bits
                  </span>
                </div>

                <div className="bl-qber-card is-vermilion">
                  <span className="bl-qber-label">COMBINED EVE MATCHED QBER</span>
                  <strong className="bl-qber-value">
                    {eveDiag.combined.errorPercent.toFixed(2)}%
                    <small> ± {eveDiag.combined.stdErrorPercent.toFixed(2)}%</small>
                  </strong>
                  <span className="bl-qber-counts">
                    {eveDiag.combined.wrongBits.toLocaleString()} /{' '}
                    {eveDiag.combined.totalShots.toLocaleString()} wrong bits
                  </span>
                </div>
              </div>

              <p className="bl-body bl-body-compact">
                Because Eve guesses Alice’s basis 50/50, half the matched shots see{' '}
                <strong>{eveDiag.sameBasis.errorPercent.toFixed(2)}%</strong> mid-circuit error and
                half see <strong>{eveDiag.wrongBasis.errorPercent.toFixed(2)}%</strong> disturbance:
                0.5 × {eveDiag.sameBasis.errorPercent.toFixed(2)}% + 0.5 ×{' '}
                {eveDiag.wrongBasis.errorPercent.toFixed(2)}% ={' '}
                <strong>{eveDiag.combined.errorPercent.toFixed(2)}%</strong> combined QBER.
              </p>

              <p className="bl-disclosure is-alert-note" role="note">
                Note: optical/hardware noise also causes bit errors; QKD compares observed QBER
                against baseline channel noise.
              </p>
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 06 // THE EVIDENCE
           ============================================================ */}
        {scene.index === 6 && (
          <div className="bl-evidence-layout">
            <div className="bl-evidence-top">
              <div className="bl-provenance-bar">
                <span className="bl-provenance-tag">
                  RECORDED RUN ON REAL IBM HARDWARE · {hwData.backend} · q{hwData.physical_qubit} ·{' '}
                  {recomputed.totalShots.toLocaleString()} SHOTS
                </span>
                {isMobile && (
                  <span className="bl-mobile-scale-badge">
                    1 DOT = 4 SHOTS · EXACT COUNTS SHOWN
                  </span>
                )}
              </div>

              <div className="bl-evidence-head-row">
                <div>
                  <p className="bl-kicker">
                    {scene.label} · {evidenceStage.phaseLabel}
                  </p>
                  <h2 className="bl-h2 bl-h2-compact">{sceneHeadline}</h2>
                  <p className="bl-replay-note">
                    Shot order was not exported; dot order is a replay built from aggregate counts.
                  </p>
                </div>

                <div className="bl-qber-pair" aria-live="polite">
                  <div className="bl-qber-card is-quantum">
                    <span className="bl-qber-label">NO EVE · MATCHED</span>
                    <strong className="bl-qber-value">
                      {displayedNoEve.qberPercent.toFixed(2)}%
                      <small> ± {displayedNoEve.stdErrorPercent.toFixed(2)}%</small>
                    </strong>
                    <span className="bl-qber-counts">
                      {displayedNoEve.wrongBits.toLocaleString()} /{' '}
                      {displayedNoEve.totalShots.toLocaleString()} wrong bits
                    </span>
                  </div>

                  <div className="bl-qber-card is-vermilion">
                    <span className="bl-qber-label">EVE · MATCHED</span>
                    <strong className="bl-qber-value">
                      {displayedEve.qberPercent.toFixed(2)}%
                      <small> ± {displayedEve.stdErrorPercent.toFixed(2)}%</small>
                    </strong>
                    <span className="bl-qber-counts">
                      {displayedEve.wrongBits.toLocaleString()} /{' '}
                      {displayedEve.totalShots.toLocaleString()} wrong bits
                    </span>
                    <span className="bl-qber-threshold-note">
                      {APP_QBER_ALERT_THRESHOLD_PERCENT}% = app teaching threshold, not a universal
                      security limit.
                    </span>
                  </div>
                </div>
              </div>

              <div className="bl-sanity-strip">
                <span>
                  SANITY · NO EVE MISMATCHED:{' '}
                  <strong>
                    {recomputed.sanityMismatched.qber_percent.toFixed(2)}% ±{' '}
                    {recomputed.sanityMismatched.std_error_percent.toFixed(2)}%
                  </strong>{' '}
                  ({recomputed.sanityMismatched.wrong_bits.toLocaleString()} /{' '}
                  {recomputed.sanityMismatched.total_shots.toLocaleString()})
                </span>
                <span className="bl-legend-inline" aria-label="Shot color legend">
                  <i className="bl-swatch is-quantum" /> MATCHED CORRECT
                  <i className="bl-swatch is-stone" /> MISMATCHED (SIFTED OUT)
                  <i className="bl-swatch is-vermilion" /> MATCHED ERROR
                </span>
              </div>
            </div>

            <div className="bl-evidence-bottom">
              <div className="bl-well-grid-head">
                <span>SELECT ANY OF THE {wells.length} RECORDED CIRCUITS TO INSPECT RAW COUNTS</span>
                <button
                  type="button"
                  className="bl-link-btn"
                  onClick={onOpenIbmHardwareTab}
                >
                  OPEN FULL TABLE IN 07 // IBM HARDWARE →
                </button>
              </div>
              <div
                className="bl-well-grid"
                role="group"
                aria-label="24 recorded IBM Quantum hardware circuit wells"
              >
                {wells.map(w => {
                  const isMatched = w.circuit.bases_match
                  const isSelected = selectedWellIndex === w.wellIndex
                  const isHovered = hoveredWellIndex === w.wellIndex
                  const isHighError = isMatched && w.errorPercent >= APP_QBER_ALERT_THRESHOLD_PERCENT
                  return (
                    <button
                      key={w.wellIndex}
                      type="button"
                      data-well-index={w.wellOrder}
                      className={`evidence-well-btn bl-well-btn ${isMatched ? 'is-matched' : 'is-mismatched'} ${isHighError ? 'is-high-err' : ''} ${isSelected ? 'is-selected' : ''} ${isHovered ? 'is-hovered' : ''}`}
                      onMouseEnter={() => onHoverWell(w.wellIndex)}
                      onMouseLeave={() => onHoverWell(null)}
                      onFocus={() => onHoverWell(w.wellIndex)}
                      onBlur={() => onHoverWell(null)}
                      onClick={() => onSelectWell(isSelected ? null : w.wellIndex)}
                      aria-pressed={isSelected}
                      aria-label={`Well ${w.wellIndex + 1}, ${w.circuit.name}, ${w.groupLabel}, ${w.wrongBits} of ${w.shots} wrong, ${w.errorPercent.toFixed(2)} percent`}
                    >
                      <span className="bl-well-id">
                        <span className="bl-well-code">W{String(w.wellIndex + 1).padStart(2, '0')}</span>
                        <span className="bl-well-tag"> · {w.shortTag}</span>
                      </span>
                      <span className="bl-well-err">{w.errorPercent.toFixed(1)}%</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {activeWell && (
              <>
                <div
                  className="bl-drawer-backdrop"
                  aria-hidden="true"
                  onClick={() => onSelectWell(null)}
                />
                <aside
                  className="bl-well-drawer"
                  role="dialog"
                  aria-modal="false"
                  aria-label={`Circuit inspector for ${activeWell.circuit.name}`}
                >
                <div className="bl-drawer-head">
                  <div>
                    <span className="bl-drawer-kicker">
                      WELL {String(activeWell.wellIndex + 1).padStart(2, '0')} / {wells.length} ·{' '}
                      {activeWell.groupLabel}
                    </span>
                    <h3 className="bl-drawer-title">{activeWell.circuit.name}</h3>
                  </div>
                  <button
                    type="button"
                    className="bl-drawer-close"
                    onClick={() => onSelectWell(null)}
                    aria-label="Close well inspector (Escape)"
                  >
                    ×
                  </button>
                </div>

                <dl className="bl-drawer-dl">
                  <div>
                    <dt>ALICE BIT / BASIS</dt>
                    <dd>
                      Bit {activeWell.circuit.alice_bit} · Basis {activeWell.circuit.alice_basis}
                    </dd>
                  </div>
                  <div>
                    <dt>EVE BASIS</dt>
                    <dd>
                      {activeWell.circuit.eve_present
                        ? `ACTIVE · Basis ${activeWell.circuit.eve_basis}`
                        : 'NONE (Clean Channel)'}
                    </dd>
                  </div>
                  <div>
                    <dt>BOB BASIS</dt>
                    <dd>
                      Basis {activeWell.circuit.bob_basis} (
                      {activeWell.circuit.bases_match ? 'MATCHED' : 'MISMATCHED'})
                    </dd>
                  </div>
                  <div>
                    <dt>WRONG BOB BITS / SHOTS</dt>
                    <dd
                      className={
                        activeWell.circuit.bases_match &&
                        activeWell.errorPercent >= APP_QBER_ALERT_THRESHOLD_PERCENT
                          ? 'is-vermilion'
                          : activeWell.circuit.bases_match
                            ? 'is-quantum'
                            : ''
                      }
                    >
                      {activeWell.wrongBits.toLocaleString()} / {activeWell.shots.toLocaleString()}{' '}
                      ({activeWell.errorPercent.toFixed(2)}%)
                    </dd>
                  </div>
                  <div className="bl-drawer-span-2">
                    <dt>GATE NOTATION</dt>
                    <dd className="bl-drawer-mono">{activeWell.gateNotation}</dd>
                  </div>
                  <div className="bl-drawer-span-2">
                    <dt>RAW BOB COUNTS</dt>
                    <dd className="bl-drawer-mono">{formatCounts(activeWell.circuit.bob_counts)}</dd>
                  </div>
                  <div className="bl-drawer-span-2">
                    <dt>RAW EVE COUNTS</dt>
                    <dd className="bl-drawer-mono">{formatCounts(activeWell.circuit.eve_counts)}</dd>
                  </div>
                </dl>

                <div className="bl-drawer-actions">
                  <button
                    type="button"
                    className="bl-btn-primary"
                    onClick={onOpenIbmHardwareTab}
                  >
                    OPEN FULL TABLE IN 07 // IBM HARDWARE →
                  </button>
                  <button
                    type="button"
                    className="bl-btn-secondary"
                    onClick={() => onSelectWell(null)}
                  >
                    CLOSE (ESC)
                  </button>
                </div>
              </aside>
              </>
            )}
          </div>
        )}

        {/* ============================================================
            SCENE 07 // YOU ARE THE DETECTOR
           ============================================================ */}
        {scene.index === 7 && (
          <div className="bl-specimen-layout">
            <div className="bl-stage-panel bl-detector-panel">
              <div className="bl-detector-head">
                <p className="bl-kicker">{scene.label}</p>
                <span className="bl-score-pill">
                  SCORE: {interactive.detectorWins} / {interactive.detectorCompletedRounds} · RUN #
                  {interactive.detectorRound}
                </span>
              </div>
              <h2 className="bl-h2 bl-h2-compact">{sceneHeadline}</h2>

              <p className="bl-disclosure" role="note">
                Replay drawn without replacement from real {hwData.backend} matched-basis counts
                (shot order not exported).
              </p>

              {/* Sample stats + Bayesian Confidence Meter */}
              <div className="bl-det-metrics" aria-live="polite">
                <div>
                  <span>DRAWN (n)</span>
                  <strong>{detectorDrawnCount}</strong>
                </div>
                <div>
                  <span>ERRORS (k)</span>
                  <strong className={detectorErrors > 0 ? 'is-vermilion' : 'is-quantum'}>
                    {detectorErrors}
                  </strong>
                </div>
                <div>
                  <span>SAMPLE QBER</span>
                  <strong>
                    {detectorDrawnCount > 0
                      ? `${detectorPosterior.sampleQberPercent.toFixed(1)}%`
                      : '—'}
                  </strong>
                </div>
              </div>

              <div className="bl-conf-meter" aria-live="polite">
                <div className="bl-conf-head">
                  <span>
                    BAYESIAN CONFIDENCE ({detectorPosterior.favored === 'undecided'
                      ? 'DRAW SHOTS'
                      : detectorPosterior.favored === 'eve'
                        ? 'FAVORS EVE'
                        : 'FAVORS NO EVE'})
                  </span>
                  <strong>{detectorPosterior.confidencePercent.toFixed(1)}%</strong>
                </div>
                <div
                  className="bl-conf-track"
                  role="progressbar"
                  aria-label="Bayesian confidence favoring Eve or No Eve"
                  aria-valuenow={Math.round(detectorPosterior.confidencePercent)}
                  aria-valuemin={50}
                  aria-valuemax={100}
                >
                  <div
                    className={`bl-conf-fill ${detectorPosterior.favored === 'eve' ? 'is-vermilion' : 'is-quantum'}`}
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, detectorPosterior.confidencePercent / 100)).toFixed(4)})`
                    }}
                  />
                </div>
              </div>

              {/* Punch-tape rows of 10 crisp cells */}
              <div className="bl-tape-box" aria-label="Drawn hardware shots punch tape">
                {detectorRows.length === 0 ? (
                  <p className="bl-tape-empty">
                    No shots drawn yet. Click DRAW 10 SHOTS to sample the hidden channel.
                  </p>
                ) : (
                  detectorRows.map((row, rIdx) => (
                    <div key={rIdx} className="bl-tape-row">
                      <span className="bl-tape-idx">
                        {String(rIdx * 10 + 1).padStart(3, '0')}–
                        {String(rIdx * 10 + row.length).padStart(3, '0')}
                      </span>
                      <div className="bl-tape-cells">
                        {row.map((val, cIdx) => (
                          <span
                            key={cIdx}
                            className={`bl-tape-cell ${val === 1 ? 'is-err' : 'is-ok'}`}
                            title={val === 1 ? 'Measured bit error' : 'Matched bit ok'}
                          >
                            {val === 1 ? '×' : '·'}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Controls */}
              <div className="bl-action-row">
                <button
                  type="button"
                  className="bl-btn-primary"
                  onClick={onDetectorDraw10}
                  disabled={
                    interactive.detectorGuess !== null || detectorDrawnCount >= DETECTOR_MAX_SHOTS
                  }
                >
                  DRAW 10 SHOTS
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={() => onDetectorGuess('no-eve')}
                  disabled={interactive.detectorGuess !== null || detectorDrawnCount === 0}
                >
                  GUESS: NO EVE
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary bl-btn-vermilion-outline"
                  onClick={() => onDetectorGuess('eve')}
                  disabled={interactive.detectorGuess !== null || detectorDrawnCount === 0}
                >
                  GUESS: EVE PRESENT
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={onDetectorNewRound}
                >
                  NEW BLIND RUN
                </button>
              </div>

              {/* Reveal Banner after Guess */}
              {interactive.detectorGuess !== null && (
                <div
                  className={`bl-det-reveal ${interactive.detectorGuess === interactive.detectorSecret ? 'is-correct' : 'is-wrong'}`}
                  role="status"
                  aria-live="polite"
                >
                  <strong>
                    {interactive.detectorGuess === interactive.detectorSecret
                      ? 'CORRECT CALL'
                      : 'INCORRECT CALL'}
                  </strong>
                  <span>
                    True pool:{' '}
                    {interactive.detectorSecret === 'no-eve'
                      ? `NO EVE (${recomputed.noEve.wrong_bits.toLocaleString()} / ${recomputed.noEve.total_shots.toLocaleString()} = ${recomputed.noEve.qber_percent.toFixed(2)}%)`
                      : `EVE PRESENT (${recomputed.eve.wrong_bits.toLocaleString()} / ${recomputed.eve.total_shots.toLocaleString()} = ${recomputed.eve.qber_percent.toFixed(2)}%)`}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            SCENE 08 // VERDICT · ARCHIVAL PROVENANCE DOSSIER
           ============================================================ */}
        {scene.index === 8 && (
          <div className="bl-specimen-layout">
            <div className="bl-stage-panel bl-verdict-panel">
              <p className="bl-kicker">{scene.label}</p>
              <h2 className="bl-h2">{sceneHeadline}</h2>

              <dl className="bl-dossier-grid">
                <div>
                  <dt>JOB ID</dt>
                  <dd>{hwData.job_id}</dd>
                </div>
                <div>
                  <dt>BACKEND &amp; QUBIT</dt>
                  <dd>
                    {hwData.backend} · q{hwData.physical_qubit}
                  </dd>
                </div>
                <div className="bl-dossier-span-2">
                  <dt>COMPLETED (UTC)</dt>
                  <dd>{formatUtcTimestamp(hwData.completed_utc)}</dd>
                </div>
                <div>
                  <dt>NO EVE MATCHED</dt>
                  <dd className="is-quantum">
                    {recomputed.noEve.qber_percent.toFixed(2)}% ±{' '}
                    {recomputed.noEve.std_error_percent.toFixed(2)}% (
                    {recomputed.noEve.wrong_bits.toLocaleString()} /{' '}
                    {recomputed.noEve.total_shots.toLocaleString()})
                  </dd>
                </div>
                <div>
                  <dt>EVE MATCHED</dt>
                  <dd className="is-vermilion">
                    {recomputed.eve.qber_percent.toFixed(2)}% ±{' '}
                    {recomputed.eve.std_error_percent.toFixed(2)}% (
                    {recomputed.eve.wrong_bits.toLocaleString()} /{' '}
                    {recomputed.eve.total_shots.toLocaleString()})
                  </dd>
                </div>
                <div className="bl-dossier-span-2">
                  <dt>SANITY MISMATCHED</dt>
                  <dd>
                    {recomputed.sanityMismatched.qber_percent.toFixed(2)}% ±{' '}
                    {recomputed.sanityMismatched.std_error_percent.toFixed(2)}% (
                    {recomputed.sanityMismatched.wrong_bits.toLocaleString()} /{' '}
                    {recomputed.sanityMismatched.total_shots.toLocaleString()})
                  </dd>
                </div>
              </dl>

              <p className="bl-disclosure" role="note">
                Recorded run on real IBM hardware · Superconducting qubits (no photons) · Repeated
                deterministic test circuits, not a secret key · {APP_QBER_ALERT_THRESHOLD_PERCENT}%
                is this app&apos;s teaching threshold, not a universal security limit.
              </p>

              <div className="bl-action-row">
                <button
                  type="button"
                  className="bl-btn-primary"
                  onClick={onOpenIbmHardwareTab}
                >
                  OPEN IBM HARDWARE TAB
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={onOpenBb84Simulator}
                >
                  OPEN BB84 SIMULATOR
                </button>
                <button
                  type="button"
                  className="bl-btn-secondary"
                  onClick={() => onScrollToScene(0)}
                >
                  REPLAY FILM
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  )
}
