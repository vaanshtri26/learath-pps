import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import './baseline.css'
import { simulateBB84, type AttackMode, type SimulationResult } from './bb84'
import { IBM_HARDWARE_RESULTS } from './ibmHardware'
import {
  BASELINE_SCENES,
  buildMatchedShotPool,
  clamp01,
  detectWebGLSupport,
  findActiveSceneIndex,
  findNoEveHardwareCircuit,
  getSceneLocalProgress,
  mulberry32,
  replayHardwareShotFromCircuit,
  type BaselineInteractiveState,
  type DetectorPoolMode,
  type EveBasisMode,
  type QubitBasis,
  type QubitBit
} from './baselineStory'
import type {
  BaselineScrollRef,
  PointerTrackRef,
  SpecimenRotationRef
} from './BaselineStage3D'
import BaselineFallback2D from './BaselineFallback2D'
import BaselineHud from './BaselineHud'
import QuantumStateLab, { type LabModuleTab } from './QuantumStateLab'
import WebGLErrorBoundary from './WebGLErrorBoundary'

const BaselineStage3D = lazy(() => import('./BaselineStage3D'))

const INITIAL_SPECIMEN_YAW = 0.45
const INITIAL_SPECIMEN_PITCH = 0.22
const DETECTOR_MAX_SHOTS = 120

function pickDetectorSecretForRound(round: number): DetectorPoolMode {
  const rng = mulberry32((2026071 + round * 104729) >>> 0)
  return rng() < 0.5 ? 'no-eve' : 'eve'
}

export default function App() {
  const runwayRef = useRef<HTMLDivElement | null>(null)
  const progressBarRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<BaselineScrollRef>({ progress: 0 })
  const pointerRef = useRef<PointerTrackRef>({ nx: 0, ny: 0, inside: false })
  const specimenRotationRef = useRef<SpecimenRotationRef>({
    yaw: INITIAL_SPECIMEN_YAW,
    pitch: INITIAL_SPECIMEN_PITCH,
    targetYaw: INITIAL_SPECIMEN_YAW,
    targetPitch: INITIAL_SPECIMEN_PITCH
  })
  const dragRef = useRef<{ active: boolean; pointerId: number | null; x: number; y: number }>({
    active: false,
    pointerId: null,
    x: 0,
    y: 0
  })
  const measureScrollAutoRef = useRef<boolean>(false)
  const measureUserResetRef = useRef<boolean>(false)

  const [webglSupported] = useState<boolean>(() => detectWebGLSupport())
  const [activeSceneIdx, setActiveSceneIdx] = useState(0)
  const [sceneLocalProgress, setSceneLocalProgress] = useState(0)
  const [progressPct, setProgressPct] = useState(0)
  const [inLabZone, setInLabZone] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  )
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  )

  // 2D fallback interactive state
  const [fallbackPointer, setFallbackPointer] = useState({ nx: 0, ny: 0 })
  const [fallbackSpecimenRot, setFallbackSpecimenRot] = useState({
    yaw: INITIAL_SPECIMEN_YAW,
    pitch: INITIAL_SPECIMEN_PITCH
  })

  // Scene 06 interactive 24-well inspector state
  const [hoveredWellIndex, setHoveredWellIndex] = useState<number | null>(null)
  const [selectedWellIndex, setSelectedWellIndex] = useState<number | null>(null)

  // G3 interactive state across Scenes 02, 03, 04, 05 & 07
  const [interactive, setInteractive] = useState<BaselineInteractiveState>(() => ({
    aliceBit: 0,
    aliceBasis: 'Z',
    processPlaying: false,
    processManualProgress: null,
    bobBasis: 'Z',
    measureCollapsed: false,
    measureDrawCount: 0,
    measureReplay: null,
    eveBasisMode: 'wrong',
    detectorRound: 1,
    detectorSecret: pickDetectorSecretForRound(1),
    detectorDrawnShots: [],
    detectorGuess: null,
    detectorWins: 0,
    detectorCompletedRounds: 0
  }))

  // Current Scene 07 shuffled without-replacement deck from real IBM matched-basis counts
  const detectorPool = useMemo(
    () =>
      buildMatchedShotPool(
        IBM_HARDWARE_RESULTS.raw_counts,
        interactive.detectorSecret,
        (2026700 + interactive.detectorRound * 3571) >>> 0
      ),
    [interactive.detectorRound, interactive.detectorSecret]
  )

  // Interactive Quantum State Laboratory state (#lab)
  const [labTab, setLabTab] = useState<LabModuleTab>('photons')
  const [photonCount, setPhotonCount] = useState(64)
  const [attackMode, setAttackMode] = useState<AttackMode>('none')
  const [channelNoiseRate, setChannelNoiseRate] = useState(0)
  const [useFixedSeed, setUseFixedSeed] = useState(false)
  const [seedInput, setSeedInput] = useState(2026)
  const [paused, setPaused] = useState(false)
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [labResult, setLabResult] = useState<SimulationResult | null>(() =>
    simulateBB84({
      count: 64,
      eveEnabled: false,
      attackMode: 'none',
      channelNoiseRate: 0,
      seed: 2026
    })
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

  // Scene 03 PLAY animation loop
  useEffect(() => {
    if (!interactive.processPlaying) return
    let rafId = 0
    let lastTs = 0

    const tick = (ts: number) => {
      if (lastTs === 0) lastTs = ts
      const dt = Math.min(0.08, (ts - lastTs) / 1000)
      lastTs = ts

      setInteractive(prev => {
        if (!prev.processPlaying) return prev
        const cur = prev.processManualProgress ?? 0
        const next = cur + dt * 0.34
        if (next >= 1) {
          return { ...prev, processManualProgress: 1, processPlaying: false }
        }
        return { ...prev, processManualProgress: next }
      })

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [interactive.processPlaying])

  // Native vertical scroll synchronization across #baseline-runway (zero scroll hijacking)
  useEffect(() => {
    let rafId = 0

    const syncScroll = () => {
      rafId = 0
      const runway = runwayRef.current
      if (!runway) return

      const rect = runway.getBoundingClientRect()
      const scrollable = Math.max(1, rect.height - window.innerHeight)
      const rawProgress = clamp01(-rect.top / scrollable)
      scrollRef.current.progress = rawProgress

      const totalPage = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      const pageRatio = clamp01(window.scrollY / totalPage)
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${pageRatio.toFixed(4)})`
      }

      const pct = Math.round(rawProgress * 100)
      setProgressPct(prev => (prev === pct ? prev : pct))

      const pastRunway = rect.bottom <= window.innerHeight * 0.45
      setInLabZone(prev => (prev === pastRunway ? prev : pastRunway))

      const resolvedIdx = findActiveSceneIndex(rawProgress)
      setActiveSceneIdx(prev => (prev === resolvedIdx ? prev : resolvedIdx))

      const local = getSceneLocalProgress(BASELINE_SCENES[resolvedIdx], rawProgress)
      // Update React sceneLocalProgress only when Scene 03 or Scene 06 actively consumes it (0.02 granularity)
      if (resolvedIdx === 3) {
        const quantizedLocal = Math.round(local * 50) / 50
        setSceneLocalProgress(prev => (prev === quantizedLocal ? prev : quantizedLocal))
      } else if (resolvedIdx === 6) {
        const quantizedLocal =
          local >= 0.58 ? 0.58 : Math.min(0.56, Math.round(local * 50) / 50)
        setSceneLocalProgress(prev => (prev === quantizedLocal ? prev : quantizedLocal))
      } else {
        setSceneLocalProgress(prev => (prev === 0 ? prev : 0))
      }

      // Scene 03: when leaving Scene 03, restore scroll-driven pulse cleanly
      if (resolvedIdx !== 3) {
        setInteractive(prev =>
          prev.processManualProgress !== null || prev.processPlaying
            ? { ...prev, processManualProgress: null, processPlaying: false }
            : prev
        )
      }

      // Scene 06: clear well hover/selection whenever leaving Scene 06
      if (resolvedIdx !== 6) {
        setHoveredWellIndex(prev => (prev === null ? prev : null))
        setSelectedWellIndex(prev => (prev === null ? prev : null))
      }

      // Scene 04 scroll checkpoint auto-collapse (> 0.45) & clean reverse-scroll restore
      if (resolvedIdx === 4) {
        if (local < 0.35) {
          measureUserResetRef.current = false
        }
        if (local > 0.45 && !measureScrollAutoRef.current && !measureUserResetRef.current) {
          measureScrollAutoRef.current = true
          setInteractive(prev => {
            if (prev.measureCollapsed) return prev
            const circuit = findNoEveHardwareCircuit(
              IBM_HARDWARE_RESULTS.raw_counts,
              prev.aliceBit,
              prev.aliceBasis,
              prev.bobBasis
            )
            const nextDraw = prev.measureDrawCount + 1
            const replay = circuit ? replayHardwareShotFromCircuit(circuit, nextDraw) : null
            return {
              ...prev,
              measureCollapsed: true,
              measureDrawCount: nextDraw,
              measureReplay: replay
            }
          })
        } else if (local <= 0.36 && measureScrollAutoRef.current) {
          measureScrollAutoRef.current = false
          setInteractive(prev =>
            prev.measureCollapsed ? { ...prev, measureCollapsed: false } : prev
          )
        }
      } else {
        measureScrollAutoRef.current = false
        measureUserResetRef.current = false
        if (resolvedIdx < 4) {
          setInteractive(prev =>
            prev.measureCollapsed ? { ...prev, measureCollapsed: false } : prev
          )
        }
      }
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

  const scrollToScene = useCallback(
    (sceneIndex: number) => {
      const runway = runwayRef.current
      if (!runway) return
      const clamped = Math.max(0, Math.min(BASELINE_SCENES.length - 1, sceneIndex))
      const sc = BASELINE_SCENES[clamped]
      const scrollable = Math.max(1, runway.offsetHeight - window.innerHeight)
      const offsetFrac = clamped === 0 ? 0.0 : clamped === 6 ? 0.12 : 0.24
      const targetProgress = sc.start + (sc.end - sc.start) * offsetFrac
      const targetY = runway.offsetTop + targetProgress * scrollable
      window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' })
    },
    [reducedMotion]
  )

  const scrollToLab = useCallback(() => {
    const el = document.getElementById('lab')
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
  }, [reducedMotion])

  const openIbmHardwareTab = useCallback(() => {
    setSelectedWellIndex(null)
    setLabTab('ibm-hardware')
    const el = document.getElementById('lab')
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
  }, [reducedMotion])

  const openBb84Simulator = useCallback(() => {
    setSelectedWellIndex(null)
    setLabTab('photons')
    const el = document.getElementById('lab')
    if (el) el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
  }, [reducedMotion])

  const rotateSpecimen = useCallback(
    (dYaw: number, dPitch: number) => {
      const rot = specimenRotationRef.current
      rot.targetYaw += dYaw
      rot.targetPitch = Math.max(-1.15, Math.min(1.15, rot.targetPitch + dPitch))
      if (!webglSupported) {
        setFallbackSpecimenRot({ yaw: rot.targetYaw, pitch: rot.targetPitch })
      }
    },
    [webglSupported]
  )

  const resetSpecimen = useCallback(() => {
    const rot = specimenRotationRef.current
    rot.targetYaw = INITIAL_SPECIMEN_YAW
    rot.targetPitch = INITIAL_SPECIMEN_PITCH
    if (!webglSupported) {
      setFallbackSpecimenRot({ yaw: INITIAL_SPECIMEN_YAW, pitch: INITIAL_SPECIMEN_PITCH })
    }
  }, [webglSupported])

  // ---- G3 INTERACTIVE HANDLERS ----
  const handleSetAliceBit = useCallback((bit: QubitBit) => {
    setInteractive(prev => ({
      ...prev,
      aliceBit: bit,
      measureCollapsed: false,
      measureReplay: null
    }))
  }, [])

  const handleSetAliceBasis = useCallback((basis: QubitBasis) => {
    setInteractive(prev => ({
      ...prev,
      aliceBasis: basis,
      measureCollapsed: false,
      measureReplay: null
    }))
  }, [])

  const handleProcessPlayToggle = useCallback(() => {
    setInteractive(prev => {
      if (prev.processPlaying) {
        return { ...prev, processPlaying: false }
      }
      const cur = prev.processManualProgress ?? 0
      const startFrom = cur >= 0.98 ? 0 : cur
      return { ...prev, processPlaying: true, processManualProgress: startFrom }
    })
  }, [])

  const handleProcessStep = useCallback(() => {
    const stops = [0, 0.36, 0.72, 1.0]
    setInteractive(prev => {
      const cur = prev.processManualProgress ?? 0
      const next = stops.find(s => s > cur + 0.04) ?? 0
      return { ...prev, processPlaying: false, processManualProgress: next }
    })
  }, [])

  const handleProcessReset = useCallback(() => {
    setInteractive(prev => ({
      ...prev,
      processPlaying: false,
      processManualProgress: null
    }))
  }, [])

  const handleSetBobBasis = useCallback((basis: QubitBasis) => {
    setInteractive(prev => ({
      ...prev,
      bobBasis: basis,
      measureCollapsed: false,
      measureReplay: null
    }))
  }, [])

  const handleMeasureReplay = useCallback(() => {
    measureUserResetRef.current = false
    setInteractive(prev => {
      const circuit = findNoEveHardwareCircuit(
        IBM_HARDWARE_RESULTS.raw_counts,
        prev.aliceBit,
        prev.aliceBasis,
        prev.bobBasis
      )
      const nextDraw = prev.measureDrawCount + 1
      const replay = circuit ? replayHardwareShotFromCircuit(circuit, nextDraw) : null
      return {
        ...prev,
        measureCollapsed: true,
        measureDrawCount: nextDraw,
        measureReplay: replay
      }
    })
  }, [])

  const handleMeasureReset = useCallback(() => {
    measureScrollAutoRef.current = false
    measureUserResetRef.current = true
    setInteractive(prev => ({
      ...prev,
      measureCollapsed: false
    }))
  }, [])

  const handleSetEveBasisMode = useCallback((mode: EveBasisMode) => {
    setInteractive(prev => ({ ...prev, eveBasisMode: mode }))
  }, [])

  const handleDetectorDraw10 = useCallback(() => {
    setInteractive(prev => {
      if (prev.detectorGuess !== null) return prev
      const start = prev.detectorDrawnShots.length
      if (start >= DETECTOR_MAX_SHOTS || start >= detectorPool.deck.length) return prev
      const end = Math.min(DETECTOR_MAX_SHOTS, detectorPool.deck.length, start + 10)
      const nextSlice: number[] = []
      for (let i = start; i < end; i++) {
        nextSlice.push(detectorPool.deck[i])
      }
      return {
        ...prev,
        detectorDrawnShots: [...prev.detectorDrawnShots, ...nextSlice]
      }
    })
  }, [detectorPool.deck])

  const handleDetectorGuess = useCallback((guess: DetectorPoolMode) => {
    setInteractive(prev => {
      if (prev.detectorGuess !== null || prev.detectorDrawnShots.length === 0) return prev
      const won = guess === prev.detectorSecret
      return {
        ...prev,
        detectorGuess: guess,
        detectorWins: prev.detectorWins + (won ? 1 : 0),
        detectorCompletedRounds: prev.detectorCompletedRounds + 1
      }
    })
  }, [])

  const handleDetectorNewRound = useCallback(() => {
    setInteractive(prev => {
      const nextRound = prev.detectorRound + 1
      return {
        ...prev,
        detectorRound: nextRound,
        detectorSecret: pickDetectorSecretForRound(nextRound),
        detectorDrawnShots: [],
        detectorGuess: null
      }
    })
  }, [])

  // Keyboard navigation: PageDown/PageUp, ArrowRight/ArrowLeft, Esc, & Scene 02 (0/1, Z/X)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Escape' && selectedWellIndex !== null) {
        setSelectedWellIndex(null)
        return
      }

      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      if (!inLabZone && activeSceneIdx === 2) {
        if (e.key === '0') {
          handleSetAliceBit(0)
          return
        }
        if (e.key === '1') {
          handleSetAliceBit(1)
          return
        }
        if (e.key === 'z' || e.key === 'Z') {
          handleSetAliceBasis('Z')
          return
        }
        if (e.key === 'x' || e.key === 'X') {
          handleSetAliceBasis('X')
          return
        }
      }

      const insideSpecimenStage = target?.dataset?.specimenInteractive === 'true'
      if (insideSpecimenStage && activeSceneIdx === 1) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          rotateSpecimen(-0.32, 0)
          return
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          rotateSpecimen(0.32, 0)
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          rotateSpecimen(0, -0.24)
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          rotateSpecimen(0, 0.24)
          return
        }
        if (e.key === 'r' || e.key === 'R') {
          resetSpecimen()
          return
        }
      }

      if (inLabZone) return

      if (e.key === 'PageDown' || e.key === 'ArrowRight') {
        if (activeSceneIdx < BASELINE_SCENES.length - 1) {
          e.preventDefault()
          scrollToScene(activeSceneIdx + 1)
        } else {
          e.preventDefault()
          scrollToLab()
        }
      } else if (e.key === 'PageUp' || e.key === 'ArrowLeft') {
        if (activeSceneIdx > 0) {
          e.preventDefault()
          scrollToScene(activeSceneIdx - 1)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    activeSceneIdx,
    handleSetAliceBasis,
    handleSetAliceBit,
    inLabZone,
    resetSpecimen,
    rotateSpecimen,
    scrollToLab,
    scrollToScene,
    selectedWellIndex
  ])

  // Pointer tracking for Scene 00 gaze & Scene 01 drag-to-rotate + hover-to-pull-apart
  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
      const ny = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1)
      pointerRef.current.nx = nx
      pointerRef.current.ny = ny
      pointerRef.current.inside = true

      if (!webglSupported) {
        setFallbackPointer({ nx, ny })
      }

      if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
        const dx = e.clientX - dragRef.current.x
        const dy = e.clientY - dragRef.current.y
        dragRef.current.x = e.clientX
        dragRef.current.y = e.clientY
        rotateSpecimen(dx * 0.0085, dy * 0.0065)
      }
    },
    [rotateSpecimen, webglSupported]
  )

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activeSceneIdx !== 1 && activeSceneIdx !== 8) return
      dragRef.current.active = true
      dragRef.current.pointerId = e.pointerId
      dragRef.current.x = e.clientX
      dragRef.current.y = e.clientY
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if pointer capture is unavailable
      }
    },
    [activeSceneIdx]
  )

  const handleStagePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false
      dragRef.current.pointerId = null
    }
  }, [])

  const handleStagePointerLeave = useCallback(() => {
    pointerRef.current.inside = false
    dragRef.current.active = false
    dragRef.current.pointerId = null
  }, [])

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

  const applyLabScenario = (nextMode: AttackMode, nextNoise: number) => {
    setAttackMode(nextMode)
    setChannelNoiseRate(nextNoise)
    const next = simulateBB84({
      count: photonCount,
      eveEnabled: nextMode !== 'none',
      attackMode: nextMode,
      channelNoiseRate: nextNoise,
      useWebCrypto: !useFixedSeed,
      seed: useFixedSeed ? seedInput : null
    })
    setLabResult(next)
    setSettingsDirty(false)
    setPaused(false)
  }

  const toggleLabEve = () => {
    const nextMode: AttackMode = attackMode === 'none' ? 'intercept-resend' : 'none'
    applyLabScenario(nextMode, 0)
  }

  const currentScene = BASELINE_SCENES[activeSceneIdx]
  const fallbackNode = (
    <BaselineFallback2D
      scene={currentScene}
      sceneLocalProgress={sceneLocalProgress}
      interactive={interactive}
      pointer={fallbackPointer}
      specimenYaw={fallbackSpecimenRot.yaw}
      specimenPitch={fallbackSpecimenRot.pitch}
      reducedMotion={reducedMotion}
      isMobile={isMobile}
      hoveredWellIndex={hoveredWellIndex}
      selectedWellIndex={selectedWellIndex}
      onHoverWell={setHoveredWellIndex}
      onSelectWell={idx => setSelectedWellIndex(prev => (prev === idx ? null : idx))}
    />
  )

  return (
    <div className="qs-root">
      {/* FIXED PERSISTENT DIAGNOSTIC BAR & 00–08 + LAB PROGRESS RAIL */}
      <header className="bl-topbar" role="banner">
        <a
          href="#baseline-runway"
          className="bl-brand"
          onClick={e => {
            e.preventDefault()
            window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
          }}
        >
          <span className="bl-brand-mark">Q</span>
          <span className="bl-brand-text">
            <strong>Q-SHIELD</strong>
            <small>THE BASELINE TEST</small>
          </span>
        </a>

        <nav className="bl-rail" aria-label="Baseline test scenes">
          {BASELINE_SCENES.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              className={`bl-rail-btn ${!inLabZone && activeSceneIdx === idx ? 'active' : ''}`}
              onClick={() => scrollToScene(idx)}
              aria-current={!inLabZone && activeSceneIdx === idx ? 'step' : undefined}
              title={`${sc.code} // ${sc.short}`}
            >
              <em>{sc.code}</em>
              <span>{sc.short}</span>
            </button>
          ))}
          <button
            type="button"
            className={`bl-rail-btn is-lab-pill ${inLabZone ? 'active' : ''}`}
            onClick={scrollToLab}
            aria-current={inLabZone ? 'step' : undefined}
          >
            <em>LAB</em>
            <span>Bench</span>
          </button>
        </nav>

        <div className="bl-topbar-actions">
          <span className="bl-progress-readout">
            {inLabZone
              ? 'MODE // LAB'
              : `${currentScene.code} // ${String(progressPct).padStart(2, '0')}%`}
          </span>
          <button
            type="button"
            className="bl-skip-btn"
            onClick={scrollToLab}
          >
            SKIP TO LAB
          </button>
        </div>

        <div className="bl-progress-track" aria-hidden="true">
          <div className="bl-progress-bar" ref={progressBarRef} />
        </div>
      </header>

      <main>
        {/* ================================================================
            Q-SHIELD // THE BASELINE TEST — NATIVE VERTICAL SCROLL RUNWAY
           ================================================================ */}
        <div id="baseline-runway" ref={runwayRef} className="bl-runway">
          <div className="bl-sticky">
            <div
              className={`bl-interactive-layer ${activeSceneIdx === 1 || activeSceneIdx === 8 ? 'is-specimen-drag' : ''}`}
              data-specimen-interactive="true"
              tabIndex={activeSceneIdx === 1 ? 0 : -1}
              aria-label={
                activeSceneIdx === 1
                  ? 'Interactive Bloch voxel specimen. Drag or use arrow keys to rotate, press R to reset.'
                  : undefined
              }
              onPointerMove={handleStagePointerMove}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onPointerLeave={handleStagePointerLeave}
            >
              {webglSupported ? (
                <WebGLErrorBoundary fallback={fallbackNode}>
                  <Suspense
                    fallback={
                      <div className="bl-stage-loading" aria-hidden="true">
                        <span>CALIBRATING BASELINE INSTRUMENT...</span>
                      </div>
                    }
                  >
                    <BaselineStage3D
                      scrollRef={scrollRef}
                      specimenRotationRef={specimenRotationRef}
                      pointerRef={pointerRef}
                      interactive={interactive}
                      reducedMotion={reducedMotion}
                      isMobile={isMobile}
                      paused={inLabZone}
                      hoveredWellIndex={hoveredWellIndex}
                      selectedWellIndex={selectedWellIndex}
                    />
                  </Suspense>
                </WebGLErrorBoundary>
              ) : (
                fallbackNode
              )}
            </div>

            <BaselineHud
              scene={currentScene}
              sceneLocalProgress={sceneLocalProgress}
              interactive={interactive}
              reducedMotion={reducedMotion}
              isMobile={isMobile}
              hoveredWellIndex={hoveredWellIndex}
              selectedWellIndex={selectedWellIndex}
              onHoverWell={setHoveredWellIndex}
              onSelectWell={setSelectedWellIndex}
              onScrollToScene={scrollToScene}
              onOpenIbmHardwareTab={openIbmHardwareTab}
              onOpenBb84Simulator={openBb84Simulator}
              onRotateSpecimen={rotateSpecimen}
              onResetSpecimen={resetSpecimen}
              onSetAliceBit={handleSetAliceBit}
              onSetAliceBasis={handleSetAliceBasis}
              onProcessPlayToggle={handleProcessPlayToggle}
              onProcessStep={handleProcessStep}
              onProcessReset={handleProcessReset}
              onSetBobBasis={handleSetBobBasis}
              onMeasureReplay={handleMeasureReplay}
              onMeasureReset={handleMeasureReset}
              onSetEveBasisMode={handleSetEveBasisMode}
              onDetectorDraw10={handleDetectorDraw10}
              onDetectorGuess={handleDetectorGuess}
              onDetectorNewRound={handleDetectorNewRound}
            />
          </div>
        </div>

        {/* ================================================================
            INTERACTIVE QUANTUM STATE LABORATORY (#lab) — ALL TABS PRESERVED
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
          requestedTab={labTab}
          onTabChange={setLabTab}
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
          onSelectScenario={applyLabScenario}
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
            <strong>Q-SHIELD // THE BASELINE TEST</strong>
            <p>A quantum signal cannot be observed without consequences.</p>
          </div>
          <div className="qs-footer-meta">
            <span>BB84 EDUCATIONAL SIMULATOR · RECORDED IBM HARDWARE + SIMULATED KAGGLE LAB</span>
            <button
              type="button"
              className="qsl-btn-secondary"
              onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
            >
              ↑ RETURN TO BASELINE
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
