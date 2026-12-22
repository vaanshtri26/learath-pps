import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { IBM_HARDWARE_RESULTS } from './ibmHardware'
import {
  BASELINE_PALETTE,
  clamp01,
  computeEveDiagnosticFromRawCounts,
  computeEvidenceStage,
  computeEvidenceWellLayout,
  computeProcessStepState,
  getPrepareStateDescriptor,
  mulberry32,
  orderEvidenceWells,
  type BaselineInteractiveState
} from './baselineStory'

export interface BaselineScrollRef {
  progress: number
}

export interface SpecimenRotationRef {
  yaw: number
  pitch: number
  targetYaw: number
  targetPitch: number
}

export interface PointerTrackRef {
  nx: number
  ny: number
  inside: boolean
}

export interface BaselineStage3DProps {
  scrollRef: React.MutableRefObject<BaselineScrollRef>
  specimenRotationRef: React.MutableRefObject<SpecimenRotationRef>
  pointerRef: React.MutableRefObject<PointerTrackRef>
  interactive: BaselineInteractiveState
  reducedMotion: boolean
  isMobile: boolean
  paused: boolean
  hoveredWellIndex: number | null
  selectedWellIndex: number | null
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/* ============================================================================
   UNIFIED SPECIMEN SYSTEM (SCENES 00, 01, 02, 03, 04, 05 & 08)
   Single GPU THREE.Points draw call: 1,728 desktop / 512 mobile
   ============================================================================ */

const EYE_SPECIMEN_VERTEX = /* glsl */ `
  attribute vec3 aBlochPos;
  attribute vec3 aNormal;
  attribute vec2 aEyeUv;
  attribute float aBlochRole;
  attribute float aTone;
  attribute float aSeed;

  uniform float uMorph;
  uniform float uCoreAlpha;
  uniform float uEyeOpen;
  uniform vec2 uPointer;
  uniform float uHoverStrength;
  uniform float uYaw;
  uniform float uPitch;
  uniform vec2 uStageShift;
  uniform float uPixelRatio;
  uniform float uPointScale;

  // G3 Choreography uniforms (Scenes 02, 03, 04, 05, 08)
  uniform float uTime;
  uniform float uPrepMix;
  uniform float uPrepAngle;
  uniform float uShellOpen;
  uniform float uProcessFlip;
  uniform float uProcessTurn;
  uniform float uCollapseT;
  uniform float uCollapseError;
  uniform float uFractureT;
  uniform float uEveWrongBasis;
  uniform float uEveErrorFrac;
  uniform float uCalmVerdict;

  varying float vGlyphKind;
  varying vec3 vColor;
  varying float vAlpha;

  mat3 rotY(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
  }

  mat3 rotX(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
  }

  mat3 rotZ(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
  }

  void main() {
    // Approved G1 Cybernetic Diagnostic Palette tokens
    vec3 colRecessed  = vec3(0.055, 0.047, 0.043);   // #0E0C0B
    vec3 colTaupe     = vec3(0.180, 0.157, 0.145);   // #2E2825
    vec3 colBorder    = vec3(0.227, 0.200, 0.188);   // #3A3330
    vec3 colStone     = vec3(0.651, 0.612, 0.576);   // #A69C93
    vec3 colBone      = vec3(0.902, 0.875, 0.835);   // #E6DFD5
    vec3 colQuantum   = vec3(0.471, 0.718, 0.761);   // #78B7C2
    vec3 colVermilion = vec3(0.937, 0.396, 0.251);   // #EF6540

    // ---- SCENE 00: GLYPH-MATRIX APERTURE EYE ----
    float ux = aEyeUv.x;
    float uy = aEyeUv.y;
    float lidCurve = max(0.0, 0.58 * (1.0 - ux * ux * 1.12)) * uEyeOpen;
    float absY = abs(uy);

    vec2 gaze = clamp(uPointer * vec2(0.24, 0.16), vec2(-0.24, -0.15), vec2(0.24, 0.15));
    vec2 irisDelta = vec2(ux, uy) - gaze;
    float irisDist = length(irisDelta * vec2(1.0, 1.32));

    vec2 catchDelta = irisDelta - vec2(0.065, 0.055);
    float catchDist = length(catchDelta * vec2(1.0, 1.2));

    vec3 eyeColor = colTaupe;
    float eyeGlyph = 0.0;
    float eyeAlpha = 0.42;

    if (abs(ux) < 0.94 && absY <= lidCurve) {
      if (catchDist < 0.062 && uEyeOpen > 0.35) {
        eyeColor = colBone;
        eyeGlyph = 3.0;
        eyeAlpha = 1.0;
      } else if (irisDist < 0.13) {
        eyeColor = colRecessed;
        eyeGlyph = 3.0;
        eyeAlpha = 0.96;
      } else if (irisDist < 0.30) {
        eyeColor = colQuantum;
        eyeGlyph = irisDist < 0.22 ? 3.0 : 2.0;
        eyeAlpha = 0.98;
      } else {
        eyeColor = colStone;
        eyeGlyph = 1.0;
        eyeAlpha = 0.55;
      }
    } else if (abs(ux) < 0.96 && absY <= lidCurve + 0.13) {
      eyeColor = colBone;
      eyeGlyph = absY <= lidCurve + 0.065 ? 3.0 : 2.0;
      eyeAlpha = 0.94;
    } else if (abs(ux) < 0.98 && absY <= lidCurve + 0.28) {
      eyeColor = colBorder;
      eyeGlyph = 1.0;
      eyeAlpha = 0.62;
    }

    // ---- SCENE 01–05 & 08: ORDERED-DITHER BLOCH VOXEL CORE ----
    // Free-rotated Bloch coordinates (Scene 01 & Scene 08 calm bookend)
    mat3 freeRot = rotY(uYaw) * rotX(uPitch);
    vec3 blochFree = freeRot * aBlochPos;
    vec3 normFree = normalize(freeRot * aNormal);

    // Scene 02 Prepare: align state axis onto exact target polarization analogy (0°, 90°, +45°, -45°)
    // Base spine lies along +Y (90°), so rotate Z by (uPrepAngle - PI/2)
    float prepRotZ = uPrepAngle - 1.5707963;
    mat3 prepRot = rotZ(prepRotZ) * rotY(0.18) * rotX(0.10);
    vec3 blochPrep = prepRot * aBlochPos;
    vec3 normPrep = normalize(prepRot * aNormal);

    // Scene 03 Process: inside parted shell, apply X (180° flip) and H (90° turn) to spine & poles
    float isSpineOrPole = aBlochRole > 1.5 ? 1.0 : 0.0;
    mat3 procCoreRot = rotZ(-uProcessTurn) * rotZ(uProcessFlip);
    vec3 blochProcLocal = isSpineOrPole > 0.5 ? (procCoreRot * aBlochPos * 0.72) : aBlochPos;
    vec3 normProcLocal = isSpineOrPole > 0.5 ? normalize(procCoreRot * aNormal) : aNormal;

    // Blend between free Bloch view, Scene 02 Prepare snap, and Scene 03 interior gate view
    vec3 blochRot = mix(blochFree, blochPrep, uPrepMix);
    vec3 normRot = normalize(mix(normFree, normPrep, uPrepMix));

    float procBlend = clamp(uShellOpen, 0.0, 1.0);
    blochRot = mix(blochRot, blochProcLocal, procBlend);
    normRot = normalize(mix(normRot, normProcLocal, procBlend));

    // Radial shell parting (Scene 01 hover + Scene 03 dive inside shell)
    vec2 ptrWorld = uPointer * vec2(2.6, 1.8) - uStageShift;
    float radialAlign = 1.0 - smoothstep(0.25, 2.3, length(blochRot.xy - ptrWorld));
    float shellMask = aBlochRole < 0.5 ? 1.0 : 0.0;
    float hoverPart = uHoverStrength * shellMask * (0.28 + 0.72 * radialAlign) * 0.68;
    float shellDivePart = uShellOpen * shellMask * (1.25 + 0.45 * aSeed);
    vec3 blochParted = blochRot + normRot * (hoverPart + shellDivePart);

    // Scene 05 Intruder fracture: split across x = 0 cut gap & gently disperse disturbed resent half
    float isResentHalf = step(0.0, blochParted.x);
    float isDisturbedVoxel = isResentHalf * step(aSeed, uEveErrorFrac);
    if (uFractureT > 0.001) {
      float gapShift = (isResentHalf > 0.5 ? 0.55 : -0.45) * uFractureT;
      blochParted.x += gapShift;
      // Wrong basis scatters disturbed voxels visibly along diagonal/orthogonal axis with calm slow drift
      float scatterAmt = uFractureT * isDisturbedVoxel * (0.32 + 0.85 * uEveWrongBasis);
      vec3 scatterDir = normalize(vec3(0.55, (aSeed - 0.5) * 2.2, (aTone - 0.5) * 1.4));
      float calmDrift = uTime > 0.0 ? sin(uTime * 0.75 + aSeed * 6.2831853) * 0.045 * uFractureT * isDisturbedVoxel : 0.0;
      blochParted += scatterDir * (scatterAmt + calmDrift);
    }

    // Scene 04 Measure: smooth collapse into ONE single crisp center pixel
    blochParted = mix(blochParted, vec3(0.0, 0.0, 0.0), uCollapseT);

    // Apply viewport stage shift
    blochParted.xy += uStageShift;

    // Ordered dither tone + lighting across Bloch shell
    float lightDir = dot(normRot, normalize(vec3(0.45, 0.72, 0.55)));
    float dither = lightDir + (aTone - 0.5) * 0.42;

    vec3 blochColor = colTaupe;
    float blochGlyph = 1.0;
    float blochAlpha = 0.86;

    if (aBlochRole > 2.5) {
      blochColor = colBone;
      blochGlyph = 3.0;
      blochAlpha = 1.0;
    } else if (aBlochRole > 1.5) {
      blochColor = colQuantum;
      blochGlyph = 3.0;
      blochAlpha = 1.0;
    } else if (aBlochRole > 0.5) {
      blochColor = colStone;
      blochGlyph = 2.0;
      blochAlpha = 0.78;
    } else {
      if (dither > 0.34) {
        blochColor = colBone;
        blochGlyph = 3.0;
        blochAlpha = 0.96;
      } else if (dither > -0.10) {
        blochColor = colStone;
        blochGlyph = 2.0;
        blochAlpha = 0.84;
      } else {
        blochColor = colTaupe;
        blochGlyph = 1.0;
        blochAlpha = 0.72;
      }
    }

    // Dim parted outer shell slightly in Scene 03 so internal circuit wire & state core read crisply
    if (uShellOpen > 0.05 && shellMask > 0.5) {
      blochAlpha *= mix(1.0, 0.34, clamp(uShellOpen, 0.0, 1.0));
    }

    // Scene 05 Intruder tinting: ONLY disturbed voxels shift to #EF6540 vermilion; undisturbed stay #78B7C2
    if (uFractureT > 0.001) {
      vec3 eveNormalTint = mix(blochColor, colQuantum, 0.55 * isResentHalf);
      blochColor = mix(blochColor, eveNormalTint, uFractureT);
      if (isDisturbedVoxel > 0.5) {
        blochColor = mix(blochColor, colVermilion, uFractureT);
        blochGlyph = 3.0;
        blochAlpha = mix(blochAlpha, 0.98, uFractureT);
      }
    }

    // Scene 04 Collapse pixel tinting: bone/quantum center pixel (vermilion ring only on real matched error)
    if (uCollapseT > 0.05) {
      vec3 collapsedCol = mix(colBone, colQuantum, 0.45);
      if (uCollapseError > 0.5 && aSeed > 0.72) {
        collapsedCol = colVermilion;
      }
      blochColor = mix(blochColor, collapsedCol, uCollapseT);
      blochGlyph = mix(blochGlyph, 3.0, uCollapseT);
      blochAlpha = mix(blochAlpha, 1.0, uCollapseT);
    }

    // Scene 08 Verdict calm equilibrium: subtly brighten ice-phosphor harmony, zero vermilion
    if (uCalmVerdict > 0.01 && aBlochRole > 0.5) {
      blochColor = mix(blochColor, colQuantum, 0.35 * uCalmVerdict);
    }

    // ---- STAGGERED Z-DETACHMENT MORPH (0.06 -> 0.14) ----
    float stagger = aSeed * 0.28;
    float localMorph = clamp((uMorph * 1.28 - stagger), 0.0, 1.0);
    float eased = localMorph * localMorph * (3.0 - 2.0 * localMorph);

    vec3 pos = mix(position, blochParted, eased);
    float zBurst = sin(eased * 3.14159265) * (0.65 + aSeed * 1.45) * (aSeed > 0.5 ? 1.0 : -0.65);
    pos.z += zBurst;

    vColor = mix(eyeColor, blochColor, eased);
    vGlyphKind = mix(eyeGlyph, blochGlyph, eased);
    vAlpha = mix(eyeAlpha, blochAlpha, eased) * uCoreAlpha;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float baseSize = mix(11.5, 9.5, eased) * uPointScale;
    if (aBlochRole > 1.5 && eased > 0.5) {
      baseSize *= 1.18;
    }
    // Single crisp central pixel boost during Scene 04 collapse
    baseSize = mix(baseSize, 15.0 * uPointScale, uCollapseT);
    gl_PointSize = clamp(baseSize * uPixelRatio * (7.2 / max(1.5, -mvPos.z)), 2.0, 28.0);
  }
`

const EYE_SPECIMEN_FRAGMENT = /* glsl */ `
  varying float vGlyphKind;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;

    vec2 uv = gl_PointCoord;
    vec2 centered = abs(uv - 0.5);
    float boxDist = max(centered.x, centered.y);

    // Procedural crisp pixel glyphs: · (0), ▪ (1), □ (2), ■ (3)
    float mask = 0.0;
    if (vGlyphKind < 0.5) {
      mask = boxDist < 0.16 ? 1.0 : 0.0;
    } else if (vGlyphKind < 1.5) {
      mask = boxDist < 0.28 ? 1.0 : 0.0;
    } else if (vGlyphKind < 2.5) {
      mask = (boxDist < 0.44 && boxDist > 0.24) ? 1.0 : 0.0;
    } else {
      mask = boxDist < 0.44 ? 1.0 : 0.0;
    }

    if (mask < 0.5) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`

/* ============================================================================
   SCENE 06: 24,576 REAL IBM HARDWARE SHOTS IN 24 WELLS (1 SINGLE DRAW CALL)
   Desktop: 24,576 dots (1 dot = 1 shot) · Mobile: 6,144 dots (1 dot = 4 shots)
   ============================================================================ */

const EVIDENCE_VERTEX = /* glsl */ `
  attribute vec3 aPourStart;
  attribute vec3 aSortedPos;
  attribute vec3 aComparePos;
  attribute vec3 aColor;
  attribute float aWellIndex;
  attribute float aIsMatched;
  attribute float aDropDelay;

  uniform float uEvidenceAlpha;
  uniform float uPourT;
  uniform float uSortT;
  uniform float uCompareT;
  uniform float uHoveredWell;
  uniform float uSelectedWell;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float pLocal = clamp((uPourT * 1.35 - aDropDelay * 0.35), 0.0, 1.0);
    float pEase = 1.0 - pow(1.0 - pLocal, 3.0);

    vec3 pos = mix(aPourStart, position, pEase);
    pos = mix(pos, aSortedPos, uSortT);
    pos = mix(pos, aComparePos, uCompareT);

    float isHovered = (uHoveredWell >= -0.5 && abs(aWellIndex - uHoveredWell) < 0.25) ? 1.0 : 0.0;
    float isSelected = (uSelectedWell >= -0.5 && abs(aWellIndex - uSelectedWell) < 0.25) ? 1.0 : 0.0;
    float anyFocus = (uHoveredWell >= -0.5 || uSelectedWell >= -0.5) ? 1.0 : 0.0;
    float isFocused = max(isHovered, isSelected);

    if (isFocused > 0.5) {
      pos.z += 0.35;
    }

    float mismatchDim = mix(1.0, 0.22, (1.0 - aIsMatched) * uSortT);
    float focusDim = anyFocus > 0.5 ? mix(0.48, 1.0, isFocused) : 1.0;

    vColor = aColor;
    vAlpha = uEvidenceAlpha * smoothstep(0.0, 0.14, pLocal) * max(mismatchDim, isFocused * 0.95) * focusDim;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float scalePt = mix(1.0, 0.65, (1.0 - aIsMatched) * uSortT);
    float basePt = uPointScale * scalePt * (isFocused > 0.5 ? 1.35 : 1.0);
    gl_PointSize = clamp(basePt * uPixelRatio * (7.2 / max(1.5, -mvPos.z)), 1.5, 11.0);
  }
`

const EVIDENCE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 c = abs(gl_PointCoord - 0.5);
    if (max(c.x, c.y) > 0.45) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`

function buildEyeSpecimenGeometry(isMobile: boolean): THREE.BufferGeometry {
  const cols = isMobile ? 32 : 48
  const rows = isMobile ? 16 : 36
  const total = cols * rows

  const eyePositions = new Float32Array(total * 3)
  const blochPositions = new Float32Array(total * 3)
  const normals = new Float32Array(total * 3)
  const eyeUvs = new Float32Array(total * 2)
  const blochRoles = new Float32Array(total)
  const tones = new Float32Array(total)
  const seeds = new Float32Array(total)

  const rng = mulberry32(2026001)
  const eyeSpanX = isMobile ? 3.9 : 5.4
  const eyeSpanY = isMobile ? 2.1 : 3.2

  const spineCount = Math.floor(total * 0.08)
  const ringCount = Math.floor(total * 0.12)
  const poleCount = Math.max(8, Math.floor(total * 0.02))
  const shellCount = total - spineCount - ringCount - poleCount

  const blochTargets: Array<{ x: number; y: number; z: number; nx: number; ny: number; nz: number; role: number }> = []
  const radius = isMobile ? 1.18 : 1.48

  for (let i = 0; i < poleCount; i++) {
    const isNorth = i % 2 === 0
    const ySign = isNorth ? 1 : -1
    const angle = (i / poleCount) * Math.PI * 2
    const r = 0.09
    blochTargets.push({
      x: Math.cos(angle) * r,
      y: ySign * (radius + 0.08),
      z: Math.sin(angle) * r,
      nx: 0,
      ny: ySign,
      nz: 0,
      role: 3.0
    })
  }

  for (let i = 0; i < spineCount; i++) {
    const t = spineCount > 1 ? i / (spineCount - 1) : 0.5
    const y = (t * 2 - 1) * radius
    const ringAngle = i * 2.39996
    const thickness = 0.055
    blochTargets.push({
      x: Math.cos(ringAngle) * thickness,
      y,
      z: Math.sin(ringAngle) * thickness,
      nx: Math.cos(ringAngle),
      ny: 0,
      nz: Math.sin(ringAngle),
      role: 2.0
    })
  }

  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2
    const r = radius * 1.04
    blochTargets.push({
      x: Math.cos(angle) * r,
      y: 0,
      z: Math.sin(angle) * r,
      nx: Math.cos(angle),
      ny: 0,
      nz: Math.sin(angle),
      role: 1.0
    })
  }

  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < shellCount; i++) {
    const yUnit = 1 - ((i + 0.5) / shellCount) * 2
    const radial = Math.sqrt(Math.max(0, 1 - yUnit * yUnit))
    const theta = goldenAngle * i
    const nx = Math.cos(theta) * radial
    const ny = yUnit
    const nz = Math.sin(theta) * radial
    const q = isMobile ? 12 : 16
    blochTargets.push({
      x: Math.round(nx * radius * q) / q,
      y: Math.round(ny * radius * q) / q,
      z: Math.round(nz * radius * q) / q,
      nx,
      ny,
      nz,
      role: 0.0
    })
  }

  for (let i = blochTargets.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = blochTargets[i]
    blochTargets[i] = blochTargets[j]
    blochTargets[j] = tmp
  }

  const bayer = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  ]

  let idx = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ux = (c / (cols - 1)) * 2 - 1
      const uy = 1 - (r / (rows - 1)) * 2
      eyePositions[idx * 3] = ux * (eyeSpanX * 0.5)
      eyePositions[idx * 3 + 1] = uy * (eyeSpanY * 0.5)
      eyePositions[idx * 3 + 2] = 0

      eyeUvs[idx * 2] = ux
      eyeUvs[idx * 2 + 1] = uy

      const target = blochTargets[idx]
      blochPositions[idx * 3] = target.x
      blochPositions[idx * 3 + 1] = target.y
      blochPositions[idx * 3 + 2] = target.z

      normals[idx * 3] = target.nx
      normals[idx * 3 + 1] = target.ny
      normals[idx * 3 + 2] = target.nz

      blochRoles[idx] = target.role
      tones[idx] = bayer[(r % 4) * 4 + (c % 4)] / 15
      seeds[idx] = rng()
      idx++
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(eyePositions, 3))
  geo.setAttribute('aBlochPos', new THREE.BufferAttribute(blochPositions, 3))
  geo.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3))
  geo.setAttribute('aEyeUv', new THREE.BufferAttribute(eyeUvs, 2))
  geo.setAttribute('aBlochRole', new THREE.BufferAttribute(blochRoles, 1))
  geo.setAttribute('aTone', new THREE.BufferAttribute(tones, 1))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
  return geo
}

function buildEvidenceGeometry(isMobile: boolean): THREE.BufferGeometry {
  const wells = orderEvidenceWells(IBM_HARDWARE_RESULTS.raw_counts)
  const layouts = computeEvidenceWellLayout(wells, isMobile)
  const microDim = isMobile ? 16 : 32
  const dotsPerWell = microDim * microDim
  const totalDots = wells.length * dotsPerWell

  const gridPos = new Float32Array(totalDots * 3)
  const pourStart = new Float32Array(totalDots * 3)
  const sortedPos = new Float32Array(totalDots * 3)
  const comparePos = new Float32Array(totalDots * 3)
  const colors = new Float32Array(totalDots * 3)
  const wellIndices = new Float32Array(totalDots)
  const isMatchedArr = new Float32Array(totalDots)
  const dropDelays = new Float32Array(totalDots)

  const colQuantum = new THREE.Color(BASELINE_PALETTE.accentQuantum)
  const colStone = new THREE.Color(BASELINE_PALETTE.inkMuted)
  const colVermilion = new THREE.Color(BASELINE_PALETTE.accentVermilion)

  let cursor = 0
  for (let w = 0; w < wells.length; w++) {
    const well = wells[w]
    const layout = layouts[w]
    const c = well.circuit
    const count0 = c.bob_counts['0'] ?? 0
    const count1 = c.bob_counts['1'] ?? 0
    const totalShots = count0 + count1
    const wrongBits = c.alice_bit === 0 ? count1 : count0
    const matched = c.bases_match

    const wrongDots = isMobile
      ? wrongBits === 0
        ? 0
        : Math.max(1, Math.min(dotsPerWell, Math.round((wrongBits / Math.max(1, totalShots)) * dotsPerWell)))
      : Math.min(dotsPerWell, wrongBits)

    const rng = mulberry32(2026091 + well.wellIndex * 7919)
    const flags = new Uint8Array(dotsPerWell)
    for (let i = 0; i < wrongDots; i++) flags[i] = 1
    for (let i = dotsPerWell - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const tmp = flags[i]
      flags[i] = flags[j]
      flags[j] = tmp
    }

    const { pour, sort, compare } = layout

    for (let d = 0; d < dotsPerWell; d++) {
      const mx = d % microDim
      const my = Math.floor(d / microDim)
      const u = mx / (microDim - 1) - 0.5
      const v = 0.5 - my / (microDim - 1)

      gridPos[cursor * 3] = pour.x + u * pour.width
      gridPos[cursor * 3 + 1] = pour.y + v * pour.height
      gridPos[cursor * 3 + 2] = pour.z

      pourStart[cursor * 3] = pour.x + u * pour.width * 0.25
      pourStart[cursor * 3 + 1] = (isMobile ? 4.2 : 3.6) + (my / microDim) * 1.6 + (w % 4) * 0.2
      pourStart[cursor * 3 + 2] = pour.z

      sortedPos[cursor * 3] = sort.x + u * sort.width
      sortedPos[cursor * 3 + 1] = sort.y + v * sort.height
      sortedPos[cursor * 3 + 2] = sort.z

      comparePos[cursor * 3] = compare.x + u * compare.width
      comparePos[cursor * 3 + 1] = compare.y + v * compare.height
      comparePos[cursor * 3 + 2] = compare.z

      const isWrong = flags[d] === 1
      const color = !matched ? colStone : isWrong ? colVermilion : colQuantum
      colors[cursor * 3] = color.r
      colors[cursor * 3 + 1] = color.g
      colors[cursor * 3 + 2] = color.b

      wellIndices[cursor] = w
      isMatchedArr[cursor] = matched ? 1.0 : 0.0
      dropDelays[cursor] = (w / wells.length) * 0.45 + (d / dotsPerWell) * 0.55
      cursor++
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(gridPos, 3))
  geo.setAttribute('aPourStart', new THREE.BufferAttribute(pourStart, 3))
  geo.setAttribute('aSortedPos', new THREE.BufferAttribute(sortedPos, 3))
  geo.setAttribute('aComparePos', new THREE.BufferAttribute(comparePos, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aWellIndex', new THREE.BufferAttribute(wellIndices, 1))
  geo.setAttribute('aIsMatched', new THREE.BufferAttribute(isMatchedArr, 1))
  geo.setAttribute('aDropDelay', new THREE.BufferAttribute(dropDelays, 1))
  return geo
}

function buildBasisRingGeometry(radius: number, diagonal: boolean): THREE.BufferGeometry {
  const pts: number[] = []
  const segs = 64
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2
    const a1 = ((i + 1) / segs) * Math.PI * 2
    pts.push(Math.cos(a0) * radius, Math.sin(a0) * radius, 0, Math.cos(a1) * radius, Math.sin(a1) * radius, 0)
  }
  const offset = diagonal ? Math.PI / 4 : 0
  const tickIn = radius * 0.86
  const tickOut = radius * 1.12
  for (let k = 0; k < 4; k++) {
    const a = offset + (k * Math.PI) / 2
    pts.push(Math.cos(a) * tickIn, Math.sin(a) * tickIn, 0, Math.cos(a) * tickOut, Math.sin(a) * tickOut, 0)
  }
  // Faint inner crosshair
  const crossR = radius * 0.96
  pts.push(
    Math.cos(offset) * -crossR,
    Math.sin(offset) * -crossR,
    0,
    Math.cos(offset) * crossR,
    Math.sin(offset) * crossR,
    0,
    Math.cos(offset + Math.PI / 2) * -crossR,
    Math.sin(offset + Math.PI / 2) * -crossR,
    0,
    Math.cos(offset + Math.PI / 2) * crossR,
    Math.sin(offset + Math.PI / 2) * crossR,
    0
  )
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return geo
}

function buildGateBracketGeometry(w: number, h: number): THREE.BufferGeometry {
  const hw = w * 0.5
  const hh = h * 0.5
  const brk = Math.min(w, h) * 0.28
  const pts: number[] = [
    // Top-left corner bracket
    -hw, hh, 0, -hw + brk, hh, 0,
    -hw, hh, 0, -hw, hh - brk, 0,
    // Top-right
    hw, hh, 0, hw - brk, hh, 0,
    hw, hh, 0, hw, hh - brk, 0,
    // Bottom-left
    -hw, -hh, 0, -hw + brk, -hh, 0,
    -hw, -hh, 0, -hw, -hh + brk, 0,
    // Bottom-right
    hw, -hh, 0, hw - brk, -hh, 0,
    hw, -hh, 0, hw, -hh + brk, 0,
    // Full wireframe border
    -hw, hh, 0, hw, hh, 0,
    hw, hh, 0, hw, -hh, 0,
    hw, -hh, 0, -hw, -hh, 0,
    -hw, -hh, 0, -hw, hh, 0
  ]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return geo
}

function buildClampGeometry(): THREE.BufferGeometry {
  // Crisp viewfinder clamp jaws dropping into cut gap at x = 0
  const pts: number[] = [
    // Upper jaw
    -0.28, 0.72, 0.08, 0.28, 0.72, 0.08,
    -0.28, 0.72, 0.08, -0.28, 0.26, 0.08,
    0.28, 0.72, 0.08, 0.28, 0.26, 0.08,
    -0.28, 0.26, 0.08, -0.10, 0.14, 0.08,
    0.28, 0.26, 0.08, 0.10, 0.14, 0.08,
    0, 0.72, 0.08, 0, 1.35, 0.08,
    // Lower jaw
    -0.28, -0.72, 0.08, 0.28, -0.72, 0.08,
    -0.28, -0.72, 0.08, -0.28, -0.26, 0.08,
    0.28, -0.72, 0.08, 0.28, -0.26, 0.08,
    -0.28, -0.26, 0.08, -0.10, -0.14, 0.08,
    0.28, -0.26, 0.08, 0.10, -0.14, 0.08,
    0, -0.72, 0.08, 0, -1.35, 0.08,
    // Center reticle cross in the cut gap
    -0.14, 0, 0.08, 0.14, 0, 0.08,
    0, -0.14, 0.08, 0, 0.14, 0.08
  ]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return geo
}

const DETECTOR_MAX_TILES = 120

function BaselineSceneContent({
  scrollRef,
  specimenRotationRef,
  pointerRef,
  interactive,
  reducedMotion,
  isMobile,
  hoveredWellIndex,
  selectedWellIndex
}: Omit<BaselineStage3DProps, 'paused'>) {
  const eyeMatRef = useRef<THREE.ShaderMaterial | null>(null)
  const evidenceMatRef = useRef<THREE.ShaderMaterial | null>(null)
  const reticleGroupRef = useRef<THREE.Group | null>(null)

  // Smoothly damped scroll, camera & transition refs (zero stepped clocks)
  const smoothScrollRef = useRef<{ value: number }>({ value: -1 })
  const cameraLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })

  // Scene 02 Prepare refs
  const prepGuidesGroupRef = useRef<THREE.Group | null>(null)
  const prepZMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const prepXMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const prepNeedleRef = useRef<THREE.LineSegments | null>(null)
  const prepAngleRef = useRef<{ cur: number }>({ cur: 0 })

  // Scene 03 Process refs
  const processGroupRef = useRef<THREE.Group | null>(null)
  const processXGateMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const processHGateMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const processPulseGroupRef = useRef<THREE.Group | null>(null)
  const smoothProcessRef = useRef<{ value: number }>({ value: 0 })

  // Scene 04 Measure refs
  const measureGroupRef = useRef<THREE.Group | null>(null)
  const measureOuterMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const measureInnerMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const collapseAnimRef = useRef<{ value: number }>({ value: 0 })

  // Scene 05 Intruder refs
  const intruderGroupRef = useRef<THREE.Group | null>(null)
  const intruderClampRef = useRef<THREE.LineSegments | null>(null)
  const intruderRightWireMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const smoothEveRef = useRef<{ wrong: number; errFrac: number }>({ wrong: 1, errFrac: 0.5 })

  // Scene 07 Detector 3D punch-tape refs
  const detectorGroupRef = useRef<THREE.Group | null>(null)
  const detectorMeshRef = useRef<THREE.InstancedMesh | null>(null)
  const dummyObjRef = useRef<THREE.Object3D | null>(null)
  const tmpColorRef = useRef<THREE.Color | null>(null)
  const detectorSyncedRef = useRef<{
    round: number
    len: number
    mesh: THREE.InstancedMesh | null
  }>({ round: -1, len: -1, mesh: null })

  const getThree = useThree(s => s.get)
  useEffect(() => {
    const { camera, invalidate } = getThree()
    if (camera instanceof THREE.PerspectiveCamera) {
      const nextFov = isMobile ? 48 : 40
      if (camera.fov !== nextFov) {
        camera.fov = nextFov
        camera.updateProjectionMatrix()
        invalidate()
      }
    }
  }, [getThree, isMobile])

  // Latest interactive state mirrored in ref for zero-recreation useFrame access
  const interactiveRef = useRef<BaselineInteractiveState>(interactive)
  useEffect(() => {
    interactiveRef.current = interactive
  }, [interactive])

  const eyeGeometry = useMemo(() => buildEyeSpecimenGeometry(isMobile), [isMobile])
  const evidenceGeometry = useMemo(() => buildEvidenceGeometry(isMobile), [isMobile])
  const eveDiag = useMemo(
    () => computeEveDiagnosticFromRawCounts(IBM_HARDWARE_RESULTS.raw_counts),
    []
  )

  const eyeMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EYE_SPECIMEN_VERTEX,
        fragmentShader: EYE_SPECIMEN_FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uMorph: { value: 0 },
          uCoreAlpha: { value: 1 },
          uEyeOpen: { value: 1 },
          uPointer: { value: new THREE.Vector2(0, 0) },
          uHoverStrength: { value: 0 },
          uYaw: { value: 0.45 },
          uPitch: { value: 0.22 },
          uStageShift: { value: new THREE.Vector2(isMobile ? 0 : 1.15, isMobile ? 0.55 : 0.0) },
          uPixelRatio: { value: 1 },
          uPointScale: { value: isMobile ? 0.92 : 1.0 },
          uTime: { value: 0 },
          uPrepMix: { value: 0 },
          uPrepAngle: { value: 0 },
          uShellOpen: { value: 0 },
          uProcessFlip: { value: 0 },
          uProcessTurn: { value: 0 },
          uCollapseT: { value: 0 },
          uCollapseError: { value: 0 },
          uFractureT: { value: 0 },
          uEveWrongBasis: { value: 1 },
          uEveErrorFrac: { value: eveDiag.wrongBasis.errorRate },
          uCalmVerdict: { value: 0 }
        }
      }),
    [eveDiag.wrongBasis.errorRate, isMobile]
  )

  const evidenceMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EVIDENCE_VERTEX,
        fragmentShader: EVIDENCE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uEvidenceAlpha: { value: 0 },
          uPourT: { value: 0 },
          uSortT: { value: 0 },
          uCompareT: { value: 0 },
          uHoveredWell: { value: -1 },
          uSelectedWell: { value: -1 },
          uPixelRatio: { value: 1 },
          uPointScale: { value: isMobile ? 2.5 : 3.35 }
        }
      }),
    [isMobile]
  )

  const reticleGeometry = useMemo(() => {
    const pts: number[] = []
    const r = isMobile ? 1.4 : 1.76
    const segs = 64
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2
      const a1 = ((i + 1) / segs) * Math.PI * 2
      pts.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r)
    }
    pts.push(0, -r * 1.08, 0, 0, r * 1.08, 0)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [isMobile])

  // Scene 02 Prepare geometries
  const prepZRingGeo = useMemo(() => buildBasisRingGeometry(isMobile ? 1.38 : 1.78, false), [isMobile])
  const prepXRingGeo = useMemo(() => buildBasisRingGeometry(isMobile ? 1.54 : 1.98, true), [isMobile])
  const prepNeedleGeo = useMemo(() => {
    const r = isMobile ? 1.46 : 1.88
    const pts = [-r, 0, 0.05, r, 0, 0.05, r - 0.14, 0.1, 0.05, r, 0, 0.05, r - 0.14, -0.1, 0.05, r, 0, 0.05]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [isMobile])

  // Scene 03 Process geometries
  const processWireGeo = useMemo(() => {
    const span = isMobile ? 1.85 : 2.35
    const pts = [
      -span, 0, 0.12, span, 0, 0.12,
      -span, -0.14, 0.12, -span, 0.14, 0.12,
      span, -0.14, 0.12, span, 0.14, 0.12
    ]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [isMobile])
  const processGateBracketGeo = useMemo(() => buildGateBracketGeometry(0.62, 0.62), [])
  const processPulseBoxGeo = useMemo(() => new THREE.BoxGeometry(0.16, 0.16, 0.16), [])

  // Scene 04 Measure reticle geometries
  const measureOuterGeo = useMemo(() => buildGateBracketGeometry(1.15, 1.15), [])
  const measureInnerGeo = useMemo(() => buildGateBracketGeometry(0.46, 0.46), [])

  // Scene 05 Intruder geometries
  const intruderLeftWireGeo = useMemo(() => {
    const span = isMobile ? 1.85 : 2.35
    const pts = [-span, 0, 0.08, -0.34, 0, 0.08, -0.34, -0.12, 0.08, -0.34, 0.12, 0.08]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [isMobile])
  const intruderRightWireGeo = useMemo(() => {
    const span = isMobile ? 1.85 : 2.35
    const pts = [0.34, 0, 0.08, span, 0, 0.08, 0.34, -0.12, 0.08, 0.34, 0.12, 0.08]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [isMobile])
  const intruderClampGeo = useMemo(() => buildClampGeometry(), [])

  // Scene 07 Detector 3D punch-tape geometries (borderless instanced voxel matrix)
  const detectorTileGeo = useMemo(() => new THREE.BoxGeometry(0.24, 0.16, 0.06), [])
  const detectorTileMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff' }), [])

  // Separate lifecycle disposal: [isMobile]-dependent resources vs. static mount-lifetime resources
  useEffect(() => {
    return () => {
      eyeGeometry.dispose()
      evidenceGeometry.dispose()
      eyeMaterial.dispose()
      evidenceMaterial.dispose()
      reticleGeometry.dispose()
      prepZRingGeo.dispose()
      prepXRingGeo.dispose()
      prepNeedleGeo.dispose()
      processWireGeo.dispose()
      intruderLeftWireGeo.dispose()
      intruderRightWireGeo.dispose()
    }
  }, [
    eyeGeometry,
    evidenceGeometry,
    eyeMaterial,
    evidenceMaterial,
    reticleGeometry,
    prepZRingGeo,
    prepXRingGeo,
    prepNeedleGeo,
    processWireGeo,
    intruderLeftWireGeo,
    intruderRightWireGeo
  ])

  useEffect(() => {
    return () => {
      processGateBracketGeo.dispose()
      processPulseBoxGeo.dispose()
      measureOuterGeo.dispose()
      measureInnerGeo.dispose()
      intruderClampGeo.dispose()
      detectorTileGeo.dispose()
      detectorTileMat.dispose()
    }
  }, [
    processGateBracketGeo,
    processPulseBoxGeo,
    measureOuterGeo,
    measureInnerGeo,
    intruderClampGeo,
    detectorTileGeo,
    detectorTileMat
  ])

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta)
    const targetP = clamp01(scrollRef.current.progress)
    const scRef = smoothScrollRef.current
    if (scRef.value < 0 || reducedMotion) {
      scRef.value = targetP
    } else {
      scRef.value += (targetP - scRef.value) * (1 - Math.exp(-6.5 * dt))
    }
    const progress = scRef.value

    const dpr = state.gl.getPixelRatio()
    const elapsed = state.clock.getElapsedTime()
    const inter = interactiveRef.current

    // ---- OVERLAPPING SMOOTHSTEP SCENE WEIGHTS ----
    const morphT = smoothstep(0.05, 0.15, progress)
    const prepWeight = smoothstep(0.21, 0.26, progress) * (1.0 - smoothstep(0.32, 0.37, progress))
    const processWeight = smoothstep(0.31, 0.36, progress) * (1.0 - smoothstep(0.42, 0.47, progress))
    const measureWeight = smoothstep(0.41, 0.46, progress) * (1.0 - smoothstep(0.52, 0.57, progress))
    const intruderWeight = smoothstep(0.51, 0.56, progress) * (1.0 - smoothstep(0.61, 0.66, progress))
    const detectorWeight = smoothstep(0.79, 0.84, progress) * (1.0 - smoothstep(0.89, 0.94, progress))
    const verdictWeight = smoothstep(0.89, 0.94, progress)

    // Scene 06 Evidence alpha (overlaps smoothly with Scene 05 and Scene 07)
    const evFadeIn = smoothstep(0.60, 0.66, progress)
    const evFadeOut = 1.0 - smoothstep(0.80, 0.85, progress)
    const evidenceAlpha = evFadeIn * evFadeOut

    // Core alpha: active Scenes 00–05 and reassembles cleanly in Scene 08; hidden during Scene 06 & Scene 07
    const fadeOutAtEvidence = 1.0 - smoothstep(0.60, 0.66, progress)
    const coreAlpha = Math.max(fadeOutAtEvidence, verdictWeight)

    const ptr = pointerRef.current

    // ---- SMOOTHLY DAMPED CAMERA CHOREOGRAPHY (dives inside parted Specimen in Scene 03) ----
    const baseCamZ = isMobile ? 8.6 : 7.4
    const diveCamZ = isMobile ? 6.5 : 5.25
    const evCamZ = isMobile ? 8.6 : 7.55
    const targetCamZ =
      baseCamZ + (diveCamZ - baseCamZ) * processWeight + (evCamZ - baseCamZ) * evidenceAlpha
    const camDamp = reducedMotion ? 1.0 : 1 - Math.exp(-6.0 * dt)
    const parallaxScale = reducedMotion ? 0 : 1 - evidenceAlpha
    const targetCamX = ptr.nx * 0.16 * parallaxScale
    const targetCamY = ptr.ny * 0.10 * parallaxScale
    state.camera.position.x += (targetCamX - state.camera.position.x) * camDamp
    state.camera.position.y += (targetCamY - state.camera.position.y) * camDamp
    state.camera.position.z += (targetCamZ - state.camera.position.z) * camDamp

    const look = cameraLookRef.current
    const targetLookX = ptr.nx * 0.05 * parallaxScale
    const targetLookY = ptr.ny * 0.04 * parallaxScale
    look.x += (targetLookX - look.x) * camDamp
    look.y += (targetLookY - look.y) * camDamp
    state.camera.lookAt(look.x, look.y, 0)

    // ---- STAGE SHIFT (keeps 3D hero clear of HUD panels on desktop & 375px mobile) ----
    const shiftX = isMobile ? 0 : 1.18 * morphT + 0.12 * verdictWeight
    const shiftY = isMobile ? 0.66 * morphT : 0.0

    // ---- SCENE 00 CALM ORGANIC BREATHING & BLINK (ZERO STEPPING OR FLICKER) ----
    let eyeOpen = 1.0
    if (!reducedMotion) {
      const bootOpen = smoothstep(0.0, 1.0, elapsed)
      const cycle = elapsed % 6.2
      let blink = 1.0
      if (cycle > 5.55 && cycle < 6.05) {
        const u = (cycle - 5.55) / 0.5
        const s = Math.sin(u * Math.PI)
        blink = 1.0 - 0.92 * s * s
      }
      const breathe = 0.985 + 0.015 * Math.sin(elapsed * 1.15)
      eyeOpen = bootOpen * blink * breathe
    }

    // ---- SCENE 01 & 08 SMOOTHLY DAMPED SPECIMEN ROTATION ----
    const rot = specimenRotationRef.current
    const rotDamp = reducedMotion ? 1.0 : 1 - Math.exp(-7.5 * dt)
    if (!reducedMotion && ((progress >= 0.09 && progress < 0.25) || progress >= 0.89)) {
      rot.targetYaw += dt * (progress >= 0.89 ? 0.14 : 0.12)
    }
    rot.yaw += (rot.targetYaw - rot.yaw) * rotDamp
    rot.pitch += (rot.targetPitch - rot.pitch) * rotDamp

    // ---- SCENE 02 SMOOTH EXPONENTIAL AXIS ORIENTATION ----
    const prepDesc = getPrepareStateDescriptor(inter.aliceBit, inter.aliceBasis)
    const pAngle = prepAngleRef.current
    const angleDamp = reducedMotion ? 1.0 : 1 - Math.exp(-8.5 * dt)
    let angleDiff = prepDesc.angleRad - pAngle.cur
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2
    pAngle.cur += angleDiff * angleDamp

    // ---- SCENE 03 SMOOTH PROCESS PULSE GLIDE & GATE ROTATION ----
    const localProcess = clamp01((progress - 0.34) / (0.44 - 0.34))
    const rawProcessProgress =
      inter.processManualProgress !== null ? inter.processManualProgress : localProcess
    const procRef = smoothProcessRef.current
    if (reducedMotion) {
      procRef.value = rawProcessProgress
    } else {
      procRef.value += (rawProcessProgress - procRef.value) * (1 - Math.exp(-8.5 * dt))
    }
    const procState = computeProcessStepState(procRef.value, inter.aliceBit, inter.aliceBasis)

    // ---- SCENE 04 SMOOTH CONTINUOUS COLLAPSE ----
    const collapseTarget = measureWeight > 0.2 && inter.measureCollapsed ? 1 : 0
    const colAnim = collapseAnimRef.current
    if (reducedMotion) {
      colAnim.value = collapseTarget
    } else {
      colAnim.value += (collapseTarget - colAnim.value) * (1 - Math.exp(-7.5 * dt))
    }
    const smoothCollapseT = colAnim.value

    // ---- SCENE 05 SMOOTH INTRUDER REAL-RATE FRACTURE & DISPERSION ----
    const targetEveWrong = inter.eveBasisMode === 'wrong' ? 1.0 : 0.0
    const targetEveErrFrac =
      inter.eveBasisMode === 'wrong'
        ? eveDiag.wrongBasis.errorRate
        : eveDiag.sameBasis.errorRate
    const eveRef = smoothEveRef.current
    const eveDamp = reducedMotion ? 1.0 : 1 - Math.exp(-7.0 * dt)
    eveRef.wrong += (targetEveWrong - eveRef.wrong) * eveDamp
    eveRef.errFrac += (targetEveErrFrac - eveRef.errFrac) * eveDamp

    // ---- UPDATE SPECIMEN SHADER UNIFORMS ----
    const hoverTarget = ptr.inside && progress >= 0.09 && progress <= 0.25 ? 1.0 : 0.0

    const eyeMat = eyeMatRef.current
    if (eyeMat) {
      eyeMat.uniforms.uMorph.value = morphT
      eyeMat.uniforms.uCoreAlpha.value = coreAlpha
      eyeMat.uniforms.uEyeOpen.value = eyeOpen
      const prevPtr = eyeMat.uniforms.uPointer.value as THREE.Vector2
      const ptrDamp = reducedMotion ? 1.0 : 1 - Math.exp(-7.5 * dt)
      prevPtr.x += (ptr.nx - prevPtr.x) * ptrDamp
      prevPtr.y += (ptr.ny - prevPtr.y) * ptrDamp
      const curHover = eyeMat.uniforms.uHoverStrength.value as number
      eyeMat.uniforms.uHoverStrength.value =
        curHover + (hoverTarget - curHover) * (reducedMotion ? 1.0 : 1 - Math.exp(-6.5 * dt))
      eyeMat.uniforms.uYaw.value = rot.yaw
      eyeMat.uniforms.uPitch.value = rot.pitch
      const stageShiftVec = eyeMat.uniforms.uStageShift.value as THREE.Vector2
      stageShiftVec.set(shiftX, shiftY)
      eyeMat.uniforms.uPixelRatio.value = dpr
      eyeMat.uniforms.uTime.value = reducedMotion ? 0 : elapsed

      // G3 choreography uniforms
      eyeMat.uniforms.uPrepMix.value = Math.max(prepWeight, measureWeight * (1 - smoothCollapseT * 0.5))
      eyeMat.uniforms.uPrepAngle.value = pAngle.cur
      eyeMat.uniforms.uShellOpen.value = processWeight * 1.15
      eyeMat.uniforms.uProcessFlip.value = processWeight * procState.xGatePassed * Math.PI
      eyeMat.uniforms.uProcessTurn.value = processWeight * procState.hGatePassed * (Math.PI / 2)
      eyeMat.uniforms.uCollapseT.value = smoothCollapseT * measureWeight
      eyeMat.uniforms.uCollapseError.value =
        inter.measureReplay?.isHardwareError ? 1.0 : 0.0
      eyeMat.uniforms.uFractureT.value = intruderWeight
      eyeMat.uniforms.uEveWrongBasis.value = eveRef.wrong
      eyeMat.uniforms.uEveErrorFrac.value = eveRef.errFrac
      eyeMat.uniforms.uCalmVerdict.value = verdictWeight
    }

    // ---- SCENE 01 & 08 EQUATORIAL RETICLE ----
    const reticle = reticleGroupRef.current
    if (reticle) {
      const reticleVisible =
        ((morphT > 0.35 && progress < 0.26) || verdictWeight > 0.25) && coreAlpha > 0.05
      reticle.visible = reticleVisible
      reticle.position.set(shiftX, shiftY, 0)
      reticle.rotation.set(rot.pitch, rot.yaw, 0)
    }

    // ---- SCENE 02 PREPARE COORDINATE RINGS & NEEDLE ----
    const prepGuides = prepGuidesGroupRef.current
    if (prepGuides) {
      prepGuides.visible = prepWeight > 0.02
      prepGuides.position.set(shiftX, shiftY, 0)
      if (prepZMatRef.current) {
        const isZ = inter.aliceBasis === 'Z'
        prepZMatRef.current.color.set(
          isZ ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline
        )
        prepZMatRef.current.opacity = (isZ ? 0.95 : 0.38) * prepWeight
      }
      if (prepXMatRef.current) {
        const isX = inter.aliceBasis === 'X'
        prepXMatRef.current.color.set(
          isX ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline
        )
        prepXMatRef.current.opacity = (isX ? 0.95 : 0.38) * prepWeight
      }
      if (prepNeedleRef.current) {
        prepNeedleRef.current.rotation.z = pAngle.cur
      }
    }

    // ---- SCENE 03 PROCESS CIRCUIT WIRE, GATE BRACKETS & SMOOTH PULSE ----
    const procGroup = processGroupRef.current
    if (procGroup) {
      procGroup.visible = processWeight > 0.02
      procGroup.position.set(shiftX, shiftY, 0.2)
      const wireSpan = isMobile ? 1.72 : 2.18
      if (processPulseGroupRef.current) {
        processPulseGroupRef.current.position.x = procState.pulseX * wireSpan
      }
      if (processXGateMatRef.current) {
        const activeX = inter.aliceBit === 1
        processXGateMatRef.current.color.set(
          activeX ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline
        )
        processXGateMatRef.current.opacity = (activeX ? 0.95 : 0.42) * processWeight
      }
      if (processHGateMatRef.current) {
        const activeH = inter.aliceBasis === 'X'
        processHGateMatRef.current.color.set(
          activeH ? BASELINE_PALETTE.accentQuantum : BASELINE_PALETTE.borderHairline
        )
        processHGateMatRef.current.opacity = (activeH ? 0.95 : 0.42) * processWeight
      }
    }

    // ---- SCENE 04 MEASURE SMOOTH COLLAPSE RETICLE ----
    const measGroup = measureGroupRef.current
    if (measGroup) {
      measGroup.visible = measureWeight > 0.02
      measGroup.position.set(shiftX, shiftY, 0.12)
      const shrinkScale = 1.65 - 0.92 * smoothCollapseT
      measGroup.scale.setScalar(shrinkScale)
      const isErr = Boolean(inter.measureCollapsed && inter.measureReplay?.isHardwareError)
      if (measureOuterMatRef.current) {
        measureOuterMatRef.current.color.set(
          isErr
            ? BASELINE_PALETTE.accentVermilion
            : inter.measureCollapsed
              ? BASELINE_PALETTE.accentQuantum
              : BASELINE_PALETTE.borderControl
        )
        measureOuterMatRef.current.opacity = 0.92 * measureWeight
      }
      if (measureInnerMatRef.current) {
        measureInnerMatRef.current.color.set(
          isErr ? BASELINE_PALETTE.accentVermilion : BASELINE_PALETTE.inkPrimary
        )
        measureInnerMatRef.current.opacity = (0.35 + 0.65 * smoothCollapseT) * measureWeight
      }
    }

    // ---- SCENE 05 INTRUDER SNAPPED WIRE & VERMILION CLAMP ----
    const intGroup = intruderGroupRef.current
    if (intGroup) {
      intGroup.visible = intruderWeight > 0.02
      intGroup.position.set(shiftX, shiftY, 0.14)
      if (intruderClampRef.current) {
        // Clamp glides smoothly into the cut gap at x = 0
        const dropY = (1 - intruderWeight) * 1.15
        intruderClampRef.current.position.y = dropY
      }
      if (intruderRightWireMatRef.current) {
        intruderRightWireMatRef.current.color.set(
          inter.eveBasisMode === 'wrong'
            ? BASELINE_PALETTE.accentVermilion
            : BASELINE_PALETTE.accentQuantum
        )
        intruderRightWireMatRef.current.opacity = 0.95 * intruderWeight
      }
    }

    // ---- SCENE 06 EVIDENCE (24,576 SHOTS) ----
    const localEv = clamp01((progress - 0.64) / (0.82 - 0.64))
    const evStage = computeEvidenceStage(reducedMotion ? 1.0 : localEv)

    const evMat = evidenceMatRef.current
    if (evMat) {
      evMat.uniforms.uEvidenceAlpha.value = evidenceAlpha
      evMat.uniforms.uPourT.value = evStage.pourT
      evMat.uniforms.uSortT.value = evStage.sortT
      evMat.uniforms.uCompareT.value = evStage.compareT
      evMat.uniforms.uHoveredWell.value = hoveredWellIndex ?? -1
      evMat.uniforms.uSelectedWell.value = selectedWellIndex ?? -1
      evMat.uniforms.uPixelRatio.value = dpr
    }

    // ---- SCENE 07 DETECTOR 3D PUNCH-TAPE MATRIX ----
    const detGroup = detectorGroupRef.current
    const detMesh = detectorMeshRef.current
    if (detGroup && detMesh) {
      const detVisible = detectorWeight > 0.02
      detGroup.visible = detVisible
      if (detVisible) {
        detGroup.position.set(isMobile ? 0 : 1.42, isMobile ? 0.92 : 0.06, 0)
        detGroup.rotation.y = reducedMotion ? -0.08 : -0.09 + Math.sin(elapsed * 0.45) * 0.025
        detGroup.scale.setScalar((isMobile ? 0.72 : 0.94) * (0.94 + 0.06 * detectorWeight))

        const shots = inter.detectorDrawnShots
        const drawnLen = Math.min(DETECTOR_MAX_TILES, shots.length)
        const synced = detectorSyncedRef.current

        if (
          synced.round !== inter.detectorRound ||
          synced.len !== drawnLen ||
          synced.mesh !== detMesh
        ) {
          if (!dummyObjRef.current) dummyObjRef.current = new THREE.Object3D()
          if (!tmpColorRef.current) tmpColorRef.current = new THREE.Color()
          const dummy = dummyObjRef.current
          const tmpCol = tmpColorRef.current

          for (let i = 0; i < DETECTOR_MAX_TILES; i++) {
            const col = i % 10
            const row = Math.floor(i / 10)
            const x = (col - 4.5) * 0.31
            const y = (5.5 - row) * 0.24
            const isDrawn = i < drawnLen
            const isErr = isDrawn && shots[i] === 1

            dummy.position.set(x, y, isDrawn ? 0.04 : 0)
            dummy.scale.set(isDrawn ? 1 : 0.42, isDrawn ? 1 : 0.32, isDrawn ? 1 : 0.4)
            dummy.updateMatrix()
            detMesh.setMatrixAt(i, dummy.matrix)

            if (!isDrawn) {
              tmpCol.set(BASELINE_PALETTE.bgTaupeGrid)
            } else if (isErr) {
              tmpCol.set(BASELINE_PALETTE.accentVermilion)
            } else {
              tmpCol.set(BASELINE_PALETTE.accentQuantum)
            }
            detMesh.setColorAt(i, tmpCol)
          }
          detMesh.instanceMatrix.needsUpdate = true
          if (detMesh.instanceColor) {
            detMesh.instanceColor.needsUpdate = true
          }
          synced.round = inter.detectorRound
          synced.len = drawnLen
          synced.mesh = detMesh
        }
      }
    }
  })

  return (
    <>
      <color attach="background" args={[BASELINE_PALETTE.bgEspresso]} />

      {/* Unified Persistent Specimen (Scenes 00, 01, 02, 03, 04, 05 & 08) */}
      <points geometry={eyeGeometry} frustumCulled={false}>
        <primitive object={eyeMaterial} ref={eyeMatRef} attach="material" />
      </points>

      {/* Scene 01 & 08 Bloch Equatorial & Spine Guide */}
      <group ref={reticleGroupRef} visible={false}>
        <lineSegments geometry={reticleGeometry}>
          <lineBasicMaterial color={BASELINE_PALETTE.borderHairline} transparent opacity={0.75} />
        </lineSegments>
      </group>

      {/* Scene 02 Prepare: Z (+) & X (×) Coordinate Guide Rings + Target Axis Needle */}
      <group ref={prepGuidesGroupRef} visible={false}>
        <lineSegments geometry={prepZRingGeo}>
          <lineBasicMaterial
            ref={prepZMatRef}
            color={BASELINE_PALETTE.accentQuantum}
            transparent
            opacity={0.95}
          />
        </lineSegments>
        <lineSegments geometry={prepXRingGeo}>
          <lineBasicMaterial
            ref={prepXMatRef}
            color={BASELINE_PALETTE.borderHairline}
            transparent
            opacity={0.38}
          />
        </lineSegments>
        <lineSegments ref={prepNeedleRef} geometry={prepNeedleGeo}>
          <lineBasicMaterial color={BASELINE_PALETTE.inkPrimary} transparent opacity={0.95} />
        </lineSegments>
      </group>

      {/* Scene 03 Process: Interior Quantum Circuit Wire + X/H Gate Brackets + Smooth Pulse */}
      <group ref={processGroupRef} visible={false}>
        <lineSegments geometry={processWireGeo}>
          <lineBasicMaterial color={BASELINE_PALETTE.accentQuantum} transparent opacity={0.95} />
        </lineSegments>
        <lineSegments geometry={processGateBracketGeo} position={[-0.65, 0, 0.12]}>
          <lineBasicMaterial
            ref={processXGateMatRef}
            color={BASELINE_PALETTE.accentQuantum}
            transparent
            opacity={0.92}
          />
        </lineSegments>
        <lineSegments geometry={processGateBracketGeo} position={[0.65, 0, 0.12]}>
          <lineBasicMaterial
            ref={processHGateMatRef}
            color={BASELINE_PALETTE.borderHairline}
            transparent
            opacity={0.42}
          />
        </lineSegments>
        <group ref={processPulseGroupRef} position={[-2.1, 0, 0.16]}>
          <mesh geometry={processPulseBoxGeo}>
            <meshBasicMaterial color={BASELINE_PALETTE.inkPrimary} />
          </mesh>
          <mesh geometry={processPulseBoxGeo} position={[-0.22, 0, 0]} scale={[0.65, 0.65, 0.65]}>
            <meshBasicMaterial color={BASELINE_PALETTE.accentQuantum} />
          </mesh>
          <mesh geometry={processPulseBoxGeo} position={[-0.4, 0, 0]} scale={[0.38, 0.38, 0.38]}>
            <meshBasicMaterial color={BASELINE_PALETTE.accentQuantum} />
          </mesh>
        </group>
      </group>

      {/* Scene 04 Measure: Smooth Collapse Reticle */}
      <group ref={measureGroupRef} visible={false}>
        <lineSegments geometry={measureOuterGeo}>
          <lineBasicMaterial
            ref={measureOuterMatRef}
            color={BASELINE_PALETTE.accentQuantum}
            transparent
            opacity={0.9}
          />
        </lineSegments>
        <lineSegments geometry={measureInnerGeo}>
          <lineBasicMaterial
            ref={measureInnerMatRef}
            color={BASELINE_PALETTE.inkPrimary}
            transparent
            opacity={0.9}
          />
        </lineSegments>
      </group>

      {/* Scene 05 Intruder: Snapped Wire & #EF6540 Vermilion Viewfinder Clamp */}
      <group ref={intruderGroupRef} visible={false}>
        <lineSegments geometry={intruderLeftWireGeo}>
          <lineBasicMaterial color={BASELINE_PALETTE.accentQuantum} transparent opacity={0.95} />
        </lineSegments>
        <lineSegments geometry={intruderRightWireGeo}>
          <lineBasicMaterial
            ref={intruderRightWireMatRef}
            color={BASELINE_PALETTE.accentVermilion}
            transparent
            opacity={0.95}
          />
        </lineSegments>
        <lineSegments ref={intruderClampRef} geometry={intruderClampGeo}>
          <lineBasicMaterial color={BASELINE_PALETTE.accentVermilion} transparent opacity={0.98} />
        </lineSegments>
      </group>

      {/* Scene 06: 24,576 Real IBM Hardware Shots (1 GPU Draw Call) */}
      <points geometry={evidenceGeometry} frustumCulled={false}>
        <primitive object={evidenceMaterial} ref={evidenceMatRef} attach="material" />
      </points>

      {/* Scene 07: Borderless 3D Voxel Punch-Tape Matrix */}
      <group ref={detectorGroupRef} visible={false}>
        <instancedMesh
          ref={detectorMeshRef}
          args={[detectorTileGeo, detectorTileMat, DETECTOR_MAX_TILES]}
          frustumCulled={false}
        />
      </group>
    </>
  )
}

export default function BaselineStage3D({
  scrollRef,
  specimenRotationRef,
  pointerRef,
  interactive,
  reducedMotion,
  isMobile,
  paused,
  hoveredWellIndex,
  selectedWellIndex
}: BaselineStage3DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [inViewport, setInViewport] = useState(true)

  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (entry) setInViewport(entry.isIntersecting)
      },
      { threshold: 0.02 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const effectivePaused = paused || !inViewport

  return (
    <div ref={wrapRef} className="bl-stage-wrap" aria-hidden="true">
      <Canvas
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: false,
          toneMapping: THREE.NoToneMapping
        }}
        dpr={isMobile ? [1, 1.5] : [1, 2]}
        frameloop={effectivePaused ? 'demand' : 'always'}
        camera={{
          position: [0, 0, isMobile ? 8.6 : 7.4],
          fov: isMobile ? 48 : 40
        }}
      >
        <BaselineSceneContent
          scrollRef={scrollRef}
          specimenRotationRef={specimenRotationRef}
          pointerRef={pointerRef}
          interactive={interactive}
          reducedMotion={reducedMotion}
          isMobile={isMobile}
          hoveredWellIndex={hoveredWellIndex}
          selectedWellIndex={selectedWellIndex}
        />
      </Canvas>
    </div>
  )
}
