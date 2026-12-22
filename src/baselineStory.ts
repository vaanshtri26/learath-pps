import type { HardwareCircuitRecord, HardwareQberMetric } from './ibmHardware'

export const BASELINE_PALETTE = {
  bgRecessed: '#0E0C0B',
  bgEspresso: '#141110',
  bgElevated: '#1B1715',
  bgTaupeGrid: '#2E2825',
  borderHairline: '#3A3330',
  borderControl: '#6E655E',
  borderFocus: '#E6DFD5',
  inkPrimary: '#E6DFD5',
  inkSecondary: '#A69C93',
  inkMuted: '#8A8078',
  inkInverse: '#141110',
  accentQuantum: '#78B7C2',
  accentVermilion: '#EF6540'
} as const

export type BaselineSceneId =
  | 'scene-00-boot'
  | 'scene-01-specimen'
  | 'scene-02-prepare'
  | 'scene-03-process'
  | 'scene-04-measure'
  | 'scene-05-intruder'
  | 'scene-06-evidence'
  | 'scene-07-detector'
  | 'scene-08-verdict'

export interface BaselineScene {
  id: BaselineSceneId
  index: number
  code: string
  short: string
  label: string
  start: number
  end: number
  ready: boolean
  alert?: boolean
  headline: string
  body: string
  previewNote?: string
}

export const BASELINE_SCENES: BaselineScene[] = [
  {
    id: 'scene-00-boot',
    index: 0,
    code: '00',
    short: 'Boot',
    label: '00 // BOOT · BASELINE DIAGNOSTIC',
    start: 0.0,
    end: 0.12,
    ready: true,
    headline: 'Is someone listening?',
    body: 'In quantum key distribution, eavesdropping is not silent. Scroll through a recorded IBM Quantum hardware test to watch how measurement disturbance exposes an intruder.'
  },
  {
    id: 'scene-01-specimen',
    index: 1,
    code: '01',
    short: 'Specimen',
    label: '01 // THE SPECIMEN',
    start: 0.12,
    end: 0.24,
    ready: true,
    headline: 'One physical two-level system.',
    body: 'A qubit holds a quantum state whose measurement outcome depends on the chosen basis. Drag the lattice to inspect its axis, or hover to separate the outer shell and examine the internal state spine.'
  },
  {
    id: 'scene-02-prepare',
    index: 2,
    code: '02',
    short: 'Prepare',
    label: '02 // PREPARE · ALICE ENCODES',
    start: 0.24,
    end: 0.34,
    ready: true,
    headline: 'Four BB84 states across two bases.',
    body: 'Alice picks a classical bit (0 or 1) and a basis — Rectilinear Z (+) or Diagonal X (×) — preparing one of four non-orthogonal quantum states.'
  },
  {
    id: 'scene-03-process',
    index: 3,
    code: '03',
    short: 'Process',
    label: '03 // PROCESS · CIRCUIT & PULSE',
    start: 0.34,
    end: 0.44,
    ready: true,
    headline: 'Inside the qubit: gates turn the state.',
    body: 'Starting from |0⟩, an X gate flips the state by 180° for bit 1, and a Hadamard H gate turns it 90° onto the diagonal X basis.'
  },
  {
    id: 'scene-04-measure',
    index: 4,
    code: '04',
    short: 'Measure',
    label: '04 // MEASURE · BOB PROBES',
    start: 0.44,
    end: 0.54,
    ready: true,
    headline: 'Matching bases preserve. Mismatches randomize.',
    body: 'Bob chooses Z or X independently and collapses the qubit to a single classical bit. Replay a real shot drawn from the matching ibm_kingston circuit.'
  },
  {
    id: 'scene-05-intruder',
    index: 5,
    code: '05',
    short: 'Intruder',
    label: '05 // INTRUDER · EVE INTERCEPTS',
    start: 0.54,
    end: 0.64,
    ready: true,
    alert: true,
    headline: 'Intercept-and-resend leaves a fingerprint.',
    body: 'Eve cuts the channel and measures mid-flight. Because Alice’s basis is secret, Eve guesses wrong half the time — disturbing the resent state before Bob measures.'
  },
  {
    id: 'scene-06-evidence',
    index: 6,
    code: '06',
    short: 'Evidence',
    label: '06 // THE EVIDENCE',
    start: 0.64,
    end: 0.82,
    ready: true,
    headline: 'Recorded hardware shots. One unmistakable gap.',
    body: 'Every dot below comes directly from a recorded SamplerV2 job on IBM Quantum hardware. Watch all 24 circuits pour, sift away mismatched bases, and compare No Eve against Eve.'
  },
  {
    id: 'scene-07-detector',
    index: 7,
    code: '07',
    short: 'Detector',
    label: '07 // YOU ARE THE DETECTOR',
    start: 0.82,
    end: 0.92,
    ready: true,
    headline: 'Draw real shots. Call the channel.',
    body: 'A hidden pool of matched-basis ibm_kingston shots is waiting — either clean No Eve or active Eve. Draw 10 shots at a time and watch statistical confidence climb.'
  },
  {
    id: 'scene-08-verdict',
    index: 8,
    code: '08',
    short: 'Verdict',
    label: '08 // VERDICT · BASELINE COMPLETE',
    start: 0.92,
    end: 1.0,
    ready: true,
    headline: 'If someone is listening, the physics leaves a mark.',
    body: 'Across all recorded hardware circuits, intercept-and-resend drove matched-basis errors far above readout noise. Inspect the provenance dossier or open the full interactive Lab below.'
  }
]

export type EvidenceWellGroup =
  | 'no-eve-matched'
  | 'no-eve-mismatched'
  | 'eve-matched-same'
  | 'eve-matched-wrong'
  | 'eve-mismatched'

export interface EvidenceWell {
  wellIndex: number
  wellOrder: number
  row: 0 | 1 | 2
  col: number
  group: EvidenceWellGroup
  groupLabel: string
  shortTag: string
  circuit: HardwareCircuitRecord
  shots: number
  wrongBits: number
  correctBits: number
  errorPercent: number
  gateNotation: string
}

export function buildGateNotation(c: HardwareCircuitRecord): string {
  const prepGates: string[] = []
  if (c.alice_bit === 1) prepGates.push('X')
  if (c.alice_basis === 'X') prepGates.push('H')
  const prepExpr = prepGates.length > 0 ? `${prepGates.reverse().join(' ')} |0⟩` : 'I |0⟩'

  const eveStep = c.eve_present
    ? c.eve_basis === 'X'
      ? ' → H M_E H'
      : ' → M_E'
    : ''

  const bobStep = c.bob_basis === 'X' ? ' → H M_B' : ' → M_B'
  return `H^θ X^b |0⟩ = ${prepExpr}${eveStep}${bobStep}`
}

function summarizeWell(
  circuit: HardwareCircuitRecord,
  wellIndex: number,
  group: EvidenceWellGroup,
  groupLabel: string
): EvidenceWell {
  const count0 = circuit.bob_counts['0'] ?? 0
  const count1 = circuit.bob_counts['1'] ?? 0
  const shots = count0 + count1
  const wrongBits = circuit.alice_bit === 0 ? count1 : count0
  const correctBits = Math.max(0, shots - wrongBits)
  const errorPercent = shots > 0 ? (wrongBits / shots) * 100 : 0
  const row = Math.floor(wellIndex / 8) as 0 | 1 | 2
  const col = wellIndex % 8
  const shortTag = circuit.eve_present
    ? `a${circuit.alice_bit} ${circuit.alice_basis}${circuit.eve_basis ?? ''}${circuit.bob_basis}`
    : `a${circuit.alice_bit} ${circuit.alice_basis}→${circuit.bob_basis}`

  return {
    wellIndex,
    wellOrder: wellIndex,
    row,
    col,
    group,
    groupLabel,
    shortTag,
    circuit,
    shots,
    wrongBits,
    correctBits,
    errorPercent,
    gateNotation: buildGateNotation(circuit)
  }
}

/**
 * Deterministically orders the 24 IBM hardware circuits into 3 semantic rows of 8:
 * - Row 0 (0..7): 4 No-Eve Matched + 4 No-Eve Mismatched
 * - Row 1 (8..15): 4 Eve Matched Same-Basis + 4 Eve Matched Wrong-Basis
 * - Row 2 (16..23): 8 Eve Mismatched
 */
export function orderEvidenceWells(circuits: HardwareCircuitRecord[]): EvidenceWell[] {
  const byIndex = (a: HardwareCircuitRecord, b: HardwareCircuitRecord) => a.index - b.index

  const noEveMatched = circuits
    .filter(c => !c.eve_present && c.bases_match)
    .sort(byIndex)
  const noEveMismatched = circuits
    .filter(c => !c.eve_present && !c.bases_match)
    .sort(byIndex)
  const eveMatchedSame = circuits
    .filter(c => c.eve_present && c.bases_match && c.eve_basis === c.alice_basis)
    .sort(byIndex)
  const eveMatchedWrong = circuits
    .filter(c => c.eve_present && c.bases_match && c.eve_basis !== c.alice_basis)
    .sort(byIndex)
  const eveMismatched = circuits
    .filter(c => c.eve_present && !c.bases_match)
    .sort(byIndex)

  const ordered: Array<{
    circuit: HardwareCircuitRecord
    group: EvidenceWellGroup
    groupLabel: string
  }> = [
    ...noEveMatched.map(circuit => ({
      circuit,
      group: 'no-eve-matched' as const,
      groupLabel: 'NO EVE · MATCHED'
    })),
    ...noEveMismatched.map(circuit => ({
      circuit,
      group: 'no-eve-mismatched' as const,
      groupLabel: 'NO EVE · MISMATCHED'
    })),
    ...eveMatchedSame.map(circuit => ({
      circuit,
      group: 'eve-matched-same' as const,
      groupLabel: 'EVE · MATCHED (SAME BASIS)'
    })),
    ...eveMatchedWrong.map(circuit => ({
      circuit,
      group: 'eve-matched-wrong' as const,
      groupLabel: 'EVE · MATCHED (WRONG BASIS)'
    })),
    ...eveMismatched.map(circuit => ({
      circuit,
      group: 'eve-mismatched' as const,
      groupLabel: 'EVE · MISMATCHED'
    }))
  ]

  return ordered.map((item, idx) =>
    summarizeWell(item.circuit, idx, item.group, item.groupLabel)
  )
}

export type EvidencePhase = 'pour' | 'sort' | 'compare'

export interface EvidenceStageState {
  phase: EvidencePhase
  pourT: number
  sortT: number
  compareT: number
  counterFill: number
  phaseLabel: string
  phaseSummary: string
}

export interface EvidenceCounterReadout {
  wrongBits: number
  totalShots: number
  qberPercent: number
  stdErrorPercent: number
}

export interface EvidenceWellPhaseRect {
  x: number
  y: number
  z: number
  width: number
  height: number
}

export interface EvidenceWellLayoutEntry {
  wellIndex: number
  pour: EvidenceWellPhaseRect
  sort: EvidenceWellPhaseRect
  compare: EvidenceWellPhaseRect
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/**
 * Computes Scene 06's 3 scroll sub-phases from local progress [0..1]:
 * - 0.00–0.32: pour all shots into 24 wells
 * - 0.32–0.58: sort matched vs. mismatched (mismatched dim & separate)
 * - 0.58–1.00: compare No Eve vs. Eve (QBER counters lock at exact hardware values for all p >= 0.58)
 */
export function computeEvidenceStage(localProgress: number): EvidenceStageState {
  const p = clamp01(localProgress)
  const pourT = smoothstep(0.0, 0.32, p)
  const sortT = smoothstep(0.32, 0.58, p)
  const compareT = smoothstep(0.58, 0.78, p)
  const counterFill = p >= 0.58 ? 1 : clamp01(p / 0.58)

  if (p < 0.32) {
    return {
      phase: 'pour',
      pourT,
      sortT: 0,
      compareT: 0,
      counterFill,
      phaseLabel: 'PHASE 1/3 · POURING 24 CIRCUITS',
      phaseSummary: 'All shots settle into 24 circuit wells ordered by Eve presence and basis alignment.'
    }
  }

  if (p < 0.58) {
    return {
      phase: 'sort',
      pourT: 1,
      sortT,
      compareT: 0,
      counterFill,
      phaseLabel: 'PHASE 2/3 · BASIS SIFTING',
      phaseSummary: 'Mismatched-basis wells (warm stone) dim and separate; only matched-basis circuits enter QBER.'
    }
  }

  return {
    phase: 'compare',
    pourT: 1,
    sortT: 1,
    compareT,
    counterFill: 1,
    phaseLabel: 'PHASE 3/3 · NO EVE VS. EVE QBER',
    phaseSummary: 'Matched No-Eve circuits sit near readout noise while Eve’s wrong-basis guesses drive ~25% errors.'
  }
}

/**
 * Computes mathematically consistent QBER counter values in lockstep with counterFill.
 * Scales wrong-bit numerator and total-shot denominator proportionally during [0, 0.58),
 * and locks to exact IBM hardware metrics for counterFill >= 1 (localProgress >= 0.58) or reducedMotion.
 */
export function computeEvidenceCounterReadout(
  metric: HardwareQberMetric,
  counterFill: number,
  reducedMotion: boolean
): EvidenceCounterReadout {
  if (reducedMotion || counterFill >= 1) {
    return {
      wrongBits: metric.wrong_bits,
      totalShots: metric.total_shots,
      qberPercent: metric.qber_percent,
      stdErrorPercent: metric.std_error_percent
    }
  }

  const f = clamp01(counterFill)
  const totalShots = Math.round(metric.total_shots * f)
  const wrongBits = Math.min(totalShots, Math.round(metric.wrong_bits * f))
  const pHat = totalShots > 0 ? wrongBits / totalShots : 0
  const qberPercent = pHat * 100
  const stdErrorPercent =
    totalShots > 0 ? Math.sqrt((pHat * (1 - pHat)) / totalShots) * 100 : 0

  return {
    wrongBits,
    totalShots,
    qberPercent,
    stdErrorPercent
  }
}

/**
 * Computes strictly disjoint, non-overlapping world-space coordinates for all 24 IBM wells
 * across Pour, Sort, and Compare phases, framed cleanly inside the open middle viewport band.
 */
export function computeEvidenceWellLayout(
  wells: EvidenceWell[],
  isMobile: boolean
): EvidenceWellLayoutEntry[] {
  const zBase = isMobile ? 0 : -1.75
  const mismatchedTotal = Math.max(1, wells.filter(w => !w.circuit.bases_match).length)

  let noEveMatchIdx = 0
  let eveMatchIdx = 0
  let mismatchIdx = 0

  return wells.map((well, w) => {
    const c = well.circuit
    const matched = c.bases_match

    if (isMobile) {
      // Phase 1 (Pour): 6 x 4 grid inside open middle mobile band y in [-1.45, +0.35], x in [-1.55, +1.55]
      const pourCols = 6
      const col = w % pourCols
      const row = Math.floor(w / pourCols)
      const pour: EvidenceWellPhaseRect = {
        x: (col - (pourCols - 1) * 0.5) * 0.54,
        y: (1.5 - row) * 0.48 - 0.55,
        z: zBase,
        width: 0.4,
        height: 0.36
      }

      if (!c.eve_present && matched) {
        const idx = noEveMatchIdx++
        const lc = idx % 2
        const lr = Math.floor(idx / 2)
        const sort: EvidenceWellPhaseRect = {
          x: (lc - 2.5) * 0.54,
          y: lr === 0 ? 0.02 : -0.5,
          z: zBase,
          width: 0.42,
          height: 0.38
        }
        const compare: EvidenceWellPhaseRect = {
          x: -1.38 + lc * 0.5,
          y: lr === 0 ? 0.04 : -0.5,
          z: zBase,
          width: 0.42,
          height: 0.4
        }
        return { wellIndex: well.wellIndex, pour, sort, compare }
      }

      if (c.eve_present && matched) {
        const idx = eveMatchIdx++
        const rc = idx % 4
        const rr = Math.floor(idx / 4)
        const sort: EvidenceWellPhaseRect = {
          x: (2 + rc - 2.5) * 0.54,
          y: rr === 0 ? 0.02 : -0.5,
          z: zBase,
          width: 0.42,
          height: 0.38
        }
        const compare: EvidenceWellPhaseRect = {
          x: -0.14 + rc * 0.5,
          y: rr === 0 ? 0.04 : -0.5,
          z: zBase,
          width: 0.42,
          height: 0.4
        }
        return { wellIndex: well.wellIndex, pour, sort, compare }
      }

      const mIdx = mismatchIdx++
      const denom = Math.max(1, mismatchedTotal - 1)
      const mx = -1.48 + (mIdx / denom) * 2.96
      const sort: EvidenceWellPhaseRect = {
        x: mx,
        y: -1.26,
        z: zBase,
        width: 0.4 * 0.55,
        height: 0.36 * 0.55
      }
      const compare: EvidenceWellPhaseRect = {
        x: mx,
        y: -1.28,
        z: zBase,
        width: 0.4 * 0.55,
        height: 0.36 * 0.55
      }
      return { wellIndex: well.wellIndex, pour, sort, compare }
    }

    // DESKTOP LAYOUT — strictly inside middle open band y in [-1.75, +0.95]
    // Phase 1 (Pour): clean 8 x 3 grid (dx = 1.26, dy = 1.12, well 0.90 x 0.90)
    const pourCols = 8
    const col = w % pourCols
    const row = Math.floor(w / pourCols)
    const pour: EvidenceWellPhaseRect = {
      x: (col - 3.5) * 1.26,
      y: (1 - row) * 1.12 - 0.44,
      z: zBase,
      width: 0.9,
      height: 0.9
    }

    if (!c.eve_present && matched) {
      // No Eve Matched (4 wells): 2 x 2 block on LEFT
      const idx = noEveMatchIdx++
      const lc = idx % 2
      const lr = Math.floor(idx / 2)
      const sort: EvidenceWellPhaseRect = {
        x: (lc - 2.5) * 1.26,
        y: lr === 0 ? 0.55 : -0.58,
        z: zBase,
        width: 0.9,
        height: 0.9
      }
      const compare: EvidenceWellPhaseRect = {
        x: lc === 0 ? -4.15 : -2.9,
        y: lr === 0 ? 0.55 : -0.58,
        z: zBase,
        width: 0.92,
        height: 0.92
      }
      return { wellIndex: well.wellIndex, pour, sort, compare }
    }

    if (c.eve_present && matched) {
      // Eve Matched (8 wells): 4 x 2 block on RIGHT
      const idx = eveMatchIdx++
      const rc = idx % 4
      const rr = Math.floor(idx / 4)
      const sort: EvidenceWellPhaseRect = {
        x: (2 + rc - 2.5) * 1.26,
        y: rr === 0 ? 0.55 : -0.58,
        z: zBase,
        width: 0.9,
        height: 0.9
      }
      const compare: EvidenceWellPhaseRect = {
        x: -0.45 + rc * 1.25,
        y: rr === 0 ? 0.55 : -0.58,
        z: zBase,
        width: 0.92,
        height: 0.92
      }
      return { wellIndex: well.wellIndex, pour, sort, compare }
    }

    // Mismatched (12 wells): dimmed compact single row below (scaled 0.55, x = -4.4..+4.4)
    const mIdx = mismatchIdx++
    const denom = Math.max(1, mismatchedTotal - 1)
    const mx = -4.4 + (mIdx / denom) * 8.8
    const sort: EvidenceWellPhaseRect = {
      x: mx,
      y: -1.72,
      z: zBase,
      width: 0.9 * 0.55,
      height: 0.9 * 0.55
    }
    const compare: EvidenceWellPhaseRect = {
      x: mx,
      y: -1.75,
      z: zBase,
      width: 0.9 * 0.55,
      height: 0.9 * 0.55
    }
    return { wellIndex: well.wellIndex, pour, sort, compare }
  })
}

export function findActiveSceneIndex(progress: number): number {
  const p = clamp01(progress)
  for (let i = 0; i < BASELINE_SCENES.length; i++) {
    const sc = BASELINE_SCENES[i]
    if (i === BASELINE_SCENES.length - 1) {
      if (p >= sc.start) return i
    } else if (p >= sc.start && p < sc.end) {
      return i
    }
  }
  return 0
}

export function getSceneLocalProgress(scene: BaselineScene, progress: number): number {
  const span = Math.max(1e-6, scene.end - scene.start)
  return clamp01((progress - scene.start) / span)
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ??
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false })
    if (!gl) return false
    const ext = gl.getExtension('WEBGL_lose_context')
    if (ext) ext.loseContext()
    return true
  } catch {
    return false
  }
}

/* ============================================================================
   G3 INTERACTIVE SCENES (02, 03, 04, 05, 07, 08) — PURE DATA & MATH HELPERS
   ============================================================================ */

export type QubitBit = 0 | 1
export type QubitBasis = 'Z' | 'X'
export type EveBasisMode = 'same' | 'wrong'
export type DetectorPoolMode = 'no-eve' | 'eve'

export interface PrepareStateDescriptor {
  aliceBit: QubitBit
  aliceBasis: QubitBasis
  ket: '|0⟩' | '|1⟩' | '|+⟩' | '|−⟩'
  analogy: 'H (0°)' | 'V (90°)' | '+45°' | '−45°'
  angleDeg: 0 | 90 | 45 | -45
  angleRad: number
  operatorFormula: string
  appliedGates: Array<'X' | 'H'>
  basisSymbol: '+' | '×'
}

export function getPrepareStateDescriptor(
  aliceBit: QubitBit,
  aliceBasis: QubitBasis
): PrepareStateDescriptor {
  if (aliceBasis === 'Z' && aliceBit === 0) {
    return {
      aliceBit,
      aliceBasis,
      ket: '|0⟩',
      analogy: 'H (0°)',
      angleDeg: 0,
      angleRad: 0,
      operatorFormula: 'H⁰ X⁰ |0⟩ = I |0⟩ = |0⟩',
      appliedGates: [],
      basisSymbol: '+'
    }
  }
  if (aliceBasis === 'Z' && aliceBit === 1) {
    return {
      aliceBit,
      aliceBasis,
      ket: '|1⟩',
      analogy: 'V (90°)',
      angleDeg: 90,
      angleRad: Math.PI / 2,
      operatorFormula: 'H⁰ X¹ |0⟩ = X |0⟩ = |1⟩',
      appliedGates: ['X'],
      basisSymbol: '+'
    }
  }
  if (aliceBasis === 'X' && aliceBit === 0) {
    return {
      aliceBit,
      aliceBasis,
      ket: '|+⟩',
      analogy: '+45°',
      angleDeg: 45,
      angleRad: Math.PI / 4,
      operatorFormula: 'H¹ X⁰ |0⟩ = H |0⟩ = |+⟩',
      appliedGates: ['H'],
      basisSymbol: '×'
    }
  }
  return {
    aliceBit,
    aliceBasis,
    ket: '|−⟩',
    analogy: '−45°',
    angleDeg: -45,
    angleRad: -Math.PI / 4,
    operatorFormula: 'H¹ X¹ |0⟩ = H X |0⟩ = |−⟩',
    appliedGates: ['X', 'H'],
    basisSymbol: '×'
  }
}

export interface ProcessStepState {
  stageIndex: 0 | 1 | 2 | 3
  activeLabel: string
  xGatePassed: number // 0..1
  hGatePassed: number // 0..1
  pulseX: number // -1..+1 normalized along wire
}

export function computeProcessStepState(
  progress: number,
  aliceBit: QubitBit,
  aliceBasis: QubitBasis
): ProcessStepState {
  const p = clamp01(progress)
  const xGatePassed = aliceBit === 1 ? smoothstep(0.24, 0.42, p) : 0
  const hGatePassed = aliceBasis === 'X' ? smoothstep(0.58, 0.76, p) : 0
  const pulseX = p * 2 - 1

  if (p < 0.22) {
    return { stageIndex: 0, activeLabel: 'INIT |0⟩', xGatePassed, hGatePassed, pulseX }
  }
  if (p < 0.54) {
    return {
      stageIndex: 1,
      activeLabel: aliceBit === 1 ? 'X GATE (180° FLIP)' : 'X SLOT (IDENTITY)',
      xGatePassed,
      hGatePassed,
      pulseX
    }
  }
  if (p < 0.84) {
    return {
      stageIndex: 2,
      activeLabel: aliceBasis === 'X' ? 'H GATE (90° TURN)' : 'H SLOT (IDENTITY)',
      xGatePassed,
      hGatePassed,
      pulseX
    }
  }
  return { stageIndex: 3, activeLabel: 'STATE READY', xGatePassed, hGatePassed, pulseX }
}

export function findNoEveHardwareCircuit(
  circuits: HardwareCircuitRecord[],
  aliceBit: QubitBit,
  aliceBasis: QubitBasis,
  bobBasis: QubitBasis
): HardwareCircuitRecord | null {
  return (
    circuits.find(
      c =>
        !c.eve_present &&
        c.alice_bit === aliceBit &&
        c.alice_basis === aliceBasis &&
        c.bob_basis === bobBasis
    ) ?? null
  )
}

export interface HardwareShotReplay {
  circuitName: string
  measuredBit: QubitBit
  isMatched: boolean
  isHardwareError: boolean
  count0: number
  count1: number
  totalShots: number
}

export function replayHardwareShotFromCircuit(
  circuit: HardwareCircuitRecord,
  drawOrdinal: number
): HardwareShotReplay {
  const count0 = circuit.bob_counts['0'] ?? 0
  const count1 = circuit.bob_counts['1'] ?? 0
  const totalShots = Math.max(1, count0 + count1)
  const seed = (2026041 + circuit.index * 7919 + drawOrdinal * 104729) >>> 0
  const rng = mulberry32(seed)
  const sampleIdx = Math.floor(rng() * totalShots)
  const measuredBit: QubitBit = sampleIdx < count0 ? 0 : 1
  const isMatched = circuit.alice_basis === circuit.bob_basis
  const isHardwareError = isMatched && measuredBit !== circuit.alice_bit

  return {
    circuitName: circuit.name,
    measuredBit,
    isMatched,
    isHardwareError,
    count0,
    count1,
    totalShots
  }
}

export interface EveDiagnosticGroup {
  wrongBits: number
  totalShots: number
  errorRate: number
  errorPercent: number
  stdErrorPercent: number
  circuitCount: number
}

export interface EveDiagnosticSummary {
  sameBasis: EveDiagnosticGroup
  wrongBasis: EveDiagnosticGroup
  combined: EveDiagnosticGroup
}

function summarizeEveGroup(wrongBits: number, totalShots: number, circuitCount: number): EveDiagnosticGroup {
  const errorRate = totalShots > 0 ? wrongBits / totalShots : 0
  const stdErr = totalShots > 0 ? Math.sqrt((errorRate * (1 - errorRate)) / totalShots) : 0
  return {
    wrongBits,
    totalShots,
    errorRate,
    errorPercent: errorRate * 100,
    stdErrorPercent: stdErr * 100,
    circuitCount
  }
}

/**
 * Dynamically computes Eve's matched-basis error breakdown directly from IBM raw_counts:
 * - sameBasis: Eve matched Alice's basis (mid-circuit readout/reset overhead)
 * - wrongBasis: Eve chose the opposite basis (~50% disturbance)
 * - combined: All Eve matched-basis circuits (~25% combined QBER)
 */
export function computeEveDiagnosticFromRawCounts(
  circuits: HardwareCircuitRecord[]
): EveDiagnosticSummary {
  let sameWrong = 0
  let sameTotal = 0
  let sameCount = 0

  let wrongWrong = 0
  let wrongTotal = 0
  let wrongCount = 0

  for (const c of circuits) {
    if (!c.eve_present) continue
    if (c.alice_basis !== c.bob_basis) continue
    const count0 = c.bob_counts['0'] ?? 0
    const count1 = c.bob_counts['1'] ?? 0
    const shots = count0 + count1
    const wrong = c.alice_bit === 0 ? count1 : count0

    if (c.eve_basis === c.alice_basis) {
      sameWrong += wrong
      sameTotal += shots
      sameCount++
    } else {
      wrongWrong += wrong
      wrongTotal += shots
      wrongCount++
    }
  }

  return {
    sameBasis: summarizeEveGroup(sameWrong, sameTotal, sameCount),
    wrongBasis: summarizeEveGroup(wrongWrong, wrongTotal, wrongCount),
    combined: summarizeEveGroup(sameWrong + wrongWrong, sameTotal + wrongTotal, sameCount + wrongCount)
  }
}

export interface MatchedShotPool {
  mode: DetectorPoolMode
  totalShots: number
  wrongBits: number
  okBits: number
  qber: number
  qberPercent: number
  deck: Uint8Array
}

/**
 * Builds a deterministic shuffled without-replacement shot deck directly from
 * recorded IBM hardware matched-basis aggregate counts.
 */
export function buildMatchedShotPool(
  circuits: HardwareCircuitRecord[],
  mode: DetectorPoolMode,
  seed: number
): MatchedShotPool {
  let wrongBits = 0
  let totalShots = 0

  for (const c of circuits) {
    const basesMatch = c.alice_basis === c.bob_basis
    if (!basesMatch) continue
    if (mode === 'no-eve' && c.eve_present) continue
    if (mode === 'eve' && !c.eve_present) continue

    const count0 = c.bob_counts['0'] ?? 0
    const count1 = c.bob_counts['1'] ?? 0
    const shots = count0 + count1
    const wrong = c.alice_bit === 0 ? count1 : count0
    wrongBits += wrong
    totalShots += shots
  }

  const deck = new Uint8Array(totalShots)
  for (let i = 0; i < wrongBits; i++) {
    deck[i] = 1
  }

  const rng = mulberry32(seed >>> 0)
  for (let i = totalShots - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = deck[i]
    deck[i] = deck[j]
    deck[j] = tmp
  }

  const qber = totalShots > 0 ? wrongBits / totalShots : 0
  return {
    mode,
    totalShots,
    wrongBits,
    okBits: Math.max(0, totalShots - wrongBits),
    qber,
    qberPercent: qber * 100,
    deck
  }
}

export interface DetectorPosterior {
  drawn: number
  errors: number
  sampleQberPercent: number
  logLikelihoodNoEve: number
  logLikelihoodEve: number
  pEvePosterior: number
  pNoEvePosterior: number
  confidencePercent: number
  favored: 'no-eve' | 'eve' | 'undecided'
}

/**
 * Computes exact log-space Binomial Bayesian posterior with 50/50 prior
 * from empirical IBM hardware matched-basis error rates (pNoEve, pEve).
 */
export function computeDetectorPosterior(
  drawn: number,
  errors: number,
  pNoEve: number,
  pEve: number
): DetectorPosterior {
  const n = Math.max(0, Math.floor(drawn))
  const k = Math.max(0, Math.min(n, Math.floor(errors)))
  const sampleQberPercent = n > 0 ? (k / n) * 100 : 0

  if (n === 0) {
    return {
      drawn: 0,
      errors: 0,
      sampleQberPercent: 0,
      logLikelihoodNoEve: 0,
      logLikelihoodEve: 0,
      pEvePosterior: 0.5,
      pNoEvePosterior: 0.5,
      confidencePercent: 50,
      favored: 'undecided'
    }
  }

  const p0 = Math.max(1e-9, Math.min(1 - 1e-9, pNoEve))
  const p1 = Math.max(1e-9, Math.min(1 - 1e-9, pEve))

  const ll0 = k * Math.log(p0) + (n - k) * Math.log(1 - p0)
  const ll1 = k * Math.log(p1) + (n - k) * Math.log(1 - p1)
  const diff = ll0 - ll1

  let pEvePosterior: number
  if (diff > 500) {
    pEvePosterior = 0
  } else if (diff < -500) {
    pEvePosterior = 1
  } else {
    pEvePosterior = 1 / (1 + Math.exp(diff))
  }

  const pNoEvePosterior = 1 - pEvePosterior
  const confidencePercent = Math.max(pEvePosterior, pNoEvePosterior) * 100
  const favored: 'no-eve' | 'eve' | 'undecided' =
    Math.abs(pEvePosterior - 0.5) < 1e-9
      ? 'undecided'
      : pEvePosterior > 0.5
        ? 'eve'
        : 'no-eve'

  return {
    drawn: n,
    errors: k,
    sampleQberPercent,
    logLikelihoodNoEve: ll0,
    logLikelihoodEve: ll1,
    pEvePosterior,
    pNoEvePosterior,
    confidencePercent,
    favored
  }
}

export function formatUtcTimestamp(isoUtc: string): string {
  const match = isoUtc.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/)
  if (match) return `${match[1]} ${match[2]} UTC`
  return isoUtc
}

export interface BaselineInteractiveState {
  aliceBit: QubitBit
  aliceBasis: QubitBasis
  processPlaying: boolean
  processManualProgress: number | null
  bobBasis: QubitBasis
  measureCollapsed: boolean
  measureDrawCount: number
  measureReplay: HardwareShotReplay | null
  eveBasisMode: EveBasisMode
  detectorRound: number
  detectorSecret: DetectorPoolMode
  detectorDrawnShots: number[]
  detectorGuess: DetectorPoolMode | null
  detectorWins: number
  detectorCompletedRounds: number
}
