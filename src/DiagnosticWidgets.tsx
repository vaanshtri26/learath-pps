import { useEffect, useRef } from 'react'
import type { SimulationResult } from './bb84'
import { QKD_MODEL_DATA } from './threatClassifier'

export type ThemeMode = 'dark' | 'light'

/**
 * Sparse architectural crosshair tick field (|, —, ·) that gently toggles
 * like a mechanical flip-dot display. Stays static under prefers-reduced-motion.
 */
export function BackgroundGridField({ theme }: { theme: ThemeMode }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const step = 48
    const glyphs = ['|', '—', '·', '·', '']
    let timer = 0

    const draw = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      ctx.font = '10px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = theme === 'dark' ? 'rgba(230, 223, 213, 0.11)' : 'rgba(30, 28, 26, 0.14)'

      const cols = Math.ceil(w / step)
      const rows = Math.ceil(h / step)
      const nowBucket = reducedMotion ? 1 : Math.floor(Date.now() / 1600)

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hash = Math.abs(Math.sin((r * 37 + c * 17 + nowBucket * 0.13) * 12.9898) * 43758.5453)
          const frac = hash - Math.floor(hash)
          if (frac > 0.24) continue
          const g = glyphs[Math.floor(frac * 20) % glyphs.length]
          if (g) ctx.fillText(g, c * step + 24, r * step + 24)
        }
      }
    }

    draw()
    if (!reducedMotion) {
      timer = window.setInterval(draw, 1600)
    }
    window.addEventListener('resize', draw)
    return () => {
      if (timer) window.clearInterval(timer)
      window.removeEventListener('resize', draw)
    }
  }, [theme])

  return <canvas ref={canvasRef} className="bg-crosshair-field" aria-hidden="true" />
}

/**
 * Stepped-block oscilloscope waveform visualizing real BB84 photon outcomes
 * (height = matched key bit / discarded / error pulse) or real dataset QBER
 * means across the 8 classes when no live simulation has been run yet.
 */
export function SteppedWaveform({ result }: { result: SimulationResult | null }) {
  const bars = result
    ? result.photons.slice(0, 32).map(p => ({
        id: `P${p.id}`,
        level: p.error ? 5 : p.matched ? 3 : 1,
        kind: p.error ? 'err' : p.matched ? 'ok' : 'muted'
      }))
    : Object.entries(QKD_MODEL_DATA.classMeans).map(([cls, vals]) => ({
        id: cls.slice(0, 4).toUpperCase(),
        level: Math.max(1, Math.min(5, Math.round(vals.QBER * 15))),
        kind: vals.QBER >= 0.15 ? 'err' : 'ok'
      }))

  return (
    <div className="stepped-waveform" aria-label="Diagnostic stepped-block telemetry waveform">
      <div className="waveform-meta">
        <span>{result ? `01 // PHOTON PULSE STREAM (FIRST ${bars.length})` : '01 // DATASET QBER PROFILE (8 CLASSES)'}</span>
        <span>{result ? `QBER // ${result.qber.toFixed(1)}%` : 'BASELINE // 8,000 ROWS'}</span>
      </div>
      <div className="waveform-grid">
        {bars.map((bar, idx) => (
          <div className="waveform-col" key={`${bar.id}-${idx}`} title={`${bar.id}`}>
            {[5, 4, 3, 2, 1].map(seg => (
              <i
                key={seg}
                className={seg <= bar.level ? `block-on block-${bar.kind}` : 'block-off'}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Pinned bottom diagnostic marquee ticker displaying live system & dataset status.
 * Pauses on hover and stops automatically under prefers-reduced-motion.
 */
export function TelemetryMarquee({
  result,
  eveEnabled,
  theme
}: {
  result: SimulationResult | null
  eveEnabled: boolean
  theme: ThemeMode
}) {
  const statusStr = result
    ? result.securityStatus === 'DISTURBANCE_DETECTED'
      ? 'STATUS // DISTURBANCE DETECTED'
      : `STATUS // RUN #${result.runId} COMPLETE`
    : 'STATUS // NOMINAL STANDBY'

  const qberStr = result ? `QBER // ${result.qber.toFixed(1)}%` : 'QBER // AWAITING RUN'
  const accStr = `DATASET // ${QKD_MODEL_DATA.profile.rows.toLocaleString()} ROWS · NB ACC ${(QKD_MODEL_DATA.metrics.accuracy * 100).toFixed(2)}%`
  const modeStr = `THEME // ${theme === 'dark' ? 'PHOSPHOR-CHARCOAL' : 'PAPER-STONE'}`
  const eveStr = `CHANNEL // ${eveEnabled ? 'EVE ARMED' : 'CLEAN'}`

  const line = `// Q-SHIELD // BB84 PROTOCOL // ${statusStr} // ${qberStr} // ${eveStr} // ${accStr} // ${modeStr} // EDUCATIONAL SIMULATOR // `

  return (
    <div className="telemetry-marquee" role="status" aria-label="System telemetry ticker">
      <div className="marquee-track">
        <span>{line}</span>
        <span aria-hidden="true">{line}</span>
      </div>
    </div>
  )
}
