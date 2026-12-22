import { useEffect, useRef, useState } from 'react'
import { POLARIZATION_STATES, type PolarizationId } from './polarization'
import type { ThemeMode } from './DiagnosticWidgets'
import { QKD_MODEL_DATA } from './threatClassifier'

interface Props {
  eveActive: boolean
  theme: ThemeMode
}

type Vec3 = [number, number, number]

const COUNT = 260

function buildTopologies(): Record<PolarizationId, Vec3[]> {
  const H: Vec3[] = []
  const V: Vec3[] = []
  const D: Vec3[] = []
  const A: Vec3[] = []

  for (let i = 0; i < COUNT; i++) {
    const t = i / COUNT
    const angle = (i * 2.39996) % (Math.PI * 2) // golden angle
    const ring = (i % 13) / 13
    const layer = ((i % 7) - 3) * 0.14

    // H (+0): Horizontal ribbed bar + dense circular core
    if (i < 90) {
      const r = 0.28 * Math.sqrt(i / 90)
      H.push([Math.cos(angle) * r, Math.sin(angle) * r, layer * 0.7])
    } else {
      const x = ((i - 90) / (COUNT - 90)) * 2 - 1
      const rib = ((i % 5) - 2) * 0.08
      H.push([x * 0.96, rib, Math.sin(x * Math.PI * 3) * 0.18])
    }

    // V (+1): 3D plus-sign cross of ribbed bars
    const arm = i % 3
    const u = (t * 2 - 1) * 0.95
    const w = ((i % 5) - 2) * 0.065
    if (arm === 0) V.push([w, u, Math.cos(u * 4) * 0.12])
    else if (arm === 1) V.push([u * 0.78, w, Math.sin(u * 4) * 0.12])
    else V.push([Math.cos(angle) * 0.34, Math.sin(angle) * 0.34, u * 0.35])

    // D (×0): 4-pointed diagonal pinwheel star (+45°) with core
    if (i < 80) {
      const r = 0.3 * Math.sqrt(i / 80)
      D.push([Math.cos(angle) * r, Math.sin(angle) * r, Math.sin(angle * 2) * 0.16])
    } else {
      const blade = i % 4
      const baseA = Math.PI / 4 + (blade * Math.PI) / 2
      const dist = 0.25 + ring * 0.72
      const spread = ((i % 7) - 3) * 0.032 * (1.2 - ring * 0.7)
      const px = Math.cos(baseA) * dist - Math.sin(baseA) * spread
      const py = Math.sin(baseA) * dist + Math.cos(baseA) * spread
      D.push([px, py, (ring - 0.5) * 0.26])
    }

    // A (×1): Octagonal geometric turbine (-45°)
    const spoke = i % 8
    const aAng = -Math.PI / 4 + (spoke * Math.PI) / 4
    const rOct = i < 70 ? 0.28 * Math.sqrt(i / 70) : 0.34 + ring * 0.62
    const twist = (ring - 0.5) * 0.32
    A.push([
      Math.cos(aAng + twist) * rOct,
      Math.sin(aAng + twist) * rOct,
      Math.cos(spoke * 2 + ring * 4) * 0.24
    ])
  }

  return { H, V, D, A }
}

const TOPOLOGIES = buildTopologies()

export default function PhotonCore({ eveActive, theme }: Props) {
  const [stateId, setStateId] = useState<PolarizationId>('D')
  const [localDisturb, setLocalDisturb] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointerRef = useRef({ x: 0, y: 0 })
  const currentPtsRef = useRef<Vec3[]>(TOPOLOGIES.D.map(p => [...p]))

  const disturbed = eveActive || localDisturb
  const current = POLARIZATION_STATES.find(s => s.id === stateId)!

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    let rafId = 0
    let rotY = 0.35
    const rotX = 0.22
    let t = 0
    let inView = true

    const draw = () => {
      if (!inView) {
        rafId = 0
        return
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || 360
      const h = canvas.clientHeight || 250
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const isDark = theme === 'dark'
      ctx.fillStyle = isDark
        ? disturbed ? '#1d1011' : '#141110'
        : disturbed ? '#cfc0bd' : '#c9c2b9'
      ctx.fillRect(0, 0, w, h)

      // Subtle architectural gridlines
      ctx.strokeStyle = isDark ? 'rgba(230, 223, 213, 0.06)' : 'rgba(30, 28, 26, 0.08)'
      ctx.lineWidth = 1
      for (let x = 24; x < w; x += 24) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }
      for (let y = 24; y < h; y += 24) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }

      const cx = w / 2
      const cy = h / 2
      const scale = Math.min(w, h) * 0.4

      // Morph current 3D points smoothly toward selected BB84 topology
      const target = TOPOLOGIES[stateId]
      const pts = currentPtsRef.current
      const lerpFactor = reducedMotion ? 1 : 0.11

      for (let i = 0; i < COUNT; i++) {
        pts[i][0] += (target[i][0] - pts[i][0]) * lerpFactor
        pts[i][1] += (target[i][1] - pts[i][1]) * lerpFactor
        pts[i][2] += (target[i][2] - pts[i][2]) * lerpFactor
      }

      const ry = rotY + pointerRef.current.x * 0.45
      const rx = rotX + pointerRef.current.y * 0.35
      const cosY = Math.cos(ry)
      const sinY = Math.sin(ry)
      const cosX = Math.cos(rx)
      const sinX = Math.sin(rx)

      // Outer reference ring
      ctx.strokeStyle = isDark ? 'rgba(230, 223, 213, 0.16)' : 'rgba(30, 28, 26, 0.22)'
      ctx.beginPath()
      ctx.arc(cx, cy, scale * 0.92, 0, Math.PI * 2)
      ctx.stroke()

      // Project & depth-sort 3D voxel beads
      const projected: { x: number; y: number; z: number; idx: number }[] = []
      for (let i = 0; i < COUNT; i++) {
        let [x, y, z] = pts[i]
        if (disturbed) {
          const jitter = reducedMotion ? 0.16 : 0.16 + 0.08 * Math.sin(t * 5 + i)
          x += Math.sin(i * 19.3 + t * 2) * jitter
          y += Math.cos(i * 11.7 + t * 2) * jitter
          z += Math.sin(i * 7.1 + t * 2) * jitter
        }
        // Rotate Y then X
        const x1 = x * cosY - z * sinY
        const z1 = x * sinY + z * cosY
        const y2 = y * cosX - z1 * sinX
        const z2 = y * sinX + z1 * cosX
        const persp = 2.6 / (2.6 - z2)
        projected.push({
          x: cx + x1 * scale * persp,
          y: cy - y2 * scale * persp,
          z: z2,
          idx: i
        })
      }

      projected.sort((a, b) => a.z - b.z)

      for (const p of projected) {
        const depth = Math.max(0.25, Math.min(1, (p.z + 1.1) / 2.2))
        const sz = 1.6 + depth * 2.1
        if (disturbed) {
          ctx.fillStyle = isDark
            ? `rgba(255, 108, 122, ${0.35 + depth * 0.6})`
            : `rgba(168, 36, 51, ${0.4 + depth * 0.55})`
        } else {
          ctx.fillStyle = isDark
            ? `rgba(230, 223, 213, ${0.28 + depth * 0.68})`
            : `rgba(30, 28, 26, ${0.3 + depth * 0.68})`
        }
        // Crisp square voxel beads matching the diagnostic theme
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz)
      }

      if (!reducedMotion && inView) {
        rotY += 0.008
        t += 0.025
        rafId = window.requestAnimationFrame(draw)
      }
    }

    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        entries => {
          const visible = entries[0]?.isIntersecting ?? true
          inView = visible
          if (visible && !rafId && !reducedMotion) {
            rafId = window.requestAnimationFrame(draw)
          }
        },
        { rootMargin: '120px 0px' }
      )
      observer.observe(canvas)
    }

    draw()
    return () => {
      observer?.disconnect()
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [stateId, disturbed, theme])

  const ds = QKD_MODEL_DATA

  return (
    <div
      className={`photon-core-instrument viewfinder-card ${disturbed ? 'is-disturbed' : ''}`}
      onMouseMove={e => {
        const rect = e.currentTarget.getBoundingClientRect()
        pointerRef.current = {
          x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
          y: ((e.clientY - rect.top) / rect.height - 0.5) * 2
        }
      }}
      onMouseLeave={() => {
        pointerRef.current = { x: 0, y: 0 }
      }}
    >
      <div className="instrument-corner tl" aria-hidden="true" />
      <div className="instrument-corner tr" aria-hidden="true" />
      <div className="instrument-corner bl" aria-hidden="true" />
      <div className="instrument-corner br" aria-hidden="true" />
      <div className="reg-mark" aria-hidden="true" />

      <div className="instrument-header">
        <span>CORE STABILITY // {current.ket}</span>
        <strong>{disturbed ? 'STATUS // DISTURBED' : `BASIS ${current.basis} · ${current.angle}`}</strong>
      </div>

      <canvas
        ref={canvasRef}
        className="photon-core-canvas"
        aria-label={`Interactive 3D point-cloud photon core showing ${current.name} state (${current.angle})`}
      />

      <div className="core-numeric-matrix" aria-label="Verified QKD telemetry readout">
        <span>DATASET // {ds.profile.rows.toLocaleString()} SESSIONS</span>
        <span>HELD-OUT ACC // {(ds.metrics.accuracy * 100).toFixed(2)}%</span>
        <span>NB DETECT // {(ds.metrics.binary.naiveBayes.detectionRate * 100).toFixed(1)}%</span>
        <span>QBER RULE // {(ds.metrics.binary.qberOnlyRule.detectionRate * 100).toFixed(1)}%</span>
      </div>

      <div className="instrument-controls">
        <div className="core-state-buttons" role="group" aria-label="Select photon polarization state">
          {POLARIZATION_STATES.map(s => (
            <button
              key={s.id}
              type="button"
              className={`core-pill ${stateId === s.id ? 'active' : ''}`}
              onClick={() => setStateId(s.id)}
              aria-pressed={stateId === s.id}
            >
              {s.symbol} {s.id} ({s.basis}{s.bit})
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`core-disturb-toggle ${disturbed ? 'active' : ''}`}
          onClick={() => setLocalDisturb(v => !v)}
          aria-pressed={disturbed}
        >
          {disturbed ? 'RESET CORE' : 'SIMULATE EVE'}
        </button>
      </div>
    </div>
  )
}
