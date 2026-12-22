import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { SimulationResult } from './bb84'
import { polarizationRadians } from './polarization'
import WebGLErrorBoundary from './WebGLErrorBoundary'

export interface ScrollJourneyRef {
  progress: number
}

interface StageProps {
  scrollRef: React.MutableRefObject<ScrollJourneyRef>
  simulation: SimulationResult
  reducedMotion: boolean
  isMobile: boolean
}

const PARTICLE_COUNT_DESKTOP = 1280
const PARTICLE_COUNT_MOBILE = 640

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Precomputes 6 particle formations representing the quantum signal's transformation
 * from inside the brass apparatus -> single qubit -> 4 BB84 states/bases -> circuit rails
 * -> Alice-to-Bob polarized photon stream -> sifted key & QBER matrix -> distilled key core.
 */
function buildSignalFormations(count: number, sim: SimulationResult) {
  const rng = mulberry32(202604)
  const fCore = new Float32Array(count * 3)
  const fQubit = new Float32Array(count * 3)
  const fBases = new Float32Array(count * 3)
  const fCircuit = new Float32Array(count * 3)
  const fChannel = new Float32Array(count * 3)
  const fSift = new Float32Array(count * 3)
  const meta = new Float32Array(count * 4) // [packetIdx, matched, error, jitter]

  const samplePhotons = sim.photons.slice(0, 8)

  for (let i = 0; i < count; i++) {
    const i3 = i * 3
    const i4 = i * 4
    const jSeed = rng() * Math.PI * 2
    const u = i / count

    // 0. Compact glowing signal core sitting inside the workbench brass apparatus
    const ca = u * Math.PI * 2 * 11
    const cr = Math.pow(rng(), 0.65) * 0.62
    fCore[i3] = Math.cos(ca) * cr
    fCore[i3 + 1] = 0.55 + (rng() - 0.5) * 0.25
    fCore[i3 + 2] = Math.sin(ca) * cr

    // 1. Isolated Qubit State Representation (sphere/equatorial ring + state vector)
    if (i < count * 0.35) {
      const a = (i / (count * 0.35)) * Math.PI * 2
      fQubit[i3] = Math.cos(a) * 1.85
      fQubit[i3 + 1] = Math.sin(a) * 1.85
      fQubit[i3 + 2] = (rng() - 0.5) * 0.08
    } else if (i < count * 0.65) {
      const a = (i / (count * 0.3)) * Math.PI * 2
      fQubit[i3] = Math.cos(a) * 1.85
      fQubit[i3 + 1] = (rng() - 0.5) * 0.08
      fQubit[i3 + 2] = Math.sin(a) * 1.85
    } else {
      const d = (rng() - 0.5) * 3.1
      const th = (rng() - 0.5) * 0.14
      const diag = Math.PI / 4
      fQubit[i3] = Math.cos(diag) * d - Math.sin(diag) * th
      fQubit[i3 + 1] = Math.sin(diag) * d + Math.cos(diag) * th
      fQubit[i3 + 2] = (rng() - 0.5) * 0.16
    }

    // 2. Four BB84 States & Two Mutually Unbiased Bases: Z (+) left, X (×) right
    const isZ = i % 2 === 0
    const cx = isZ ? -2.15 : 2.15
    const sub = Math.floor(i / 2) % 2
    const ang = isZ ? (sub === 0 ? 0 : Math.PI / 2) : (sub === 0 ? Math.PI / 4 : -Math.PI / 4)
    const dist = (rng() - 0.5) * 2.5
    const thick = (rng() - 0.5) * 0.14
    fBases[i3] = cx + Math.cos(ang) * dist - Math.sin(ang) * thick
    fBases[i3 + 1] = Math.sin(ang) * dist + Math.cos(ang) * thick
    fBases[i3 + 2] = (rng() - 0.5) * 0.2

    // 3. Straightened horizontal Quantum + Classical Circuit Guide Rails (Scene 04B)
    const isClassicalWire = i % 5 === 0
    fCircuit[i3] = (rng() - 0.5) * 10.5
    fCircuit[i3 + 1] = isClassicalWire ? -1.45 + (rng() - 0.5) * 0.06 : 0.45 + (rng() - 0.5) * 0.08
    fCircuit[i3 + 2] = -0.8 + (rng() - 0.5) * 0.15

    // 4. 8 Polarized Photon Packets along Alice (-4.2) -> Bob (+4.2) Optical Channel
    const packetIdx = i % 8
    const photon = samplePhotons[packetIdx]
    const pol = photon ? polarizationRadians(photon.aliceBit, photon.aliceBasis) : 0
    const px = -3.7 + packetIdx * 1.06
    const pDist = (rng() - 0.5) * 0.72
    const pTh = (rng() - 0.5) * 0.13
    fChannel[i3] = px + Math.cos(pol) * pDist * 0.3
    fChannel[i3 + 1] = 0.2 + Math.sin(pol) * pDist + Math.cos(pol) * pTh
    fChannel[i3 + 2] = Math.cos(pol) * pDist * 0.6 + (rng() - 0.5) * 0.14

    // 5. Sifting & QBER Matrix (Matched sifted key top row y=+0.85, Discarded bottom y=-1.15)
    const matched = photon ? photon.matched : packetIdx % 2 === 0
    const isErr = photon ? photon.error : packetIdx === 5
    fSift[i3] = -3.4 + packetIdx * 0.98 + (rng() - 0.5) * 0.52
    fSift[i3 + 1] = (matched ? 0.85 : -1.15) + (rng() - 0.5) * (matched ? 0.58 : 0.32)
    fSift[i3 + 2] = (rng() - 0.5) * 0.2 + (matched ? 0.25 : -0.5)

    meta[i4] = packetIdx
    meta[i4 + 1] = matched ? 1 : 0
    meta[i4 + 2] = isErr ? 1 : 0
    meta[i4 + 3] = jSeed
  }

  return { fCore, fQubit, fBases, fCircuit, fChannel, fSift, meta }
}

const BG_LAB = new THREE.Color('#091510')
const BG_DEEP_QUANTUM = new THREE.Color('#071210')
const BG_ALERT = new THREE.Color('#170d0d')

const COL_CYAN = new THREE.Color('#7ad7f0')
const COL_BRASS = new THREE.Color('#d8b068')
const COL_COPPER = new THREE.Color('#c97d4c')
const COL_RED = new THREE.Color('#e85d5d')
const COL_MUTED = new THREE.Color('#4f6359')

function LaboratorySceneRig({ scrollRef, simulation, reducedMotion, isMobile }: StageProps) {
  const count = isMobile ? PARTICLE_COUNT_MOBILE : PARTICLE_COUNT_DESKTOP
  const { camera } = useThree()

  const bgColorRef = useRef<THREE.Color>(null)
  const workbenchRef = useRef<THREE.Group>(null)
  const upperRingRef = useRef<THREE.Mesh>(null)
  const middleRingRef = useRef<THREE.Mesh>(null)
  const pointsRef = useRef<THREE.Points>(null)
  const signalGroupRef = useRef<THREE.Group>(null)
  const zFrameRef = useRef<THREE.Mesh>(null)
  const xFrameRef = useRef<THREE.Mesh>(null)
  const aliceStationRef = useRef<THREE.Group>(null)
  const bobStationRef = useRef<THREE.Group>(null)
  const eveStationRef = useRef<THREE.Group>(null)
  const opticalRailRef = useRef<THREE.Mesh>(null)

  const smoothPRef = useRef(0)
  const formations = useMemo(() => buildSignalFormations(count, simulation), [count, simulation])

  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry()
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    pos.set(formations.fCore)
    for (let i = 0; i < count; i++) {
      col[i * 3] = COL_CYAN.r
      col[i * 3 + 1] = COL_CYAN.g
      col[i * 3 + 2] = COL_CYAN.b
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return geom
  }, [count, formations])

  useEffect(() => {
    return () => geometry.dispose()
  }, [geometry])

  const tmpColor = useMemo(() => new THREE.Color(), [])
  const camTarget = useMemo(() => new THREE.Vector3(), [])
  const lookTarget = useMemo(() => new THREE.Vector3(), [])

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta)
    const targetP = scrollRef.current.progress
    if (reducedMotion) {
      smoothPRef.current = targetP
    } else {
      smoothPRef.current += (targetP - smoothPRef.current) * (1 - Math.exp(-9 * dt))
    }
    const p = smoothPRef.current
    const elapsed = reducedMotion ? 0 : state.clock.elapsedTime

    // --- 1. Scene Phase Weights across the 13-Scene Journey ---
    const wEnterApparatus = smoothstep(0.05, 0.14, p)
    const wQubit = smoothstep(0.15, 0.22, p)
    const wBases = smoothstep(0.24, 0.30, p)
    const wCircuit = smoothstep(0.32, 0.37, p) * (1 - smoothstep(0.41, 0.45, p))
    const wChannel = smoothstep(0.43, 0.49, p)
    const wEve = smoothstep(0.67, 0.72, p) * (1 - smoothstep(0.75, 0.79, p))
    const wSift = smoothstep(0.75, 0.81, p)
    const wDistill = smoothstep(0.89, 0.94, p)
    const wReturnLab = smoothstep(0.94, 0.99, p)

    // Background subtly shifts from forest laboratory -> deep quantum dark -> subtle alert -> forest lab
    if (bgColorRef.current) {
      bgColorRef.current
        .copy(BG_LAB)
        .lerp(BG_DEEP_QUANTUM, wQubit * (1 - wReturnLab))
        .lerp(BG_ALERT, wEve * 0.75)
    }

    // --- 2. Physical Workbench & Brass Apparatus Elevation / Unfolding ---
    if (workbenchRef.current) {
      // Workbench lowers cleanly out of the way during abstract qubit/circuit/sifting acts, then rises back for Scene 12!
      const benchDrop = wQubit * (1 - wReturnLab)
      workbenchRef.current.position.y = lerp(0, -4.8, benchDrop)
      workbenchRef.current.rotation.y = Math.sin(p * Math.PI) * 0.18 * (1 - benchDrop)
    }

    if (upperRingRef.current && middleRingRef.current) {
      const unfold = wEnterApparatus * (1 - wQubit) + wReturnLab * 0.15
      upperRingRef.current.position.y = 0.78 + unfold * 0.85
      upperRingRef.current.rotation.z = elapsed * 0.25 + p * 4
      middleRingRef.current.position.y = 0.46 + unfold * 0.42
      middleRingRef.current.rotation.z = -elapsed * 0.35 - p * 3
    }

    // --- 3. Particle Signal Transformation across all 13 scenes ---
    const { fCore, fQubit, fBases, fCircuit, fChannel, fSift, meta } = formations
    const ptsGeom = pointsRef.current?.geometry
    const posAttr = ptsGeom?.getAttribute('position') as THREE.BufferAttribute | undefined
    const colAttr = ptsGeom?.getAttribute('color') as THREE.BufferAttribute | undefined
    const posArr = posAttr?.array as Float32Array | undefined
    const colArr = colAttr?.array as Float32Array | undefined

    if (posArr && colArr && posAttr && colAttr) {
      for (let i = 0; i < count; i++) {
        const i3 = i * 3
        const i4 = i * 4
        const packetIdx = meta[i4]
        const isMatched = meta[i4 + 1] > 0.5
        const isErr = meta[i4 + 2] > 0.5
        const jSeed = meta[i4 + 3]

        let x = lerp(fCore[i3], fQubit[i3], wQubit)
        let y = lerp(fCore[i3 + 1], fQubit[i3 + 1], wQubit)
        let z = lerp(fCore[i3 + 2], fQubit[i3 + 2], wQubit)

        x = lerp(x, fBases[i3], wBases)
        y = lerp(y, fBases[i3 + 1], wBases)
        z = lerp(z, fBases[i3 + 2], wBases)

        // Straighten into circuit rails during Scene 04B
        x = lerp(x, fCircuit[i3], wCircuit)
        y = lerp(y, fCircuit[i3 + 1], wCircuit)
        z = lerp(z, fCircuit[i3 + 2], wCircuit)

        // Alice -> Bob optical channel stream (Scenes 05–08)
        const cx = fChannel[i3] + Math.sin(elapsed * 1.5 + packetIdx * 0.75) * 0.08
        let cy = fChannel[i3 + 1]
        let cz = fChannel[i3 + 2]
        if (wEve > 0.02 && packetIdx >= 4) {
          const jitter = wEve * (isErr ? 0.55 : 0.22)
          cy += Math.sin(elapsed * 7.2 + jSeed * 2.9) * jitter
          cz += Math.cos(elapsed * 6.4 + jSeed * 2.3) * jitter
        }
        x = lerp(x, cx, wChannel)
        y = lerp(y, cy, wChannel)
        z = lerp(z, cz, wChannel)

        // Sifting & QBER Matrix (Scenes 09–10)
        x = lerp(x, fSift[i3], wSift)
        y = lerp(y, fSift[i3 + 1], wSift)
        z = lerp(z, fSift[i3 + 2], wSift)

        // Distill & return to glowing workbench core (Scenes 11–12)
        const distillScale = lerp(1, 0.55, wDistill * (1 - wReturnLab))
        x = lerp(x * distillScale, fCore[i3], wReturnLab)
        y = lerp(y * distillScale, fCore[i3 + 1], wReturnLab)
        z = lerp(z * distillScale, fCore[i3 + 2], wReturnLab)

        const breathe = reducedMotion ? 0 : Math.sin(elapsed * 1.6 + jSeed) * 0.022
        posArr[i3] = x + breathe
        posArr[i3 + 1] = y + Math.cos(elapsed * 1.3 + jSeed) * 0.022
        posArr[i3 + 2] = z

        // Scientific laboratory color encoding
        tmpColor.copy(COL_CYAN)
        if (wBases > 0.05 && wChannel < 0.85) {
          const bw = wBases * (1 - wChannel) * (1 - wCircuit)
          tmpColor.lerp(i % 2 === 0 ? COL_BRASS : COL_COPPER, bw * 0.72)
        }
        if (wChannel > 0.1 && wSift < 0.8) {
          if (wEve > 0.08 && packetIdx >= 4) {
            tmpColor.lerp(COL_RED, wEve * 0.88)
          } else if (!isMatched) {
            tmpColor.lerp(COL_BRASS, wChannel * 0.35)
          }
        }
        if (wSift > 0.1 && wReturnLab < 0.8) {
          const sw = wSift * (1 - wReturnLab)
          if (!isMatched) tmpColor.lerp(COL_MUTED, sw * 0.8)
          else if (isErr) tmpColor.lerp(COL_RED, sw * 0.95)
          else tmpColor.lerp(COL_CYAN, sw * 0.85)
        }

        colArr[i3] = tmpColor.r
        colArr[i3 + 1] = tmpColor.g
        colArr[i3 + 2] = tmpColor.b
      }
      posAttr.needsUpdate = true
      colAttr.needsUpdate = true
    }

    if (signalGroupRef.current) {
      const spinAmp = wQubit * (1 - wChannel) * (1 - wCircuit)
      signalGroupRef.current.rotation.y = (elapsed * 0.2 + p * 3.2) * spinAmp
    }

    // Dual-basis Brass (Z) & Copper (X) frames in Scene 04
    const dualVis = wBases * (1 - wCircuit) * (1 - wChannel)
    if (zFrameRef.current && xFrameRef.current) {
      zFrameRef.current.visible = dualVis > 0.02
      xFrameRef.current.visible = dualVis > 0.02
      zFrameRef.current.position.x = lerp(0, -2.15, dualVis)
      xFrameRef.current.position.x = lerp(0, 2.15, dualVis)
      zFrameRef.current.scale.setScalar(0.5 + dualVis * 0.9)
      xFrameRef.current.scale.setScalar(0.5 + dualVis * 0.9)
    }

    // Optical Channel Rail + Alice / Bob / Eve Stations (Scenes 05–08)
    const railVis = wChannel * (1 - wSift)
    if (opticalRailRef.current) {
      opticalRailRef.current.visible = railVis > 0.02
      opticalRailRef.current.scale.x = Math.max(0.01, railVis)
    }
    if (aliceStationRef.current) {
      aliceStationRef.current.visible = railVis > 0.02
      aliceStationRef.current.scale.setScalar(0.3 + railVis * 0.7)
      aliceStationRef.current.rotation.x = elapsed * 0.35
    }
    const bobVis = smoothstep(0.56, 0.62, p) * (1 - wSift)
    if (bobStationRef.current) {
      bobStationRef.current.visible = bobVis > 0.02
      bobStationRef.current.scale.setScalar(0.2 + bobVis * 0.8)
      bobStationRef.current.rotation.x = -elapsed * 0.45
    }
    if (eveStationRef.current) {
      eveStationRef.current.visible = wEve > 0.02
      eveStationRef.current.scale.setScalar(0.2 + wEve * 0.85)
      eveStationRef.current.position.y = lerp(2.8, 0.2, wEve)
      eveStationRef.current.rotation.z = elapsed * 0.8
    }

    // --- 4. Continuous 13-Scene Camera Journey ---
    // Start overhead 3/4 workbench -> dive into brass core -> orbit qubit -> frame bases -> track channel -> pull back to workbench
    const camY =
      lerp(5.2, 2.0, wEnterApparatus) * (1 - wQubit) +
      lerp(0.6, 0.3, wBases) * wQubit * (1 - wReturnLab) +
      5.2 * wReturnLab

    const camZ =
      lerp(7.1, 3.1, wEnterApparatus) * (1 - wQubit) +
      (lerp(5.2, 6.8, wBases) - wEve * 1.1) * wQubit * (1 - wReturnLab) +
      7.1 * wReturnLab

    const camX =
      Math.sin(p * Math.PI * 2.5) * 0.7 * (1 - wChannel) * (1 - wReturnLab) +
      (smoothstep(0.43, 0.55, p) * -1.4 + smoothstep(0.58, 0.66, p) * 2.8) * (1 - wEve) * (1 - wSift)

    camTarget.set(camX, camY, isMobile ? camZ * 1.3 : camZ)
    lookTarget.set(
      smoothstep(0.58, 0.66, p) * 1.2 * (1 - wEve) * (1 - wSift),
      lerp(0.2, 0.1, wQubit),
      0
    )

    camera.position.lerp(camTarget, reducedMotion ? 1 : 1 - Math.exp(-7 * dt))
    camera.lookAt(lookTarget)
  })

  return (
    <>
      <color ref={bgColorRef} attach="background" args={['#091510']} />
      <fog attach="fog" args={['#091510', 9, 24]} />

      {/* Atmospheric Laboratory Lighting: warm brass overhead + cyan optical core */}
      <ambientLight intensity={0.65} color="#a9c2b6" />
      <directionalLight position={[5, 9, 6]} intensity={1.7} color="#f6cb86" />
      <pointLight position={[0, 1.4, 0]} intensity={2.4} distance={9} color="#7ad7f0" />
      <pointLight position={[-4.5, 2.5, 3]} intensity={1.1} distance={10} color="#d98a4e" />

      {/* PHYSICAL EXPERIMENTAL WORKBENCH (Scenes 01, 02, and Return in Scene 12) */}
      <group ref={workbenchRef}>
        {/* Deep Forest-Green Cutting Mat */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <planeGeometry args={[22, 16]} />
          <meshStandardMaterial color="#0f251c" roughness={0.86} metalness={0.08} />
        </mesh>

        {/* Precision Cutting Mat Measurement Grid */}
        <gridHelper args={[20, 40, '#3a6653', '#1c3b2e']} position={[0, 0, 0]} />

        {/* Central Precision-Built Brass & Ceramic Quantum Apparatus */}
        <group position={[0, 0, 0]}>
          {/* Dark Brushed Steel Base Plate */}
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[2.35, 2.55, 0.16, 8]} />
            <meshStandardMaterial color="#1d2523" roughness={0.45} metalness={0.78} />
          </mesh>

          {/* Ceramic Substrate Ring */}
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[1.9, 2.0, 0.14, 32]} />
            <meshStandardMaterial color="#2a3531" roughness={0.55} metalness={0.35} />
          </mesh>

          {/* Lower Brass Stator Ring */}
          <mesh position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.62, 0.07, 16, 64]} />
            <meshStandardMaterial color="#c89d54" roughness={0.28} metalness={0.86} />
          </mesh>

          {/* Middle Copper Focusing Ring (unfolds upward in Scene 02) */}
          <mesh ref={middleRingRef} position={[0, 0.46, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.22, 0.055, 16, 48]} />
            <meshStandardMaterial color="#b87344" roughness={0.3} metalness={0.84} />
          </mesh>

          {/* Upper Brass Optical Aperture Ring (elevates in Scene 02) */}
          <mesh ref={upperRingRef} position={[0, 0.78, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.82, 0.045, 16, 48]} />
            <meshStandardMaterial color="#d9b26a" roughness={0.22} metalness={0.9} />
          </mesh>

          {/* Central Glass Optical Lens & Glowing Cyan Emitter */}
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.52, 0.52, 0.12, 32]} />
            <meshStandardMaterial color="#7ad7f0" emissive="#2a8ca8" emissiveIntensity={0.65} transparent opacity={0.42} roughness={0.12} metalness={0.2} />
          </mesh>

          {/* 4 Radial Brass Calibration Arms / Waveguide Bridges */}
          {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((ang, idx) => (
            <group key={idx} rotation={[0, ang, 0]}>
              <mesh position={[2.25, 0.18, 0]}>
                <boxGeometry args={[1.3, 0.12, 0.24]} />
                <meshStandardMaterial color="#b68a46" roughness={0.35} metalness={0.82} />
              </mesh>
              <mesh position={[3.05, 0.26, 0]}>
                <cylinderGeometry args={[0.16, 0.18, 0.28, 16]} />
                <meshStandardMaterial color="#9e6238" roughness={0.35} metalness={0.8} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Surrounding Workbench Instruments & Technical Reference Blocks */}
        <mesh position={[-4.8, 0.12, -2.4]} rotation={[0, 0.14, 0]}>
          <boxGeometry args={[2.2, 0.24, 1.4]} />
          <meshStandardMaterial color="#1b2421" roughness={0.5} metalness={0.65} />
        </mesh>
        <mesh position={[-4.8, 0.26, -2.4]} rotation={[0, 0.14, 0]}>
          <boxGeometry args={[1.8, 0.04, 0.9]} />
          <meshStandardMaterial color="#122d23" emissive="#1c5c4a" emissiveIntensity={0.35} />
        </mesh>

        {/* Brass Caliper / Ruler Bar on Workbench Right */}
        <mesh position={[4.5, 0.04, 1.8]} rotation={[0, -0.22, 0]}>
          <boxGeometry args={[2.6, 0.05, 0.28]} />
          <meshStandardMaterial color="#c89d54" roughness={0.3} metalness={0.85} />
        </mesh>

        {/* Research Notebook Sheet on Workbench Left-Front */}
        <mesh position={[-4.2, 0.02, 2.2]} rotation={[-Math.PI / 2, 0, 0.12]}>
          <planeGeometry args={[2.1, 1.5]} />
          <meshStandardMaterial color="#d8d1c2" roughness={0.92} metalness={0.0} />
        </mesh>
      </group>

      {/* PERSISTENT QUANTUM SIGNAL PARTICLE CONSTRUCT */}
      <group ref={signalGroupRef}>
        <points ref={pointsRef} geometry={geometry}>
          <pointsMaterial
            vertexColors
            size={isMobile ? 0.085 : 0.068}
            sizeAttenuation
            transparent
            opacity={0.94}
            depthWrite={false}
          />
        </points>
      </group>

      {/* SCENE 04: Dual Brass (Z) & Copper (X) Basis Measurement Frames */}
      <mesh ref={zFrameRef} visible={false}>
        <ringGeometry args={[1.45, 1.5, 4]} />
        <meshBasicMaterial color="#d8b068" transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={xFrameRef} visible={false} rotation={[0, 0, Math.PI / 4]}>
        <ringGeometry args={[1.45, 1.5, 4]} />
        <meshBasicMaterial color="#c97d4c" transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>

      {/* SCENES 05–08: Optical Quantum Channel Rail + Alice, Bob, Eve Stations */}
      <mesh ref={opticalRailRef} visible={false} position={[0, 0.2, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.018, 0.018, 8.6, 12]} />
        <meshBasicMaterial color="#7ad7f0" transparent opacity={0.32} />
      </mesh>

      <group ref={aliceStationRef} position={[-4.3, 0.2, 0]} visible={false}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.0, 0.032, 12, 48]} />
          <meshStandardMaterial color="#c89d54" roughness={0.3} metalness={0.85} />
        </mesh>
      </group>

      <group ref={bobStationRef} position={[4.3, 0.2, 0]} visible={false}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.0, 0.032, 12, 48]} />
          <meshStandardMaterial color="#b87344" roughness={0.3} metalness={0.85} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, Math.PI / 4]}>
          <torusGeometry args={[0.68, 0.02, 12, 32]} />
          <meshBasicMaterial color="#7ad7f0" transparent opacity={0.55} />
        </mesh>
      </group>

      <group ref={eveStationRef} position={[0, 0.2, 0]} visible={false}>
        <mesh>
          <torusGeometry args={[1.22, 0.035, 12, 6]} />
          <meshBasicMaterial color="#e85d5d" transparent opacity={0.88} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 6]}>
          <torusGeometry args={[0.84, 0.018, 12, 6]} />
          <meshBasicMaterial color="#e8a84a" transparent opacity={0.62} />
        </mesh>
      </group>
    </>
  )
}

export default function QStateLabStage3D(props: StageProps) {
  return (
    <div className="cinema-webgl-wrap" aria-hidden="true">
      <WebGLErrorBoundary>
        <Canvas
          dpr={[1, props.isMobile ? 1.5 : 2]}
          camera={{ position: [0, 5.2, 7.1], fov: 42, near: 0.1, far: 60 }}
          gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
        >
          <LaboratorySceneRig {...props} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  )
}
