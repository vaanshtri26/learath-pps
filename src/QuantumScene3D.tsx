import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars, Text, Float, Line } from '@react-three/drei'
import * as THREE from 'three'
import type { SimulationResult, Photon as BB84Photon } from './bb84'
import { polarizationRadians } from './polarization'
import type { ThemeMode } from './DiagnosticWidgets'
import WebGLErrorBoundary from './WebGLErrorBoundary'

type OrbitControlsInstance = ComponentRef<typeof OrbitControls>

type SceneProps = {
  eveEnabled: boolean
  result: SimulationResult | null
  animationKey: number
  selectedPhotonId: number | null
  onPhotonSelect: (photonId: number) => void
  onInitialize: () => void
  onToggleEve: () => void
  selectedPhoton: BB84Photon | null
  theme?: ThemeMode
  paused?: boolean
  onTogglePause?: () => void
  onReset?: () => void
}

function NetworkNode({
  position,
  label,
  color,
  active = true,
}: {
  position: [number, number, number]
  label: string
  color: string
  active?: boolean
}) {
  return (
    <group position={position}>
      <Float speed={2} rotationIntensity={0.3} floatIntensity={0.25}>
        <mesh>
          <sphereGeometry args={[0.48, 32, 32]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={active ? 2 : 0.15}
            metalness={0.5}
            roughness={0.2}
            transparent
            opacity={active ? 1 : 0.3}
          />
        </mesh>
        <mesh scale={1.5}>
          <sphereGeometry args={[0.48, 24, 24]} />
          <meshBasicMaterial
            color={color}
            wireframe
            transparent
            opacity={active ? 0.3 : 0.08}
          />
        </mesh>
      </Float>
      <Text
        position={[0, -0.85, 0]}
        fontSize={0.32}
        color="white"
        anchorX="center"
        anchorY="middle"
      >
        {label}
      </Text>
    </group>
  )
}

function TransmissionPhotons({
  photons,
  eveEnabled,
  animationKey,
  selectedPhotonId,
  onPhotonSelect,
  paused = false,
}: {
  photons: BB84Photon[]
  eveEnabled: boolean
  animationKey: number
  selectedPhotonId: number | null
  onPhotonSelect: (photonId: number) => void
  paused?: boolean
}) {
  const meshRefs = useRef<Array<THREE.Mesh | null>>([])
  const elapsedRef = useRef<number>(0)

  useEffect(() => {
    elapsedRef.current = 0
    meshRefs.current.forEach(mesh => {
      if (mesh) mesh.visible = false
    })
  }, [animationKey])

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [])

  useFrame((_, delta) => {
    if (!photons.length) return
    if (!paused) {
      elapsedRef.current += Math.min(delta, 0.05)
    }
    const elapsed = elapsedRef.current
    const stagger = 0.14
    const duration = eveEnabled ? 1.55 : 1.25

    photons.forEach((photon, index) => {
      const mesh = meshRefs.current[index]
      if (!mesh) return

      const localTime = elapsed - index * stagger
      if (localTime < 0) {
        mesh.visible = false
        return
      }

      // Park completed photons on a clean clickable rail below the channel
      // well outside Bob's wireframe sphere so each photon is easy to click.
      if (localTime > duration) {
        mesh.visible = true
        const col = index % 6
        const row = Math.floor(index / 6)
        mesh.position.set(
          -2.5 + col * 1.0,
          -1.65 - row * 0.55,
          0.35
        )
        const finishedMaterial = mesh.material as THREE.MeshBasicMaterial
        finishedMaterial.color.set(
          photon.error ? '#ff4d6d' : photon.matched ? '#64e6b2' : '#38bdf8'
        )
        mesh.scale.setScalar(selectedPhotonId === photon.id ? 1.75 : 1)
        return
      }

      mesh.visible = true
      const progress = Math.min(localTime / duration, 1)
      const alice = new THREE.Vector3(-4, 0, 0)
      const eve = new THREE.Vector3(0, 0, 0)
      const bob = new THREE.Vector3(4, 0, 0)

      const position = eveEnabled
        ? progress < 0.48
          ? alice.clone().lerp(eve, progress / 0.48)
          : eve.clone().lerp(bob, (progress - 0.48) / 0.52)
        : alice.clone().lerp(bob, progress)

      mesh.position.copy(position)

      const material = mesh.material as THREE.MeshBasicMaterial
      const atOrPastEve = eveEnabled && progress >= 0.48
      const interceptionFlash = atOrPastEve && progress < 0.58
      const disturbedAfterEve = atOrPastEve && photon.eveDisturbed
      const arrivedError = !eveEnabled && progress > 0.92 && photon.error
      material.color.set(
        interceptionFlash || disturbedAfterEve || arrivedError ? '#ff4d6d' : '#00ffff'
      )

      const isSelected = selectedPhotonId === photon.id
      mesh.scale.setScalar(isSelected ? 1.75 : 1)
    })
  })

  return (
    <>
      {photons.map((photon, index) => (
        <mesh
          key={`${animationKey}-${photon.id}`}
          ref={mesh => {
            meshRefs.current[index] = mesh
          }}
          visible={false}
          onClick={event => {
            event.stopPropagation()
            onPhotonSelect(photon.id)
          }}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto'
          }}
        >
          <sphereGeometry args={[0.14, 24, 24]} />
          <meshBasicMaterial color="#00ffff" toneMapped={false} />
        </mesh>
      ))}
    </>
  )
}

function PolarizationMarker({ photon }: { photon: BB84Photon }) {
  // Uses the single source of truth from polarization.ts:
  // '+' bit 0 = Horizontal (0 rad), '+' bit 1 = Vertical (PI/2),
  // '×' bit 0 = +45° (PI/4), '×' bit 1 = -45° (-PI/4).
  const aliceAngle = polarizationRadians(photon.aliceBit, photon.aliceBasis)
  const bobAngle = polarizationRadians(photon.bobBit, photon.bobBasis)

  const length = 0.55
  const adx = Math.cos(aliceAngle) * length
  const ady = Math.sin(aliceAngle) * length
  const bdx = Math.cos(bobAngle) * length
  const bdy = Math.sin(bobAngle) * length

  return (
    <group position={[0, 1.85, 0]}>
      <group position={[-1.4, 0, 0]}>
        <Text position={[0, 0.68, 0]} fontSize={0.17} color="#8be9ff" anchorX="center" anchorY="middle">
          {`PHOTON #${photon.id} · ALICE`}
        </Text>
        <Line points={[[-adx, -ady, 0], [adx, ady, 0]]} color="#00e5ff" lineWidth={4} />
        <mesh>
          <sphereGeometry args={[0.08, 16, 16]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
        <Text position={[0, -0.66, 0]} fontSize={0.15} color="#dbeafe" anchorX="center" anchorY="middle">
          {`BIT ${photon.aliceBit} · BASIS ${photon.aliceBasis}`}
        </Text>
      </group>

      <group position={[1.4, 0, 0]}>
        <Text position={[0, 0.68, 0]} fontSize={0.17} color={photon.error ? '#ff7b94' : '#c4b5fd'} anchorX="center" anchorY="middle">
          {`BOB MEASURED (${photon.error ? 'ERROR' : photon.matched ? 'MATCH' : 'DISCARD'})`}
        </Text>
        <Line points={[[-bdx, -bdy, 0], [bdx, bdy, 0]]} color={photon.error ? '#ff4d6d' : '#a855f7'} lineWidth={4} />
        <mesh>
          <sphereGeometry args={[0.08, 16, 16]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
        <Text position={[0, -0.66, 0]} fontSize={0.15} color="#dbeafe" anchorX="center" anchorY="middle">
          {`BIT ${photon.bobBit} · BASIS ${photon.bobBasis}`}
        </Text>
      </group>
    </group>
  )
}

function QuantumNetwork({
  eveEnabled,
  result,
  animationKey,
  controlsRef,
  selectedPhotonId,
  onPhotonSelect,
  selectedPhoton,
  paused = false,
}: Omit<SceneProps, 'onInitialize' | 'onToggleEve' | 'onTogglePause' | 'onReset'> & {
  controlsRef: RefObject<OrbitControlsInstance | null>
}) {
  const visiblePhotons = result?.photons.slice(0, 12) ?? []
  return (
    <>
      <ambientLight intensity={0.65} />
      <pointLight position={[-4, 3, 3]} intensity={35} color="#00ccff" />
      <pointLight position={[4, 3, 3]} intensity={35} color="#a855f7" />
      <pointLight position={[0, -2, 3]} intensity={eveEnabled ? 35 : 8} color="#ff3366" />
      <Stars radius={50} depth={40} count={900} factor={3} saturation={0} fade speed={0.4} />

      <NetworkNode position={[-4, 0, 0]} label="ALICE" color="#00ccff" />
      <NetworkNode position={[0, 0, 0]} label="EVE" color="#ff3366" active={eveEnabled} />
      <NetworkNode position={[4, 0, 0]} label="BOB" color="#a855f7" />

      <Line
        points={[[-4, 0, 0], [4, 0, 0]]}
        color="#334155"
        lineWidth={2}
        transparent
        opacity={0.5}
        dashed
        dashSize={0.2}
        gapSize={0.12}
      />
      <Line points={[[-4, 0, 0], [0, 0, 0]]} color="#00ccff" lineWidth={2} transparent opacity={0.5} />
      <Line points={[[0, 0, 0], [4, 0, 0]]} color="#a855f7" lineWidth={2} transparent opacity={0.5} />

      {selectedPhoton && <PolarizationMarker photon={selectedPhoton} />}

      {result && (
        <TransmissionPhotons
          photons={visiblePhotons}
          eveEnabled={result.eveEnabled}
          animationKey={animationKey}
          selectedPhotonId={selectedPhotonId}
          onPhotonSelect={onPhotonSelect}
          paused={paused}
        />
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan
        enableRotate
        enableZoom
        minDistance={6}
        maxDistance={18}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={(Math.PI * 4) / 5}
        rotateSpeed={0.7}
        zoomSpeed={0.8}
        panSpeed={0.6}
        screenSpacePanning
      />
    </>
  )
}

export default function QuantumScene3D({
  eveEnabled,
  result,
  animationKey,
  selectedPhotonId,
  onPhotonSelect,
  onInitialize,
  onToggleEve,
  selectedPhoton,
  theme = 'dark',
  paused = false,
  onTogglePause,
  onReset,
}: SceneProps) {
  const sectionRef = useRef<HTMLElement>(null)
  const controlsRef = useRef<OrbitControlsInstance | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const syncFullscreenState = () => {
      const active = document.fullscreenElement === sectionRef.current
      setIsFullscreen(active)
      window.requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))
    }
    document.addEventListener('fullscreenchange', syncFullscreenState)
    window.addEventListener('resize', syncFullscreenState)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState)
      window.removeEventListener('resize', syncFullscreenState)
    }
  }, [])

  const toggleFullscreen = async () => {
    const element = sectionRef.current
    if (!element) return
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen()
      else if (!document.fullscreenElement) await element.requestFullscreen()
    } catch (error) {
      console.error('Fullscreen request failed:', error)
    }
  }

  return (
    <section
      ref={sectionRef}
      className={`quantum-3d-section ${isFullscreen ? 'is-fullscreen' : ''}`}
      aria-label="Interactive BB84 quantum network"
    >
      <div className="quantum-3d-heading">
        <div>
          <span className="tag">LIVE 3D NETWORK</span>
          <h2>Quantum Channel</h2>
          <p>Launch BB84 photons from Alice to Bob, toggle Eve, and click any photon sphere to compare polarization.</p>
        </div>
        <div className="quantum-3d-actions">
          <button
            type="button"
            className="quantum-initialize-button"
            onClick={onInitialize}
          >
            {result ? '↻ RUN AGAIN' : '⚛ START BB84'}
          </button>
          {onTogglePause && result && (
            <button
              type="button"
              className="quantum-reset-button"
              onClick={onTogglePause}
            >
              {paused ? '▶ RESUME' : '⏸ PAUSE'}
            </button>
          )}
          <button
            type="button"
            className={`eve-toggle compact-toggle ${eveEnabled ? 'active' : ''}`}
            onClick={onToggleEve}
            aria-pressed={eveEnabled}
          >
            {eveEnabled ? 'EVE: ON' : 'EVE: OFF'}
          </button>
          {onReset && result && (
            <button
              type="button"
              className="quantum-reset-button"
              onClick={onReset}
            >
              ✕ RESET
            </button>
          )}
          <button
            type="button"
            className="quantum-reset-button"
            onClick={() => controlsRef.current?.reset()}
          >
            ↺ RESET VIEW
          </button>
          <button
            type="button"
            className="quantum-fullscreen-button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? '↙ EXIT FULLSCREEN' : '⛶ FULLSCREEN'}
          </button>
        </div>
      </div>

      <div className="quantum-3d-controls">
        <span>{result ? `● RUN #${result.runId} · ${result.photons.length} PHOTONS` : '● READY · CLICK INITIALIZE BB84'}</span>
        <span>{result ? `SHOWING PHOTONS #1–#${Math.min(result.photons.length, 12)} · CLICK A SPHERE BELOW` : 'NO ACTIVE TRANSMISSION'}</span>
        <span>{result ? (result.eveEnabled ? `● ATTACK: ${result.attackMode.toUpperCase()}` : '● CLEAN CHANNEL') : (eveEnabled ? '● EVE ARMED' : '● EVE STANDBY')}</span>
      </div>

      <div className="quantum-3d-canvas">
        <WebGLErrorBoundary>
          <Canvas
            camera={{ position: [0, 2.4, 10.2], fov: 48 }}
            dpr={[1, 1.5]}
            gl={{ antialias: true }}
          >
            <color attach="background" args={[theme === 'dark' ? '#12080a' : '#26181b']} />
            <QuantumNetwork
              eveEnabled={eveEnabled}
              result={result}
              animationKey={animationKey}
              controlsRef={controlsRef}
              selectedPhotonId={selectedPhotonId}
              onPhotonSelect={onPhotonSelect}
              selectedPhoton={selectedPhoton}
              paused={paused}
            />
          </Canvas>
        </WebGLErrorBoundary>
      </div>

      <div className="quantum-3d-hint" aria-label="3D navigation instructions">
        <span>CYAN = SIFTED / CLEAN</span>
        <span>GREEN = MATCHED KEY BIT</span>
        <span>RED = ERROR / DISTURBED</span>
        <span>DRAG TO ROTATE · SCROLL TO ZOOM</span>
      </div>
    </section>
  )
}
