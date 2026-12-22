import { useMemo } from 'react'
import { IBM_HARDWARE_RESULTS } from './ibmHardware'
import {
  BASELINE_PALETTE,
  computeEveDiagnosticFromRawCounts,
  computeEvidenceStage,
  computeProcessStepState,
  getPrepareStateDescriptor,
  mulberry32,
  orderEvidenceWells,
  type BaselineInteractiveState,
  type BaselineScene
} from './baselineStory'

export interface BaselineFallback2DProps {
  scene: BaselineScene
  sceneLocalProgress: number
  interactive: BaselineInteractiveState
  pointer: { nx: number; ny: number }
  specimenYaw: number
  specimenPitch: number
  reducedMotion: boolean
  isMobile: boolean
  hoveredWellIndex: number | null
  selectedWellIndex: number | null
  onHoverWell: (wellIndex: number | null) => void
  onSelectWell: (wellIndex: number) => void
}

function GlyphMatrixEye2D({
  pointer,
  isMobile
}: {
  pointer: { nx: number; ny: number }
  isMobile: boolean
}) {
  const cols = isMobile ? 25 : 37
  const rows = isMobile ? 13 : 19
  const gazeX = Math.max(-0.24, Math.min(0.24, pointer.nx * 0.24))
  const gazeY = Math.max(-0.15, Math.min(0.15, -pointer.ny * 0.15))

  const cells = useMemo(() => {
    const out: Array<{ key: string; glyph: string; color: string; opacity: number }> = []
    for (let r = 0; r < rows; r++) {
      const uy = 1 - (r / (rows - 1)) * 2
      for (let c = 0; c < cols; c++) {
        const ux = (c / (cols - 1)) * 2 - 1
        const lid = Math.max(0, 0.6 * (1 - ux * ux * 1.1))
        const absY = Math.abs(uy)
        const dx = ux - gazeX
        const dy = uy - gazeY
        const irisDist = Math.hypot(dx, dy * 1.3)
        const catchDist = Math.hypot(dx - 0.06, (dy - 0.05) * 1.2)

        let glyph = '·'
        let color: string = BASELINE_PALETTE.bgTaupeGrid
        let opacity = 0.55

        if (Math.abs(ux) < 0.94 && absY <= lid) {
          if (catchDist < 0.075) {
            glyph = '■'
            color = BASELINE_PALETTE.inkPrimary
            opacity = 1
          } else if (irisDist < 0.14) {
            glyph = '■'
            color = BASELINE_PALETTE.bgRecessed
            opacity = 1
          } else if (irisDist < 0.31) {
            glyph = irisDist < 0.22 ? '■' : '□'
            color = BASELINE_PALETTE.accentQuantum
            opacity = 0.98
          } else {
            glyph = '▪'
            color = BASELINE_PALETTE.inkSecondary
            opacity = 0.52
          }
        } else if (Math.abs(ux) < 0.96 && absY <= lid + 0.15) {
          glyph = absY <= lid + 0.08 ? '■' : '□'
          color = BASELINE_PALETTE.inkPrimary
          opacity = 0.92
        } else if (Math.abs(ux) < 0.98 && absY <= lid + 0.28) {
          glyph = '▪'
          color = BASELINE_PALETTE.borderHairline
          opacity = 0.7
        }

        out.push({ key: `${r}-${c}`, glyph, color, opacity })
      }
    }
    return out
  }, [cols, rows, gazeX, gazeY])

  return (
    <div
      className="bl-fallback-eye"
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      aria-label="2D glyph-matrix aperture eye tracking pointer"
    >
      {cells.map(cell => (
        <span key={cell.key} style={{ color: cell.color, opacity: cell.opacity }}>
          {cell.glyph}
        </span>
      ))}
    </div>
  )
}

function BlochSpecimen2D({
  yaw,
  pitch,
  calmVerdict = false
}: {
  yaw: number
  pitch: number
  calmVerdict?: boolean
}) {
  const cosY = Math.cos(yaw)
  const sinY = Math.sin(yaw)
  const cosP = Math.cos(pitch)
  const sinP = Math.sin(pitch)

  const project = (x: number, y: number, z: number) => {
    const rx = x * cosY + z * sinY
    const rz0 = -x * sinY + z * cosY
    const ry = y * cosP - rz0 * sinP
    const rz = y * sinP + rz0 * cosP
    return { px: 160 + rx * 95, py: 160 - ry * 95, depth: rz }
  }

  const shellDots = useMemo(() => {
    const pts: Array<{ x: number; y: number; z: number }> = []
    const count = 96
    const golden = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = golden * i
      pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r })
    }
    return pts
  }, [])

  const north = project(0, 1.05, 0)
  const south = project(0, -1.05, 0)

  return (
    <svg
      viewBox="0 0 320 320"
      className="bl-fallback-bloch"
      role="img"
      aria-label={
        calmVerdict
          ? '2D reassembled Bloch sphere in calm equilibrium'
          : '2D ordered-dither Bloch sphere illustration of superconducting qubit'
      }
    >
      <circle
        cx="160"
        cy="160"
        r="102"
        fill="none"
        stroke={calmVerdict ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      <ellipse
        cx="160"
        cy="160"
        rx="102"
        ry={Math.max(14, Math.abs(Math.sin(pitch)) * 68 + 18)}
        fill="none"
        stroke={calmVerdict ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderControl}
        strokeWidth="1"
      />
      <line
        x1={north.px}
        y1={north.py}
        x2={south.px}
        y2={south.py}
        stroke={BASELINE_PALETTE.accentQuantum}
        strokeWidth="2.4"
      />
      {shellDots.map((pt, i) => {
        const p = project(pt.x, pt.y, pt.z)
        const fill =
          p.depth > 0.35
            ? BASELINE_PALETTE.inkPrimary
            : p.depth > -0.15
              ? BASELINE_PALETTE.inkSecondary
              : BASELINE_PALETTE.bgTaupeGrid
        const size = p.depth > 0.25 ? 4.2 : 3.0
        return (
          <rect
            key={i}
            x={p.px - size / 2}
            y={p.py - size / 2}
            width={size}
            height={size}
            fill={fill}
            opacity={p.depth > -0.2 ? 0.92 : 0.45}
          />
        )
      })}
      <circle cx={north.px} cy={north.py} r="4.5" fill={BASELINE_PALETTE.inkPrimary} />
      <circle cx={south.px} cy={south.py} r="4.5" fill={BASELINE_PALETTE.inkPrimary} />
      <text
        x={north.px + 10}
        y={north.py + 4}
        fill={BASELINE_PALETTE.inkPrimary}
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
      >
        |0⟩
      </text>
      <text
        x={south.px + 10}
        y={south.py + 4}
        fill={BASELINE_PALETTE.inkPrimary}
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
      >
        |1⟩
      </text>
    </svg>
  )
}

function Prepare2D({ interactive }: { interactive: BaselineInteractiveState }) {
  const desc = getPrepareStateDescriptor(interactive.aliceBit, interactive.aliceBasis)
  const isZ = interactive.aliceBasis === 'Z'
  const rad = desc.angleRad
  const dx = Math.cos(rad) * 102
  const dy = -Math.sin(rad) * 102

  return (
    <svg
      viewBox="0 0 320 320"
      className="bl-fallback-bloch"
      role="img"
      aria-label={`Prepared BB84 state ${desc.ket} at ${desc.analogy} in ${interactive.aliceBasis} basis`}
    >
      {/* Z (+) Guide Ring */}
      <circle
        cx="160"
        cy="160"
        r="96"
        fill="none"
        stroke={isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={isZ ? 1.8 : 1}
      />
      <line
        x1="50"
        y1="160"
        x2="270"
        y2="160"
        stroke={isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={isZ ? 1.2 : 0.8}
        strokeDasharray="3 4"
      />
      <line
        x1="160"
        y1="50"
        x2="160"
        y2="270"
        stroke={isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={isZ ? 1.2 : 0.8}
        strokeDasharray="3 4"
      />

      {/* X (×) Guide Ring */}
      <circle
        cx="160"
        cy="160"
        r="112"
        fill="none"
        stroke={!isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={!isZ ? 1.8 : 1}
        strokeDasharray="4 4"
      />
      <line
        x1="82"
        y1="82"
        x2="238"
        y2="238"
        stroke={!isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={!isZ ? 1.2 : 0.8}
      />
      <line
        x1="82"
        y1="238"
        x2="238"
        y2="82"
        stroke={!isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline}
        strokeWidth={!isZ ? 1.2 : 0.8}
      />

      {/* Active State Vector Axis */}
      <line
        x1={160 - dx}
        y1={160 - dy}
        x2={160 + dx}
        y2={160 + dy}
        stroke={BASELINE_PALETTE.accentQuantum}
        strokeWidth="3.2"
      />
      <rect
        x={160 + dx - 5}
        y={160 + dy - 5}
        width="10"
        height="10"
        fill={BASELINE_PALETTE.inkPrimary}
      />
      <rect
        x={160 - dx - 4}
        y={160 - dy - 4}
        width="8"
        height="8"
        fill={BASELINE_PALETTE.accentQuantum}
      />
      <text
        x="160"
        y="296"
        textAnchor="middle"
        fill={BASELINE_PALETTE.inkPrimary}
        fontFamily="IBM Plex Mono, monospace"
        fontSize="12"
      >
        {desc.ket} · {desc.analogy} · BASIS {interactive.aliceBasis} ({desc.basisSymbol})
      </text>
    </svg>
  )
}

function Process2D({
  interactive,
  sceneLocalProgress
}: {
  interactive: BaselineInteractiveState
  sceneLocalProgress: number
}) {
  const effectiveP =
    interactive.processManualProgress !== null
      ? interactive.processManualProgress
      : sceneLocalProgress
  const proc = computeProcessStepState(effectiveP, interactive.aliceBit, interactive.aliceBasis)
  const pulseX = 36 + effectiveP * 268
  const arrowAngle = -Math.PI / 2 + proc.xGatePassed * Math.PI - proc.hGatePassed * (Math.PI / 2)
  const ax = Math.cos(arrowAngle) * 34
  const ay = Math.sin(arrowAngle) * 34

  return (
    <svg
      viewBox="0 0 340 240"
      className="bl-fallback-bloch"
      role="img"
      aria-label={`Quantum circuit wire with ${proc.activeLabel}`}
    >
      {/* Parted specimen shell arcs */}
      <path
        d="M 42 54 A 140 140 0 0 1 298 54"
        fill="none"
        stroke={BASELINE_PALETTE.borderHairline}
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <path
        d="M 42 186 A 140 140 0 0 0 298 186"
        fill="none"
        stroke={BASELINE_PALETTE.borderHairline}
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />

      {/* Horizontal quantum circuit wire */}
      <line
        x1="30"
        y1="120"
        x2="310"
        y2="120"
        stroke={BASELINE_PALETTE.accentQuantum}
        strokeWidth="2"
      />

      {/* X Gate Bracket */}
      <rect
        x="104"
        y="96"
        width="48"
        height="48"
        fill={BASELINE_PALETTE.bgRecessed}
        stroke={
          interactive.aliceBit === 1
            ? BASELINE_PALETTE.accentQuantum
            : BASELINE_PALETTE.borderHairline
        }
        strokeWidth="1.8"
      />
      <text
        x="128"
        y="125"
        textAnchor="middle"
        fill={
          interactive.aliceBit === 1
            ? BASELINE_PALETTE.inkPrimary
            : BASELINE_PALETTE.inkMuted
        }
        fontFamily="IBM Plex Mono, monospace"
        fontSize="14"
        fontWeight="700"
      >
        {interactive.aliceBit === 1 ? 'X' : 'I'}
      </text>

      {/* H Gate Bracket */}
      <rect
        x="188"
        y="96"
        width="48"
        height="48"
        fill={BASELINE_PALETTE.bgRecessed}
        stroke={
          interactive.aliceBasis === 'X'
            ? BASELINE_PALETTE.accentQuantum
            : BASELINE_PALETTE.borderHairline
        }
        strokeWidth="1.8"
      />
      <text
        x="212"
        y="125"
        textAnchor="middle"
        fill={
          interactive.aliceBasis === 'X'
            ? BASELINE_PALETTE.inkPrimary
            : BASELINE_PALETTE.inkMuted
        }
        fontFamily="IBM Plex Mono, monospace"
        fontSize="14"
        fontWeight="700"
      >
        {interactive.aliceBasis === 'X' ? 'H' : 'I'}
      </text>

      {/* Stepped pulse packet */}
      <rect x={pulseX - 18} y="116" width="8" height="8" fill={BASELINE_PALETTE.accentQuantum} opacity="0.5" />
      <rect x={pulseX - 7} y="113" width="14" height="14" fill={BASELINE_PALETTE.inkPrimary} />

      {/* Embedded state orientation dial */}
      <circle
        cx="170"
        cy="42"
        r="24"
        fill={BASELINE_PALETTE.bgRecessed}
        stroke={BASELINE_PALETTE.borderControl}
        strokeWidth="1"
      />
      <line
        x1="170"
        y1="42"
        x2={170 + ax * 0.62}
        y2={42 + ay * 0.62}
        stroke={BASELINE_PALETTE.accentQuantum}
        strokeWidth="2.4"
      />
      <circle cx={170 + ax * 0.62} cy={42 + ay * 0.62} r="3" fill={BASELINE_PALETTE.inkPrimary} />
      <text
        x="170"
        y="214"
        textAnchor="middle"
        fill={BASELINE_PALETTE.inkSecondary}
        fontFamily="IBM Plex Mono, monospace"
        fontSize="11"
      >
        {proc.activeLabel}
      </text>
    </svg>
  )
}

function Measure2D({ interactive }: { interactive: BaselineInteractiveState }) {
  const collapsed = interactive.measureCollapsed
  const isErr = Boolean(collapsed && interactive.measureReplay?.isHardwareError)
  const bitText =
    collapsed && interactive.measureReplay !== null
      ? String(interactive.measureReplay.measuredBit)
      : '?'

  return (
    <svg
      viewBox="0 0 320 320"
      className="bl-fallback-bloch"
      role="img"
      aria-label={collapsed ? `Collapsed measurement result ${bitText}` : 'Uncollapsed qubit superposition'}
    >
      <rect
        x={collapsed ? 104 : 62}
        y={collapsed ? 104 : 62}
        width={collapsed ? 112 : 196}
        height={collapsed ? 112 : 196}
        rx="4"
        fill={isErr ? 'rgba(239, 101, 64, 0.12)' : collapsed ? 'rgba(120, 183, 194, 0.12)' : BASELINE_PALETTE.bgElevated}
        stroke="none"
      />
      {collapsed ? (
        <>
          <rect
            x="151"
            y="151"
            width="18"
            height="18"
            fill={BASELINE_PALETTE.inkPrimary}
            stroke={isErr ? BASELINE_PALETTE.accentVermilion : BASELINE_PALETTE.accentQuantum}
            strokeWidth="2"
          />
          <text
            x="160"
            y="256"
            textAnchor="middle"
            fill={isErr ? BASELINE_PALETTE.accentVermilion : BASELINE_PALETTE.accentQuantum}
            fontFamily="IBM Plex Mono, monospace"
            fontSize="12"
            fontWeight="700"
          >
            COLLAPSED BIT: {bitText}
          </text>
        </>
      ) : (
        <>
          <circle
            cx="160"
            cy="160"
            r="72"
            fill="none"
            stroke={BASELINE_PALETTE.accentQuantum}
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <line x1="160" y1="88" x2="160" y2="232" stroke={BASELINE_PALETTE.accentQuantum} strokeWidth="2" />
          <text
            x="160"
            y="286"
            textAnchor="middle"
            fill={BASELINE_PALETTE.inkSecondary}
            fontFamily="IBM Plex Mono, monospace"
            fontSize="11"
          >
            SUPERPOSITION READY · BOB BASIS {interactive.bobBasis}
          </text>
        </>
      )}
    </svg>
  )
}

function Intruder2D({ interactive }: { interactive: BaselineInteractiveState }) {
  const eveDiag = useMemo(
    () => computeEveDiagnosticFromRawCounts(IBM_HARDWARE_RESULTS.raw_counts),
    []
  )
  const isWrong = interactive.eveBasisMode === 'wrong'
  const errRate = isWrong ? eveDiag.wrongBasis.errorRate : eveDiag.sameBasis.errorRate

  const dots = useMemo(() => {
    const rng = mulberry32(2026055)
    const out: Array<{ x: number; y: number; side: 'left' | 'right'; seed: number }> = []
    for (let i = 0; i < 48; i++) {
      const side = i < 24 ? 'left' : 'right'
      const bx = side === 'left' ? 52 + rng() * 82 : 186 + rng() * 82
      const by = 64 + rng() * 112
      out.push({ x: bx, y: by, side, seed: rng() })
    }
    return out
  }, [])

  return (
    <svg
      viewBox="0 0 320 240"
      className="bl-fallback-bloch"
      role="img"
      aria-label={`Eve interception diagram in ${isWrong ? 'wrong basis' : 'same basis'} mode`}
    >
      {/* Snapped wire */}
      <line x1="20" y1="120" x2="140" y2="120" stroke={BASELINE_PALETTE.accentQuantum} strokeWidth="2.2" />
      <line
        x1="180"
        y1="120"
        x2="300"
        y2="120"
        stroke={isWrong ? BASELINE_PALETTE.accentVermilion : BASELINE_PALETTE.accentQuantum}
        strokeWidth="2.2"
      />

      {/* Vermilion viewfinder clamp */}
      <path
        d="M 142 62 L 178 62 L 178 96 L 166 108 M 142 62 L 142 96 L 154 108 M 160 22 L 160 62"
        fill="none"
        stroke={BASELINE_PALETTE.accentVermilion}
        strokeWidth="2"
      />
      <path
        d="M 142 178 L 178 178 L 178 144 L 166 132 M 142 178 L 142 144 L 154 132 M 160 218 L 160 178"
        fill="none"
        stroke={BASELINE_PALETTE.accentVermilion}
        strokeWidth="2"
      />

      {/* Fractured voxels */}
      {dots.map((d, i) => {
        const disturbed = d.side === 'right' && d.seed < errRate
        const dx = disturbed && isWrong ? (d.seed - 0.25) * 32 : 0
        const dy = disturbed && isWrong ? (d.seed - 0.25) * 28 : 0
        return (
          <rect
            key={i}
            x={d.x + dx}
            y={d.y + dy}
            width="5"
            height="5"
            fill={
              disturbed
                ? BASELINE_PALETTE.accentVermilion
                : d.side === 'left'
                  ? BASELINE_PALETTE.inkPrimary
                  : BASELINE_PALETTE.accentQuantum
            }
          />
        )
      })}
    </svg>
  )
}

function DetectorStrip2D({ interactive }: { interactive: BaselineInteractiveState }) {
  const shots = interactive.detectorDrawnShots
  const totalSlots = 120
  return (
    <div className="bl-fb-detector-strip" aria-label="2D stepped punch-tape strip of drawn shots">
      <div className="bl-fb-detector-grid">
        {Array.from({ length: totalSlots }, (_, idx) => {
          const drawn = idx < shots.length
          const isErr = drawn && shots[idx] === 1
          return (
            <span
              key={idx}
              className={`bl-fb-det-tile ${drawn ? (isErr ? 'is-err' : 'is-ok') : 'is-empty'}`}
            />
          )
        })}
      </div>
    </div>
  )
}

export default function BaselineFallback2D({
  scene,
  sceneLocalProgress,
  interactive,
  pointer,
  specimenYaw,
  specimenPitch,
  reducedMotion,
  isMobile,
  hoveredWellIndex,
  selectedWellIndex,
  onHoverWell,
  onSelectWell
}: BaselineFallback2DProps) {
  const wells = useMemo(() => orderEvidenceWells(IBM_HARDWARE_RESULTS.raw_counts), [])
  const evStage = computeEvidenceStage(reducedMotion ? 1 : sceneLocalProgress)

  return (
    <div className="bl-fallback-stage">

      {scene.index === 0 && (
        <div className="bl-fallback-center">
          <GlyphMatrixEye2D pointer={pointer} isMobile={isMobile} />
        </div>
      )}

      {scene.index === 1 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <BlochSpecimen2D yaw={specimenYaw} pitch={specimenPitch} />
        </div>
      )}

      {scene.index === 2 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <Prepare2D interactive={interactive} />
        </div>
      )}

      {scene.index === 3 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <Process2D interactive={interactive} sceneLocalProgress={sceneLocalProgress} />
        </div>
      )}

      {scene.index === 4 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <Measure2D interactive={interactive} />
        </div>
      )}

      {scene.index === 5 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <Intruder2D interactive={interactive} />
        </div>
      )}

      {scene.index === 6 && (
        <div className="bl-fallback-evidence" aria-label="2D 24-well IBM hardware shot heatmap">
          <div className="bl-fallback-wells-grid">
            {wells.map(w => {
              const matched = w.circuit.bases_match
              const wrongPct = w.errorPercent
              const isDimmed = evStage.sortT > 0.35 && !matched && selectedWellIndex !== w.wellIndex
              const isActive = selectedWellIndex === w.wellIndex || hoveredWellIndex === w.wellIndex
              return (
                <button
                  key={w.wellIndex}
                  type="button"
                  className={`bl-fb-well ${matched ? 'is-matched' : 'is-mismatched'} ${isDimmed ? 'is-dimmed' : ''} ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => onHoverWell(w.wellIndex)}
                  onMouseLeave={() => onHoverWell(null)}
                  onClick={() => onSelectWell(w.wellIndex)}
                  aria-label={`Inspect well ${w.wellIndex + 1}: ${w.circuit.name}, ${w.wrongBits} of ${w.shots} wrong`}
                >
                  <span className="bl-fb-well-bar" aria-hidden="true">
                    {matched ? (
                      <>
                        <i
                          className="bl-fb-seg-ok"
                          style={{ width: `${Math.max(0, 100 - wrongPct)}%` }}
                        />
                        <i
                          className="bl-fb-seg-err"
                          style={{ width: `${Math.min(100, wrongPct)}%` }}
                        />
                      </>
                    ) : (
                      <i className="bl-fb-seg-mismatch" style={{ width: '100%' }} />
                    )}
                  </span>
                  <span className="bl-fb-well-meta">
                    <em>W{String(w.wellIndex + 1).padStart(2, '0')}</em>
                    <b>{wrongPct.toFixed(1)}%</b>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {scene.index === 7 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <DetectorStrip2D interactive={interactive} />
        </div>
      )}

      {scene.index === 8 && (
        <div className="bl-fallback-center bl-fallback-shift-right">
          <BlochSpecimen2D yaw={specimenYaw} pitch={specimenPitch} calmVerdict />
        </div>
      )}
    </div>
  )
}
