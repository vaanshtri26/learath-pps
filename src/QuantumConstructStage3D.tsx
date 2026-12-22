import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { SimulationResult } from './bb84'
import { polarizationRadians } from './polarization'
import WebGLErrorBoundary from './WebGLErrorBoundary'

export interface ScrollCinemaRef {
  progress: number
  velocity: number
}

interface StageProps {
  scrollRef: React.MutableRefObject<ScrollCinemaRef>
  simulation: SimulationResult
  reducedMotion: boolean
  isMobile: boolean
}

const PARTICLE_COUNT_DESKTOP = 1440
const PARTICLE_COUNT_MOBILE = 720

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

/**
 * Deterministic PRNG for particle layouts so SSR/refresh produces identical geometry.
 */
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
 * Precomputes 7 distinct 3D mathematical particle formations for the protagonist construct:
 * 0: Sparse cosmic field (Scene A start)
 * 1: Computational Voxel Rosette Core (Scene A assembled / Scene H final Q-SHIELD identity)
 * 2: Structured Qubit Polarization Disk with 4 BB84 axes (Scene B)
 * 3: Split Dual-Basis Frames: Rectilinear Z (+) left & Diagonal X (×) right (Scene C)
 * 4: 8 Polarized Photon Packets traveling along Alice -> Bob channel (Scenes D, E, F)
 * 5: Sifting & QBER Matrix: Retained Sifted Key bar above, Discarded mismatches below (Scene G)
 */
function buildFormations(count: number, sim: SimulationResult) {
  const rng = mulberry32(842026)

  const fSparse = new Float32Array(count * 3)
  const fRosette = new Float32Array(count * 3)
  const fQubit = new Float32Array(count * 3)
  const fBases = new Float32Array(count * 3)
  const fPackets = new Float32Array(count * 3)
  const fSift = new Float32Array(count * 3)
  const particleMeta = new Float32Array(count * 4) // [packetIdx, isMatched, isError, jitterSeed]

  const samplePhotons = sim.photons.slice(0, 8)

  for (let i = 0; i < count; i++) {
    const i3 = i * 3
    const i4 = i * 4
    const rRand = rng()
    const jSeed = rng() * Math.PI * 2

    // 0. Sparse field
    fSparse[i3] = (rng() - 0.5) * 16
    fSparse[i3 + 1] = (rng() - 0.5) * 9.5
    fSparse[i3 + 2] = (rng() - 0.5) * 8 - 1.2

    // 1. Computational Voxel Rosette Core (inspired by reference video dot sculpture)
    const blade = i % 8
    const bladeAngle = (blade * Math.PI) / 4
    const radial = 0.28 + Math.pow(rRand, 0.72) * 1.95
    const spread = ((i % 9) - 4) * 0.042 * (1.15 - radial * 0.35)
    const isCoreRing = i < count * 0.18
    if (isCoreRing) {
      const ca = (i / (count * 0.18)) * Math.PI * 2
      const cr = 0.42 + (i % 3) * 0.09
      fRosette[i3] = Math.cos(ca) * cr
      fRosette[i3 + 1] = Math.sin(ca) * cr
      fRosette[i3 + 2] = Math.sin(ca * 4) * 0.18
    } else {
      const twist = radial * 0.24
      fRosette[i3] = Math.cos(bladeAngle + twist) * radial - Math.sin(bladeAngle) * spread
      fRosette[i3 + 1] = Math.sin(bladeAngle + twist) * radial + Math.cos(bladeAngle) * spread
      fRosette[i3 + 2] = Math.cos(blade * 2 + radial * 2.4) * 0.45
    }

    // 2. Structured Qubit Polarization Representation (4 BB84 axes + equatorial ring)
    const arm = i % 4
    const armAngles = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]
    if (i < count * 0.26) {
      const ra = (i / (count * 0.26)) * Math.PI * 2
      const rad = 1.95 + ((i % 3) - 1) * 0.05
      fQubit[i3] = Math.cos(ra) * rad
      fQubit[i3 + 1] = Math.sin(ra) * rad
      fQubit[i3 + 2] = Math.sin(ra * 2) * 0.08
    } else {
      const a = armAngles[arm]
      const dist = (rng() - 0.5) * 3.4
      const thick = (rng() - 0.5) * 0.16
      fQubit[i3] = Math.cos(a) * dist - Math.sin(a) * thick
      fQubit[i3 + 1] = Math.sin(a) * dist + Math.cos(a) * thick
      fQubit[i3 + 2] = (arm < 2 ? 0.18 : -0.18) + (rng() - 0.5) * 0.12
    }

    // 3. Two Mutually Unbiased Bases: Z (+) on left (x=-2.25), X (×) on right (x=+2.25)
    const isZBasis = i % 2 === 0
    const cx = isZBasis ? -2.25 : 2.25
    const localIdx = Math.floor(i / 2)
    const halfCount = count / 2
    const subAxis = localIdx % 2
    const baseAxisAngle = isZBasis
      ? subAxis === 0
        ? 0
        : Math.PI / 2
      : subAxis === 0
        ? Math.PI / 4
        : -Math.PI / 4
    if (localIdx < halfCount * 0.28) {
      // Frame perimeter square/diamond
      const side = localIdx % 4
      const s = ((localIdx / (halfCount * 0.28)) * 4) % 1
      const span = 1.45
      let px: number
      let py: number
      if (side === 0) { px = -span + s * span * 2; py = span }
      else if (side === 1) { px = span; py = span - s * span * 2 }
      else if (side === 2) { px = span - s * span * 2; py = -span }
      else { px = -span; py = -span + s * span * 2 }
      if (!isZBasis) {
        const rx = px * Math.SQRT1_2 - py * Math.SQRT1_2
        const ry = px * Math.SQRT1_2 + py * Math.SQRT1_2
        px = rx
        py = ry
      }
      fBases[i3] = cx + px
      fBases[i3 + 1] = py
      fBases[i3 + 2] = (rng() - 0.5) * 0.14
    } else {
      const dist = (rng() - 0.5) * 2.55
      const thick = (rng() - 0.5) * 0.14
      fBases[i3] = cx + Math.cos(baseAxisAngle) * dist - Math.sin(baseAxisAngle) * thick
      fBases[i3 + 1] = Math.sin(baseAxisAngle) * dist + Math.cos(baseAxisAngle) * thick
      fBases[i3 + 2] = (rng() - 0.5) * 0.22
    }

    // 4. 8 Polarized Photon Packets along Alice (-4.2) -> Bob (+4.2) channel
    const packetIdx = i % 8
    const photon = samplePhotons[packetIdx]
    const polAngle = photon ? polarizationRadians(photon.aliceBit, photon.aliceBasis) : 0
    const pxCenter = -3.85 + packetIdx * 1.1
    const inPacketDist = (rng() - 0.5) * 0.78
    const inPacketThick = (rng() - 0.5) * 0.14
    fPackets[i3] = pxCenter + Math.cos(polAngle) * inPacketDist * 0.35
    fPackets[i3 + 1] = Math.sin(polAngle) * inPacketDist + Math.cos(polAngle) * inPacketThick
    fPackets[i3 + 2] = Math.cos(polAngle) * inPacketDist * 0.65 + (rng() - 0.5) * 0.16

    // 5. Sifting & QBER Matrix (Matched retained row at y=+0.85, Discarded row at y=-1.35)
    const matched = photon ? photon.matched : packetIdx % 2 === 0
    const isErr = photon ? photon.error : packetIdx === 5
    const colX = -3.5 + packetIdx * 1.0
    const rowY = matched ? 0.85 : -1.35
    const cellX = (rng() - 0.5) * 0.56
    const cellY = (rng() - 0.5) * (matched ? 0.65 : 0.36)
    fSift[i3] = colX + cellX
    fSift[i3 + 1] = rowY + cellY
    fSift[i3 + 2] = (rng() - 0.5) * 0.25 + (matched ? 0.2 : -0.6)

    particleMeta[i4] = packetIdx
    particleMeta[i4 + 1] = matched ? 1 : 0
    particleMeta[i4 + 2] = isErr ? 1 : 0
    particleMeta[i4 + 3] = jSeed
  }

  return { fSparse, fRosette, fQubit, fBases, fPackets, fSift, particleMeta }
}

const COLOR_BG_DARK = new THREE.Color('#12070a')
const COLOR_BG_IVORY = new THREE.Color('#ebe4d8')
const COLOR_BG_ALERT = new THREE.Color('#1c0609')

const COLOR_PT_BONE = new THREE.Color('#efe7dc')
const COLOR_PT_INK = new THREE.Color('#231216')
const COLOR_PT_CYAN = new THREE.Color('#8fd3f4')
const COLOR_PT_RED = new THREE.Color('#ff5a67')
const COLOR_PT_AMBER = new THREE.Color('#e2a856')
const COLOR_PT_MUTED = new THREE.Color('#6f5e62')

function QuantumConstructRig({
  scrollRef,
  simulation,
  reducedMotion,
  isMobile
}: StageProps) {
  const count = isMobile ? PARTICLE_COUNT_MOBILE : PARTICLE_COUNT_DESKTOP
  const { camera } = useThree()

  const bgColorRef = useRef<THREE.Color>(null)
  const pointsRef = useRef<THREE.Points>(null)
  const coreGroupRef = useRef<THREE.Group>(null)
  const outerRingRef = useRef<THREE.Mesh>(null)
  const innerRingRef = useRef<THREE.Mesh>(null)
  const zRingRef = useRef<THREE.Mesh>(null)
  const xRingRef = useRef<THREE.Mesh>(null)
  const aliceGateRef = useRef<THREE.Group>(null)
  const bobGateRef = useRef<THREE.Group>(null)
  const eveGateRef = useRef<THREE.Group>(null)
  const channelRailRef = useRef<THREE.Mesh>(null)

  const smoothPRef = useRef(0)

  const formations = useMemo(() => buildFormations(count, simulation), [count, simulation])

  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry()
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    pos.set(formations.fSparse)
    for (let i = 0; i < count; i++) {
      col[i * 3] = COLOR_PT_BONE.r
      col[i * 3 + 1] = COLOR_PT_BONE.g
      col[i * 3 + 2] = COLOR_PT_BONE.b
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

    // --- 1. Background Color Choreography (Dark Oxblood <-> Warm Ivory <-> Alert Crimson) ---
    const ivory1 = smoothstep(0.12, 0.17, p) * (1 - smoothstep(0.35, 0.40, p))
    const alertWave = smoothstep(0.65, 0.70, p) * (1 - smoothstep(0.78, 0.82, p))
    const ivory2 = smoothstep(0.79, 0.83, p) * (1 - smoothstep(0.90, 0.94, p))
    const ivoryBlend = Math.max(ivory1, ivory2)

    if (bgColorRef.current) {
      bgColorRef.current.copy(COLOR_BG_DARK).lerp(COLOR_BG_ALERT, alertWave).lerp(COLOR_BG_IVORY, ivoryBlend)
    }

    // --- 2. Formation Blend Weights across the 8 Acts ---
    // Start partially coalesced (0.42) at p=0 so the protagonist construct is immediately legible on first paint
    const wAssemble = 0.42 + smoothstep(0.0, 0.11, p) * 0.58
    const wQubit = smoothstep(0.12, 0.21, p)
    const wBases = smoothstep(0.25, 0.34, p)
    const wChannel = smoothstep(0.39, 0.48, p)
    const wEve = smoothstep(0.66, 0.74, p) * (1 - smoothstep(0.78, 0.83, p))
    const wSift = smoothstep(0.79, 0.86, p)
    const wFinal = smoothstep(0.91, 0.97, p)

    const { fSparse, fRosette, fQubit, fBases, fPackets, fSift, particleMeta } = formations
    const ptsGeom = pointsRef.current?.geometry
    const posAttr = ptsGeom?.getAttribute('position') as THREE.BufferAttribute | undefined
    const colAttr = ptsGeom?.getAttribute('color') as THREE.BufferAttribute | undefined
    const posArray = posAttr?.array as Float32Array | undefined
    const colArray = colAttr?.array as Float32Array | undefined

    // --- 3. Update 1,440 Particles smoothly in place ---
    if (posArray && colArray && posAttr && colAttr) {
      for (let i = 0; i < count; i++) {
        const i3 = i * 3
        const i4 = i * 4
        const packetIdx = particleMeta[i4]
        const isMatched = particleMeta[i4 + 1] > 0.5
        const isError = particleMeta[i4 + 2] > 0.5
        const jSeed = particleMeta[i4 + 3]

        let x = lerp(fSparse[i3], fRosette[i3], wAssemble)
        let y = lerp(fSparse[i3 + 1], fRosette[i3 + 1], wAssemble)
        let z = lerp(fSparse[i3 + 2], fRosette[i3 + 2], wAssemble)

        x = lerp(x, fQubit[i3], wQubit)
        y = lerp(y, fQubit[i3 + 1], wQubit)
        z = lerp(z, fQubit[i3 + 2], wQubit)

        x = lerp(x, fBases[i3], wBases)
        y = lerp(y, fBases[i3 + 1], wBases)
        z = lerp(z, fBases[i3 + 2], wBases)

        const channelFlow = (p - 0.39) * 3.8
        const pxFlow = fPackets[i3] + Math.sin(elapsed * 1.4 + packetIdx * 0.7) * 0.08 + Math.sin(channelFlow) * 0.25
        let pyFlow = fPackets[i3 + 1]
        let pzFlow = fPackets[i3 + 2]

        if (wEve > 0.01 && packetIdx >= 4) {
          const jitter = wEve * (isError ? 0.55 : 0.24)
          pyFlow += Math.sin(elapsed * 7.5 + jSeed * 3.1) * jitter
          pzFlow += Math.cos(elapsed * 6.2 + jSeed * 2.7) * jitter
        }

        x = lerp(x, pxFlow, wChannel)
        y = lerp(y, pyFlow, wChannel)
        z = lerp(z, pzFlow, wChannel)

        x = lerp(x, fSift[i3], wSift)
        y = lerp(y, fSift[i3 + 1], wSift)
        z = lerp(z, fSift[i3 + 2], wSift)

        x = lerp(x, fRosette[i3] * 0.86, wFinal)
        y = lerp(y, fRosette[i3 + 1] * 0.86, wFinal)
        z = lerp(z, fRosette[i3 + 2] * 0.86, wFinal)

        const breathe = reducedMotion ? 0 : Math.sin(elapsed * 1.6 + jSeed) * 0.025
        posArray[i3] = x + breathe
        posArray[i3 + 1] = y + Math.cos(elapsed * 1.3 + jSeed) * 0.025
        posArray[i3 + 2] = z

        tmpColor.copy(COLOR_PT_BONE).lerp(COLOR_PT_INK, ivoryBlend)

        const basisAccent = wBases * (1 - wChannel)
        if (basisAccent > 0.05) {
          tmpColor.lerp(i % 2 === 0 ? COLOR_PT_CYAN : COLOR_PT_AMBER, basisAccent * 0.58)
        }

        if (wChannel > 0.1 && wSift < 0.8) {
          if (wEve > 0.1 && packetIdx >= 4) {
            tmpColor.lerp(COLOR_PT_RED, wEve * 0.85)
          } else if (isMatched) {
            tmpColor.lerp(COLOR_PT_CYAN, wChannel * (1 - wEve) * 0.55)
          }
        }

        if (wSift > 0.1 && wFinal < 0.9) {
          const sWeight = wSift * (1 - wFinal)
          if (!isMatched) {
            tmpColor.lerp(COLOR_PT_MUTED, sWeight * 0.72)
          } else if (isError) {
            tmpColor.lerp(COLOR_PT_RED, sWeight * 0.92)
          } else {
            tmpColor.lerp(ivoryBlend > 0.5 ? COLOR_PT_INK : COLOR_PT_CYAN, sWeight * 0.7)
          }
        }

        if (wFinal > 0.1) {
          tmpColor.lerp(i % 5 === 0 ? COLOR_PT_CYAN : COLOR_PT_BONE, wFinal * 0.8)
        }

        colArray[i3] = tmpColor.r
        colArray[i3 + 1] = tmpColor.g
        colArray[i3 + 2] = tmpColor.b
      }

      posAttr.needsUpdate = true
      colAttr.needsUpdate = true
    }

    // --- 4. Construct Rotation & Precision Instrument Rings ---
    if (coreGroupRef.current) {
      const rotAmp = 1 - wChannel * (1 - wFinal)
      coreGroupRef.current.rotation.y = (elapsed * 0.14 + p * Math.PI * 1.4) * rotAmp
      coreGroupRef.current.rotation.x = Math.sin(p * Math.PI * 2) * 0.22 * rotAmp
    }

    const ringVis = (wAssemble * (1 - wBases)) + wFinal
    if (outerRingRef.current) {
      outerRingRef.current.scale.setScalar(0.5 + ringVis * 1.85)
      outerRingRef.current.visible = ringVis > 0.03
      outerRingRef.current.rotation.z = elapsed * 0.1 + p * 3
      const mat = outerRingRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = clamp01(ringVis * 0.32)
      mat.color.copy(ivoryBlend > 0.5 ? COLOR_PT_INK : COLOR_PT_BONE)
    }
    if (innerRingRef.current) {
      innerRingRef.current.scale.setScalar(0.35 + ringVis * 1.15)
      innerRingRef.current.visible = ringVis > 0.03
      innerRingRef.current.rotation.z = -elapsed * 0.18 - p * 4
      const mat = innerRingRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = clamp01(ringVis * 0.4)
      mat.color.copy(COLOR_PT_CYAN)
    }

    // Scene C dual-basis frames
    const dualVis = wBases * (1 - wChannel)
    if (zRingRef.current && xRingRef.current) {
      zRingRef.current.visible = dualVis > 0.02
      xRingRef.current.visible = dualVis > 0.02
      zRingRef.current.position.x = lerp(0, -2.25, dualVis)
      xRingRef.current.position.x = lerp(0, 2.25, dualVis)
      zRingRef.current.scale.setScalar(0.6 + dualVis * 0.9)
      xRingRef.current.scale.setScalar(0.6 + dualVis * 0.9)
      ;(zRingRef.current.material as THREE.MeshBasicMaterial).opacity = dualVis * 0.45
      ;(xRingRef.current.material as THREE.MeshBasicMaterial).opacity = dualVis * 0.45
    }

    // Scenes D, E, F: Alice, Bob, Eve apparatus & optical channel rail
    const railVis = wChannel * (1 - wSift)
    if (channelRailRef.current) {
      channelRailRef.current.visible = railVis > 0.02
      channelRailRef.current.scale.x = Math.max(0.01, railVis)
      ;(channelRailRef.current.material as THREE.MeshBasicMaterial).opacity = railVis * 0.28
    }
    if (aliceGateRef.current) {
      aliceGateRef.current.visible = railVis > 0.02
      aliceGateRef.current.scale.setScalar(0.3 + railVis * 0.7)
      aliceGateRef.current.rotation.x = elapsed * 0.4
    }
    const bobVis = smoothstep(0.50, 0.58, p) * (1 - wSift)
    if (bobGateRef.current) {
      bobGateRef.current.visible = bobVis > 0.02
      bobGateRef.current.scale.setScalar(0.2 + bobVis * 0.8)
      bobGateRef.current.rotation.x = -elapsed * 0.55
    }
    if (eveGateRef.current) {
      eveGateRef.current.visible = wEve > 0.02
      eveGateRef.current.scale.setScalar(0.15 + wEve * 0.95)
      eveGateRef.current.position.y = lerp(2.8, 0, wEve)
      eveGateRef.current.rotation.z = elapsed * 0.9
    }

    // --- 5. Choreographed 3D Camera Path ---
    const camZ =
      lerp(9.6, 6.2, wAssemble) +
      Math.sin(wQubit * Math.PI) * -0.6 +
      wBases * (1 - wChannel) * 1.4 +
      wChannel * (1 - wSift) * 0.6 -
      wEve * 1.1 +
      wSift * (1 - wFinal) * 0.8
    const camX =
      Math.sin(p * Math.PI * 2.2) * 0.8 * (1 - wChannel) +
      (smoothstep(0.39, 0.53, p) * -1.1 + smoothstep(0.53, 0.65, p) * 2.3) * (1 - wEve) * (1 - wSift)
    const camY =
      lerp(0.6, 0.15, wAssemble) +
      wBases * (1 - wChannel) * 0.7 +
      wSift * (1 - wFinal) * 0.35

    camTarget.set(camX, camY, isMobile ? camZ * 1.32 : camZ)
    lookTarget.set(
      (smoothstep(0.53, 0.65, p) * 1.2) * (1 - wEve) * (1 - wSift),
      0,
      0
    )

    camera.position.lerp(camTarget, reducedMotion ? 1 : 1 - Math.exp(-7 * dt))
    camera.lookAt(lookTarget)
  })

  return (
    <>
      <color ref={bgColorRef} attach="background" args={['#12070a']} />
      <group ref={coreGroupRef}>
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

        <mesh ref={outerRingRef}>
          <ringGeometry args={[1.18, 1.2, 72]} />
          <meshBasicMaterial color="#efe7dc" transparent opacity={0.28} side={THREE.DoubleSide} />
        </mesh>

        <mesh ref={innerRingRef}>
          <ringGeometry args={[0.74, 0.755, 64]} />
          <meshBasicMaterial color="#8fd3f4" transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Scene C: Dual Measurement Frames (Z rectilinear vs X diagonal) */}
      <mesh ref={zRingRef} visible={false}>
        <ringGeometry args={[1.48, 1.52, 4]} />
        <meshBasicMaterial color="#8fd3f4" transparent opacity={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={xRingRef} visible={false} rotation={[0, 0, Math.PI / 4]}>
        <ringGeometry args={[1.48, 1.52, 4]} />
        <meshBasicMaterial color="#e2a856" transparent opacity={0.4} side={THREE.DoubleSide} />
      </mesh>

      {/* Scenes D–F: Optical Quantum Channel Rail + Alice / Bob / Eve Gates */}
      <mesh ref={channelRailRef} visible={false} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.016, 0.016, 8.6, 12]} />
        <meshBasicMaterial color="#8fd3f4" transparent opacity={0.25} />
      </mesh>

      <group ref={aliceGateRef} position={[-4.35, 0, 0]} visible={false}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.05, 0.026, 12, 48]} />
          <meshBasicMaterial color="#8fd3f4" transparent opacity={0.75} />
        </mesh>
      </group>

      <group ref={bobGateRef} position={[4.35, 0, 0]} visible={false}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.05, 0.026, 12, 48]} />
          <meshBasicMaterial color="#e2a856" transparent opacity={0.75} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, Math.PI / 4]}>
          <torusGeometry args={[0.72, 0.018, 12, 32]} />
          <meshBasicMaterial color="#efe7dc" transparent opacity={0.5} />
        </mesh>
      </group>

      <group ref={eveGateRef} position={[0, 0, 0]} visible={false}>
        <mesh>
          <torusGeometry args={[1.28, 0.032, 12, 6]} />
          <meshBasicMaterial color="#ff5a67" transparent opacity={0.88} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 6]}>
          <torusGeometry args={[0.88, 0.018, 12, 6]} />
          <meshBasicMaterial color="#ff5a67" transparent opacity={0.55} />
        </mesh>
      </group>
    </>
  )
}

export default function QuantumConstructStage3D(props: StageProps) {
  return (
    <div className="cinema-webgl-wrap" aria-hidden="true">
      <WebGLErrorBoundary>
        <Canvas
          dpr={[1, props.isMobile ? 1.5 : 2]}
          camera={{ position: [0, 0.4, 9.6], fov: 42, near: 0.1, far: 60 }}
          gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
        >
          <QuantumConstructRig {...props} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  )
}
