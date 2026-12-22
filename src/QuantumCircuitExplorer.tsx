import { useEffect, useState } from 'react'
import type { Basis } from './bb84'

export interface CircuitProps {
  compact?: boolean
  initialBit?: 0 | 1
  initialAliceBasis?: Basis
  initialBobBasis?: Basis
  initialEve?: boolean
}

const STEP_LABELS = [
  '0. Initialize |0⟩',
  '1. Alice X Gate (Bit)',
  '2. Alice H Gate (Basis)',
  '3. Quantum Channel',
  '4. Eve Intercept-Resend',
  '5. Bob Basis Rotation (H)',
  '6. Measurement (M)',
  '7. Classical Basis Sifting'
] as const

function preparedStateLabel(bit: 0 | 1, basis: Basis) {
  if (basis === '+') {
    return bit === 0 ? '|0⟩ (H · 0°)' : '|1⟩ (V · 90°)'
  }
  return bit === 0 ? '|+⟩ (+45°)' : '|−⟩ (−45°)'
}

function operatorFormula(bit: 0 | 1, basis: Basis) {
  const theta = basis === '×' ? 1 : 0
  return `H^${theta} X^${bit} |0⟩`
}

function randomBit(): 0 | 1 {
  return Math.random() < 0.5 ? 0 : 1
}

export default function QuantumCircuitExplorer({
  compact = false,
  initialBit = 1,
  initialAliceBasis = '×',
  initialBobBasis = '×',
  initialEve = false
}: CircuitProps) {
  const [aliceBit, setAliceBit] = useState<0 | 1>(initialBit)
  const [aliceBasis, setAliceBasis] = useState<Basis>(initialAliceBasis)
  const [bobBasis, setBobBasis] = useState<Basis>(initialBobBasis)
  const [eveEnabled, setEveEnabled] = useState(initialEve)
  const [eveBasis, setEveBasis] = useState<Basis>('+')
  const [eveOutcome, setEveOutcome] = useState<0 | 1>(0)
  const [bobOutcome, setBobOutcome] = useState<0 | 1>(initialBit)
  const [activeStep, setActiveStep] = useState(6)
  const [playing, setPlaying] = useState(false)

  const xActive = aliceBit === 1
  const aliceHActive = aliceBasis === '×'
  const bobHActive = bobBasis === '×'
  const basesMatch = aliceBasis === bobBasis

  // Recompute realistic measurement outcome whenever circuit configuration changes
  const evaluateCircuit = (
    bit: 0 | 1,
    aBasis: Basis,
    bBasis: Basis,
    eve: boolean,
    eBasis: Basis
  ) => {
    let channelBit: 0 | 1 = bit
    let channelBasis: Basis = aBasis
    let nextEveBit: 0 | 1 = bit

    if (eve) {
      nextEveBit = eBasis === aBasis ? bit : randomBit()
      channelBit = nextEveBit
      channelBasis = eBasis
    }

    const nextBobBit: 0 | 1 =
      bBasis === channelBasis ? channelBit : randomBit()

    setEveOutcome(nextEveBit)
    setBobOutcome(nextBobBit)
  }

  // Step-by-step playback timer
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      setActiveStep(prev => {
        const next = prev + 1
        // Skip step 4 (Eve) visually when Eve is OFF
        if (next === 4 && !eveEnabled) return 5
        if (next >= STEP_LABELS.length) {
          setPlaying(false)
          return STEP_LABELS.length - 1
        }
        return next
      })
    }, 900)
    return () => window.clearInterval(timer)
  }, [playing, eveEnabled])

  const handleStep = () => {
    setPlaying(false)
    setActiveStep(prev => {
      let next = (prev + 1) % STEP_LABELS.length
      if (next === 4 && !eveEnabled) next = 5
      return next
    })
  }

  const handleReset = () => {
    setPlaying(false)
    setActiveStep(0)
    evaluateCircuit(aliceBit, aliceBasis, bobBasis, eveEnabled, eveBasis)
  }

  const handleRunToggle = () => {
    if (!playing && activeStep >= STEP_LABELS.length - 1) {
      setActiveStep(0)
      evaluateCircuit(aliceBit, aliceBasis, bobBasis, eveEnabled, eveBasis)
    }
    setPlaying(p => !p)
  }

  const explainStep = () => {
    switch (activeStep) {
      case 0:
        return 'Qubit wire initializes in the computational ground state |0⟩ (Horizontal polarization H in the optical model).'
      case 1:
        return xActive
          ? 'Alice encodes bit 1: the Pauli-X gate flips |0⟩ → |1⟩ (Vertical polarization V).'
          : 'Alice encodes bit 0: the X gate is bypassed, leaving the state in |0⟩.'
      case 2:
        return aliceHActive
          ? `Alice selects Diagonal X (×) basis: the Hadamard (H) gate rotates ${xActive ? '|1⟩ → |−⟩ (−45°)' : '|0⟩ → |+⟩ (+45°)'}. Order: X then H (${operatorFormula(aliceBit, aliceBasis)}).`
          : 'Alice selects Rectilinear Z (+) basis: no Hadamard gate is applied; the qubit remains in the computational basis.'
      case 3:
        return `Prepared state ${preparedStateLabel(aliceBit, aliceBasis)} travels along the quantum channel wire toward Bob.`
      case 4:
        return eveEnabled
          ? `Eve intercepts mid-channel, measures in ${eveBasis === '+' ? 'Z (+)' : 'X (×)'} (getting bit ${eveOutcome}), and resends ${preparedStateLabel(eveOutcome, eveBasis)}. ${eveBasis !== aliceBasis ? 'Her basis differed from Alice — introducing disturbance!' : 'Her basis happened to match Alice.'}`
          : 'Eve is disabled — the qubit passes undisturbed through the quantum channel.'
      case 5:
        return bobHActive
          ? 'Bob selects Diagonal X (×) basis: he applies a Hadamard (H) gate before measurement to rotate X states back into the Z computational basis.'
          : 'Bob selects Rectilinear Z (+) basis: he measures directly in the computational basis without an H gate.'
      case 6:
        return `Measurement (M) collapses the qubit into classical bit ${bobOutcome}. ${basesMatch && !eveEnabled ? 'Bases matched with no Eve → guaranteed match with Alice!' : !basesMatch ? 'Bases mismatched → 50/50 probabilistic result.' : 'Eve intercepted → error possible even when Alice & Bob matched!'}`
      default:
        return basesMatch
          ? `Classical channel compares bases only (A:${aliceBasis === '+' ? 'Z' : 'X'} == B:${bobBasis === '+' ? 'Z' : 'X'}) — bit ${bobOutcome} is RETAINED in the sifted key${bobOutcome !== aliceBit ? ' (ERROR introduced by Eve!)' : ''}.`
          : `Classical channel compares bases only (A:${aliceBasis === '+' ? 'Z' : 'X'} ≠ B:${bobBasis === '+' ? 'Z' : 'X'}) — event is DISCARDED without revealing secret bits.`
    }
  }

  return (
    <div className={`qc-explorer ${compact ? 'is-compact' : ''}`} aria-label="Interactive BB84 Quantum Circuit Explorer">
      <div className="qc-header">
        <div>
          <p className="qc-eyebrow">ABSTRACT QUBIT-CIRCUIT MODEL // {operatorFormula(aliceBit, aliceBasis)}</p>
          <h3>BB84 Preparation, Channel &amp; Measurement Circuit</h3>
        </div>
        <div className="qc-state-chip">
          <span>PREPARED:</span>
          <strong>{preparedStateLabel(aliceBit, aliceBasis)}</strong>
        </div>
      </div>

      {/* Controls */}
      <div className="qc-controls">
        <div className="qc-ctrl-group">
          <span>ALICE BIT (b)</span>
          <div className="qc-btn-row">
            {([0, 1] as const).map(b => (
              <button
                key={b}
                type="button"
                className={`qc-pill ${aliceBit === b ? 'active' : ''}`}
                onClick={() => {
                  setAliceBit(b)
                  evaluateCircuit(b, aliceBasis, bobBasis, eveEnabled, eveBasis)
                }}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        <div className="qc-ctrl-group">
          <span>ALICE BASIS (θ)</span>
          <div className="qc-btn-row">
            <button
              type="button"
              className={`qc-pill ${aliceBasis === '+' ? 'active' : ''}`}
              onClick={() => {
                setAliceBasis('+')
                evaluateCircuit(aliceBit, '+', bobBasis, eveEnabled, eveBasis)
              }}
            >
              Z (+)
            </button>
            <button
              type="button"
              className={`qc-pill ${aliceBasis === '×' ? 'active' : ''}`}
              onClick={() => {
                setAliceBasis('×')
                evaluateCircuit(aliceBit, '×', bobBasis, eveEnabled, eveBasis)
              }}
            >
              X (×)
            </button>
          </div>
        </div>

        <div className="qc-ctrl-group">
          <span>BOB BASIS</span>
          <div className="qc-btn-row">
            <button
              type="button"
              className={`qc-pill ${bobBasis === '+' ? 'active' : ''}`}
              onClick={() => {
                setBobBasis('+')
                evaluateCircuit(aliceBit, aliceBasis, '+', eveEnabled, eveBasis)
              }}
            >
              Z (+)
            </button>
            <button
              type="button"
              className={`qc-pill ${bobBasis === '×' ? 'active' : ''}`}
              onClick={() => {
                setBobBasis('×')
                evaluateCircuit(aliceBit, aliceBasis, '×', eveEnabled, eveBasis)
              }}
            >
              X (×)
            </button>
          </div>
        </div>

        <div className="qc-ctrl-group">
          <span>EVE INTERCEPT</span>
          <div className="qc-btn-row">
            <button
              type="button"
              className={`qc-pill ${eveEnabled ? 'is-alert' : ''}`}
              onClick={() => {
                const next = !eveEnabled
                setEveEnabled(next)
                evaluateCircuit(aliceBit, aliceBasis, bobBasis, next, eveBasis)
              }}
            >
              {eveEnabled ? 'EVE: ON' : 'EVE: OFF'}
            </button>
            {eveEnabled && (
              <button
                type="button"
                className="qc-pill"
                onClick={() => {
                  const nextB: Basis = eveBasis === '+' ? '×' : '+'
                  setEveBasis(nextB)
                  evaluateCircuit(aliceBit, aliceBasis, bobBasis, eveEnabled, nextB)
                }}
              >
                EVE BASIS: {eveBasis === '+' ? 'Z' : 'X'}
              </button>
            )}
          </div>
        </div>

        <div className="qc-ctrl-group qc-playback">
          <span>STEP CIRCUIT</span>
          <div className="qc-btn-row">
            <button type="button" className="qc-pill active" onClick={handleRunToggle}>
              {playing ? '⏸ PAUSE' : '▶ RUN'}
            </button>
            <button type="button" className="qc-pill" onClick={handleStep}>
              STEP →
            </button>
            <button type="button" className="qc-pill" onClick={handleReset}>
              ↺ RESET
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Responsive SVG Quantum Circuit Diagram */}
      <div className="qc-svg-scroll">
        <svg
          viewBox="0 0 980 230"
          className="qc-svg"
          role="img"
          aria-label={`BB84 quantum circuit for ${operatorFormula(aliceBit, aliceBasis)} with Bob in ${bobBasis === '+' ? 'Z' : 'X'} basis`}
        >
          {/* Background zone bands */}
          <rect x="65" y="14" width="215" height="122" fill="rgba(200,157,84,0.06)" stroke="rgba(200,157,84,0.28)" strokeDasharray="4 4" />
          <text x="76" y="32" className="qc-zone-label">ALICE PREPARATION</text>

          <rect x="305" y="14" width="250" height="122" fill={eveEnabled ? 'rgba(224,86,86,0.08)' : 'rgba(122,215,240,0.05)'} stroke={eveEnabled ? 'rgba(224,86,86,0.45)' : 'rgba(122,215,240,0.25)'} strokeDasharray="4 4" />
          <text x="316" y="32" className="qc-zone-label">{eveEnabled ? 'CHANNEL + EVE INTERCEPT' : 'QUANTUM CHANNEL'}</text>

          <rect x="580" y="14" width="250" height="122" fill="rgba(184,115,68,0.07)" stroke="rgba(184,115,68,0.32)" strokeDasharray="4 4" />
          <text x="591" y="32" className="qc-zone-label">BOB MEASUREMENT</text>

          {/* Quantum wire label & line */}
          <text x="16" y="84" className="qc-wire-tag">q₀ |0⟩</text>
          <line
            x1="68"
            y1="80"
            x2="860"
            y2="80"
            stroke={activeStep >= 0 ? '#7ad7f0' : 'rgba(232,237,231,0.3)'}
            strokeWidth="2.5"
          />

          {/* Active signal pulse along quantum wire */}
          {activeStep <= 6 && (
            <circle
              cx={[78, 132, 224, 345, 430, 640, 760][activeStep]}
              cy="80"
              r="7"
              fill={activeStep === 4 && eveEnabled ? '#e05656' : '#7ad7f0'}
              opacity="0.95"
            />
          )}

          {/* Gate 1: Alice Pauli-X (Bit 1) */}
          <g className={`qc-gate ${xActive ? 'is-on' : 'is-off'} ${activeStep === 1 ? 'is-active' : ''}`}>
            <rect x="108" y="56" width="48" height="48" rx="2" />
            <text x="132" y="86" textAnchor="middle" className="qc-gate-text">X</text>
            <text x="132" y="122" textAnchor="middle" className="qc-sub-label">
              {xActive ? 'b=1 (ON)' : 'b=0 (SKIP)'}
            </text>
          </g>

          {/* Gate 2: Alice Hadamard H (Diagonal X basis) */}
          <g className={`qc-gate ${aliceHActive ? 'is-on' : 'is-off'} ${activeStep === 2 ? 'is-active' : ''}`}>
            <rect x="200" y="56" width="48" height="48" rx="2" />
            <text x="224" y="86" textAnchor="middle" className="qc-gate-text">H</text>
            <text x="224" y="122" textAnchor="middle" className="qc-sub-label">
              {aliceHActive ? 'X basis (ON)' : 'Z basis (SKIP)'}
            </text>
          </g>

          {/* Eve Intercept & Resend Stage */}
          {eveEnabled ? (
            <g className={`qc-gate is-eve ${activeStep === 4 ? 'is-active' : ''}`}>
              <rect x="355" y="52" width="150" height="56" rx="2" />
              <text x="430" y="76" textAnchor="middle" className="qc-gate-text-sm">EVE: M({eveBasis === '+' ? 'Z' : 'X'}) → RESEND</text>
              <text x="430" y="96" textAnchor="middle" className="qc-sub-label">
                bit={eveOutcome} · {eveBasis !== aliceBasis ? 'DISTURBED' : 'MATCHED'}
              </text>
            </g>
          ) : (
            <text x="430" y="72" textAnchor="middle" className="qc-sub-label">
              {preparedStateLabel(aliceBit, aliceBasis)}
            </text>
          )}

          {/* Gate 3: Bob Hadamard H (if X basis) */}
          <g className={`qc-gate ${bobHActive ? 'is-on' : 'is-off'} ${activeStep === 5 ? 'is-active' : ''}`}>
            <rect x="616" y="56" width="48" height="48" rx="2" />
            <text x="640" y="86" textAnchor="middle" className="qc-gate-text">H</text>
            <text x="640" y="122" textAnchor="middle" className="qc-sub-label">
              {bobHActive ? 'X meas (ON)' : 'Z meas (SKIP)'}
            </text>
          </g>

          {/* Gate 4: Bob Measurement M */}
          <g className={`qc-gate is-measure ${activeStep === 6 ? 'is-active' : ''}`}>
            <rect x="730" y="56" width="60" height="48" rx="2" />
            <text x="760" y="86" textAnchor="middle" className="qc-gate-text">M</text>
            <text x="760" y="122" textAnchor="middle" className="qc-sub-label">MEASURE</text>
          </g>

          {/* Classical Output Bit */}
          <line x1="790" y1="77" x2="862" y2="77" stroke="#e8a84a" strokeWidth="1.6" />
          <line x1="790" y1="83" x2="862" y2="83" stroke="#e8a84a" strokeWidth="1.6" />
          <rect x="862" y="58" width="98" height="44" fill="rgba(232,168,74,0.12)" stroke="#e8a84a" />
          <text x="911" y="78" textAnchor="middle" className="qc-gate-text-sm">BIT = {bobOutcome}</text>
          <text x="911" y="94" textAnchor="middle" className="qc-sub-label">CLASSICAL OUT</text>

          {/* Separate Authenticated Classical Channel (Basis Reconciliation / Sifting) */}
          <text x="16" y="182" className="qc-wire-tag-muted">c  AUTH</text>
          <line x1="68" y1="176" x2="862" y2="176" stroke="#c89d54" strokeWidth="1.4" strokeDasharray="6 4" />
          <line x1="68" y1="181" x2="862" y2="181" stroke="#c89d54" strokeWidth="1.4" strokeDasharray="6 4" />

          {/* Vertical classical basis announcements (no secret bits sent!) */}
          <line x1="224" y1="136" x2="224" y2="176" stroke="#c89d54" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="224" cy="178" r="4" fill="#c89d54" />
          <line x1="640" y1="136" x2="640" y2="176" stroke="#c89d54" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="640" cy="178" r="4" fill="#c89d54" />

          <rect
            x="332"
            y="156"
            width="290"
            height="46"
            fill={activeStep === 7 ? 'rgba(200,157,84,0.22)' : 'rgba(14,31,24,0.88)'}
            stroke={basesMatch ? '#7ad7f0' : '#c89d54'}
          />
          <text x="477" y="176" textAnchor="middle" className="qc-gate-text-sm">
            CLASSICAL SIFTING: A({aliceBasis === '+' ? 'Z' : 'X'}) vs B({bobBasis === '+' ? 'Z' : 'X'})
          </text>
          <text x="477" y="193" textAnchor="middle" className="qc-sub-label">
            {basesMatch ? `BASES MATCH → KEEP BIT ${bobOutcome}` : 'BASES DIFFER → DISCARD EVENT'}
          </text>
        </svg>
      </div>

      {/* Active Gate Plain-Language Explanation */}
      <div className="qc-readout">
        <span className="qc-step-badge">{STEP_LABELS[activeStep]}</span>
        <p>{explainStep()}</p>
      </div>
      <p className="qc-disclaimer">
        Abstract qubit-circuit model of BB84 preparation (<code>X</code> then <code>H</code>) and measurement.
        Physical BB84 implementations described elsewhere use polarized photons rather than superconducting/gate hardware.
      </p>
    </div>
  )
}
