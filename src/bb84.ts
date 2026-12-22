export type Basis = '+' | '×'

export type SecurityStatus =
  | 'EVE_DISABLED'
  | 'INSUFFICIENT_DATA'
  | 'DISTURBANCE_DETECTED'
  | 'NO_STRONG_EVIDENCE'

export type AttackMode =
  | 'none'
  | 'intercept-resend'
  | 'partial-intercept'
  | 'pns'
  | 'rng-bias'
  | 'detector-blinding'

export const DEMO_ALERT_QBER = 15
export const MIN_SIFTED_BITS = 8

export interface Photon {
  id: number
  aliceBit: number
  aliceBasis: Basis
  eveBasis: Basis | null
  eveBit: number | null
  bobBasis: Basis
  bobBit: number
  matched: boolean
  error: boolean
  eveDisturbed: boolean
  channelNoiseFlipped: boolean
  detected: boolean
}

export interface SimulateOptions {
  count?: number
  eveEnabled?: boolean
  channelNoiseRate?: number
  attackMode?: AttackMode
  eveInterceptionRate?: number
  useWebCrypto?: boolean
  seed?: number | null
}

export interface SimulationResult {
  runId: number
  seedUsed: number | null
  photons: Photon[]
  siftedKey: number[]
  bobKey: number[]
  sampleIndices: number[]
  remainingAliceKey: number[]
  remainingBobKey: number[]
  errors: number
  qber: number
  sampleErrors: number
  sampleQber: number
  eveEnabled: boolean
  attackMode: AttackMode
  channelNoiseRate: number
  eveInterceptionRate: number
  disturbedPhotons: number
  siftedPhotons: number
  detectedPhotons: number
  signalDetectionRate: number
  measurementEntropy: number
  expectedQber: number
  securityStatus: SecurityStatus
}

export interface CascadePassSummary {
  pass: number
  blockSize: number
  blocksChecked: number
  parityMismatches: number
  bitsCorrected: number
  leakedBits: number
}

export interface ErrorCorrectionOutcome {
  reconciledKey: number[]
  leakedParityBits: number
  remainingMismatches: number
  passes: CascadePassSummary[]
}

export interface PrivacyAmplificationOutcome {
  compressedBits: number[]
  seed: string
  inputLength: number
  outputLength: number
  leakedBits: number
}

export interface AesGcmDemoPayload {
  ivHex: string
  ciphertextHex: string
}

export interface MonteCarloSummary {
  trials: number
  photonCount: number
  eveEnabled: boolean
  channelNoiseRate: number
  meanQber: number
  minQber: number
  maxQber: number
  detectionRate: number
  meanSiftedBits: number
  histogram: { label: string; count: number }[]
}

let runCounter = 0

function createMulberry32(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeRng(useWebCrypto: boolean, seed: number | null): () => number {
  if (seed !== null && Number.isFinite(seed)) {
    return createMulberry32(Math.trunc(seed))
  }
  return () => secureRandomFloat(useWebCrypto)
}

function secureRandomFloat(useWebCrypto: boolean): number {
  if (useWebCrypto && typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint32Array(1)
    globalThis.crypto.getRandomValues(arr)
    return arr[0] / 4294967296
  }
  return Math.random()
}

const randomBitFrom = (rng: () => number, biasZero = 0.5): number =>
  rng() < biasZero ? 0 : 1

const randomBasisFrom = (rng: () => number, biasRectilinear = 0.5): Basis =>
  rng() < biasRectilinear ? '+' : '×'

export function measurePhoton(
  preparedBit: number,
  preparedBasis: Basis,
  measurementBasis: Basis,
  useWebCrypto = false,
  rng?: () => number
): number {
  if (preparedBasis === measurementBasis) {
    return preparedBit
  }
  const gen = rng ?? (() => secureRandomFloat(useWebCrypto))
  return randomBitFrom(gen)
}

export function assessSecurity(
  eveEnabled: boolean,
  siftedLength: number,
  qber: number
): SecurityStatus {
  if (!eveEnabled) {
    return 'EVE_DISABLED'
  }
  if (siftedLength < MIN_SIFTED_BITS) {
    return 'INSUFFICIENT_DATA'
  }
  if (qber >= DEMO_ALERT_QBER) {
    return 'DISTURBANCE_DETECTED'
  }
  return 'NO_STRONG_EVIDENCE'
}

export function securityHeadline(status: SecurityStatus): string {
  switch (status) {
    case 'EVE_DISABLED':
      return 'No active intercept-resend attack'
    case 'INSUFFICIENT_DATA':
      return 'Insufficient data'
    case 'DISTURBANCE_DETECTED':
      return 'Disturbance detected'
    default:
      return 'No strong QBER evidence'
  }
}

export function securityExplanation(status: SecurityStatus): string {
  switch (status) {
    case 'EVE_DISABLED':
      return 'No intercept-and-resend attacker was enabled for this run. Any remaining errors come from configured channel noise.'
    case 'INSUFFICIENT_DATA':
      return 'Too few matching-basis bits were kept for a meaningful check. Try a larger photon count (64–256 photons).'
    case 'DISTURBANCE_DETECTED':
      return 'The measured QBER crossed this simulator’s 15% demonstration alert level. Do not accept this simulated key.'
    default:
      return 'This sample did not cross the 15% QBER threshold. That does not prove the channel is secure — short samples or low-QBER attacks (PNS, RNG bias, detector blinding) can keep QBER low.'
  }
}

function shannonBinaryEntropy(bits: number[]): number {
  if (bits.length === 0) return 0
  const ones = bits.reduce((acc, b) => acc + (b === 1 ? 1 : 0), 0)
  const p1 = ones / bits.length
  const p0 = 1 - p1
  if (p0 === 0 || p1 === 0) return 0
  return -(p0 * Math.log2(p0) + p1 * Math.log2(p1))
}

function selectSampleIndices(
  siftedLength: number,
  rng: () => number
): number[] {
  const indices = Array.from({ length: siftedLength }, (_, i) => i)
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[indices[i], indices[j]] = [indices[j], indices[i]]
  }
  const sampleSize = siftedLength >= 4 ? Math.ceil(siftedLength * 0.25) : Math.min(1, siftedLength)
  return indices.slice(0, sampleSize).sort((a, b) => a - b)
}

export function simulateBB84(
  countOrOptions: number | SimulateOptions = 64,
  eveEnabledArg = false
): SimulationResult {
  const opts: SimulateOptions = typeof countOrOptions === 'number'
    ? { count: countOrOptions, eveEnabled: eveEnabledArg }
    : countOrOptions

  const count = Math.max(0, Math.min(512, Math.round(opts.count ?? 64)))
  const attackMode: AttackMode = opts.attackMode
    ?? (opts.eveEnabled ? 'intercept-resend' : 'none')
  const eveEnabled = attackMode !== 'none' || Boolean(opts.eveEnabled)
  const channelNoiseRate = Math.max(0, Math.min(0.25, opts.channelNoiseRate ?? 0))
  const defaultInterceptionRate = attackMode === 'partial-intercept' ? 0.5 : 1
  const eveInterceptionRate = Math.max(0, Math.min(1, opts.eveInterceptionRate ?? defaultInterceptionRate))
  const useWebCrypto = Boolean(opts.useWebCrypto)
  const seedUsed = opts.seed !== undefined && opts.seed !== null && Number.isFinite(opts.seed)
    ? Math.trunc(opts.seed)
    : null
  const rng = makeRng(useWebCrypto, seedUsed)

  // Illustrative photon-detection probability for toy stealth modes;
  // normal / intercept-resend keep 100% arrival so standard BB84 sifting stays exact.
  const detectionProbability =
    attackMode === 'detector-blinding'
      ? 0.5
      : attackMode === 'pns'
        ? 0.85
        : 1

  const photons: Photon[] = []
  const bitBias = attackMode === 'rng-bias' ? 0.78 : 0.5
  const basisBias = attackMode === 'rng-bias' ? 0.72 : 0.5

  for (let i = 0; i < count; i++) {
    const aliceBit = randomBitFrom(rng, bitBias)
    const aliceBasis = randomBasisFrom(rng, basisBias)

    let eveBasis: Basis | null = null
    let eveBit: number | null = null
    let transmittedBit = aliceBit
    let transmittedBasis = aliceBasis
    let eveDisturbed = false

    const interceptsThisPhoton =
      (attackMode === 'intercept-resend' || attackMode === 'partial-intercept')
      && rng() < eveInterceptionRate

    if (interceptsThisPhoton) {
      eveBasis = randomBasisFrom(rng)
      eveBit = measurePhoton(aliceBit, aliceBasis, eveBasis, useWebCrypto, rng)
      eveDisturbed = eveBasis !== aliceBasis
      transmittedBit = eveBit
      transmittedBasis = eveBasis
    } else if (attackMode === 'pns') {
      // Illustrative toy model: passive multi-photon split without basis disturbance.
      eveBasis = aliceBasis
      eveBit = aliceBit
    }

    const detected = detectionProbability === 1
      || rng() < detectionProbability

    const bobBasis = randomBasisFrom(rng)
    let bobBit = measurePhoton(
      transmittedBit,
      transmittedBasis,
      bobBasis,
      useWebCrypto,
      rng
    )

    let channelNoiseFlipped = false
    if (channelNoiseRate > 0 && rng() < channelNoiseRate) {
      bobBit = bobBit === 0 ? 1 : 0
      channelNoiseFlipped = true
    }

    const matched = detected && aliceBasis === bobBasis
    const error = matched && aliceBit !== bobBit

    photons.push({
      id: i + 1,
      aliceBit,
      aliceBasis,
      eveBasis,
      eveBit,
      bobBasis,
      bobBit,
      matched,
      error,
      eveDisturbed,
      channelNoiseFlipped,
      detected
    })
  }

  const siftedPhotonsList = photons.filter(photon => photon.matched)
  const siftedKey = siftedPhotonsList.map(photon => photon.aliceBit)
  const bobKey = siftedPhotonsList.map(photon => photon.bobBit)
  const sampleIndices = selectSampleIndices(siftedKey.length, rng)
  const sampleSet = new Set(sampleIndices)
  const remainingAliceKey = siftedKey.filter((_, idx) => !sampleSet.has(idx))
  const remainingBobKey = bobKey.filter((_, idx) => !sampleSet.has(idx))

  const errors = siftedPhotonsList.filter(photon => photon.error).length
  const qber = siftedKey.length > 0 ? (errors / siftedKey.length) * 100 : 0
  const sampleErrors = sampleIndices.filter(idx => siftedKey[idx] !== bobKey[idx]).length
  const sampleQber = sampleIndices.length > 0 ? (sampleErrors / sampleIndices.length) * 100 : 0

  const disturbedPhotons = photons.filter(photon => photon.eveDisturbed).length
  const detectedPhotons = photons.filter(photon => photon.detected).length
  // Always computed genuinely from the simulated photons (never hard-coded).
  const signalDetectionRate = count > 0 ? detectedPhotons / count : 0

  const measurementEntropy = siftedKey.length > 0
    ? shannonBinaryEntropy(bobKey)
    : 0

  const isInterceptMode = attackMode === 'intercept-resend' || attackMode === 'partial-intercept'
  const expectedQber = isInterceptMode
    ? Math.round((0.25 * eveInterceptionRate + channelNoiseRate * (1 - 0.5 * eveInterceptionRate)) * 1000) / 10
    : Math.round(channelNoiseRate * 1000) / 10

  const interceptActive = isInterceptMode || (opts.eveEnabled === true && attackMode === 'none')
  const securityStatus = assessSecurity(interceptActive, siftedKey.length, qber)

  return {
    runId: ++runCounter,
    seedUsed,
    photons,
    siftedKey,
    bobKey,
    sampleIndices,
    remainingAliceKey,
    remainingBobKey,
    errors,
    qber,
    sampleErrors,
    sampleQber,
    eveEnabled,
    attackMode,
    channelNoiseRate,
    eveInterceptionRate,
    disturbedPhotons,
    siftedPhotons: siftedKey.length,
    detectedPhotons,
    signalDetectionRate,
    measurementEntropy,
    expectedQber,
    securityStatus
  }
}

function parity(bits: number[], start: number, end: number): number {
  let acc = 0
  for (let i = start; i < end; i++) acc ^= bits[i]
  return acc
}

/**
 * Interactive Cascade-style block parity reconciliation + binary search.
 * Only block parities are exchanged publicly (tracked in `leakedParityBits`);
 * Alice never sends raw key bits to Bob.
 */
export function runCascadeErrorCorrection(
  aliceKey: number[],
  bobKey: number[]
): ErrorCorrectionOutcome {
  const working = [...bobKey]
  const n = Math.min(aliceKey.length, working.length)
  if (n === 0) {
    return {
      reconciledKey: [],
      leakedParityBits: 0,
      remainingMismatches: 0,
      passes: []
    }
  }

  const blockSizes = [
    Math.max(2, Math.min(8, Math.ceil(n / 4))),
    Math.max(2, Math.min(4, Math.ceil(n / 6))),
    2
  ]

  let leakedParityBits = 0
  const passes: CascadePassSummary[] = []

  blockSizes.forEach((blockSize, idx) => {
    const offset = idx === 0 ? 0 : idx
    let blocksChecked = 0
    let parityMismatches = 0
    let bitsCorrected = 0
    let passLeaked = 0

    for (let rawStart = 0; rawStart < n; rawStart += blockSize) {
      const indices: number[] = []
      for (let k = 0; k < blockSize && rawStart + k < n; k++) {
        indices.push((rawStart + k + offset) % n)
      }
      blocksChecked++
      const aliceP = indices.reduce((a, pos) => a ^ aliceKey[pos], 0)
      const bobP = indices.reduce((a, pos) => a ^ working[pos], 0)
      passLeaked++

      if (aliceP !== bobP) {
        parityMismatches++
        let lo = 0
        let hi = indices.length - 1
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2)
          let aLeft = 0
          let bLeft = 0
          for (let m = lo; m <= mid; m++) {
            aLeft ^= aliceKey[indices[m]]
            bLeft ^= working[indices[m]]
          }
          passLeaked++
          if (aLeft !== bLeft) {
            hi = mid
          } else {
            lo = mid + 1
          }
        }
        const errorPos = indices[lo]
        working[errorPos] = working[errorPos] === 0 ? 1 : 0
        bitsCorrected++
      }
    }

    leakedParityBits += passLeaked
    passes.push({
      pass: idx + 1,
      blockSize,
      blocksChecked,
      parityMismatches,
      bitsCorrected,
      leakedBits: passLeaked
    })
  })

  let remainingMismatches = 0
  for (let i = 0; i < n; i++) {
    if (working[i] !== aliceKey[i]) remainingMismatches++
  }

  return {
    reconciledKey: working,
    leakedParityBits,
    remainingMismatches,
    passes
  }
}

export function toeplitzPrivacyAmplification(
  input: number[],
  leakedBits: number
): PrivacyAmplificationOutcome | null {
  if (input.length < 2) return null

  const safeBudget = Math.max(2, input.length - leakedBits - 2)
  const outputLength = Math.max(2, Math.min(Math.floor(input.length / 2), safeBudget))
  const seedLen = input.length + outputLength - 1
  const seedBits: number[] = []

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const raw = new Uint8Array(seedLen)
    globalThis.crypto.getRandomValues(raw)
    for (const byte of raw) seedBits.push(byte & 1)
  } else {
    for (let i = 0; i < seedLen; i++) seedBits.push(Math.random() < 0.5 ? 0 : 1)
  }

  const output: number[] = []
  for (let row = 0; row < outputLength; row++) {
    let bit = 0
    for (let col = 0; col < input.length; col++) {
      const seedIndex = col - row + outputLength - 1
      bit ^= input[col] & seedBits[seedIndex]
    }
    output.push(bit)
  }

  return {
    compressedBits: output,
    seed: seedBits.join(''),
    inputLength: input.length,
    outputLength,
    leakedBits
  }
}

export function applyToeplitzWithSeed(
  input: number[],
  seedStr: string,
  outputLength: number
): number[] {
  if (!seedStr || outputLength <= 0 || input.length === 0) return []
  const seedBits = seedStr.split('').map(ch => (ch === '1' ? 1 : 0))
  const output: number[] = []
  for (let row = 0; row < outputLength; row++) {
    let bit = 0
    for (let col = 0; col < input.length; col++) {
      const seedIndex = col - row + outputLength - 1
      bit ^= input[col] & (seedBits[seedIndex] ?? 0)
    }
    output.push(bit)
  }
  return output
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

async function deriveAesKeyFromBits(keyBits: number[]): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.')
  const material = new TextEncoder().encode(`Q-SHIELD-DEMO-V1:${keyBits.join('')}`)
  const digest = await subtle.digest('SHA-256', material)
  return subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

/**
 * Educational AES-GCM encryption using a SHA-256 key derived from the simulated
 * privacy-amplified bits. Demonstrates authenticated encryption in the browser;
 * not a production QKD link.
 */
export async function encryptWithDerivedAesGcm(
  message: string,
  keyBits: number[]
): Promise<AesGcmDemoPayload> {
  if (!message || keyBits.length < 2) {
    throw new Error('A non-empty message and at least 2 derived key bits are required.')
  }
  const key = await deriveAesKeyFromBits(keyBits)
  const iv = new Uint8Array(12)
  globalThis.crypto.getRandomValues(iv)
  const plaintext = new TextEncoder().encode(message)
  const cipherBuf = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  return {
    ivHex: bytesToHex(iv),
    ciphertextHex: bytesToHex(new Uint8Array(cipherBuf))
  }
}

export async function decryptWithDerivedAesGcm(
  payload: AesGcmDemoPayload,
  keyBits: number[]
): Promise<string> {
  const key = await deriveAesKeyFromBits(keyBits)
  const iv = hexToBytes(payload.ivHex)
  const ciphertext = hexToBytes(payload.ciphertextHex)
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  )
  return new TextDecoder().decode(plainBuf)
}

export function runMonteCarlo(
  trials = 100,
  photonCount = 64,
  eveEnabled = true,
  channelNoiseRate = 0
): MonteCarloSummary {
  const safeTrials = Math.max(10, Math.min(500, trials))
  const qbers: number[] = []
  let detected = 0
  let siftedSum = 0

  const buckets = [
    { label: '0–5%', min: 0, max: 5, count: 0 },
    { label: '5–15%', min: 5, max: 15, count: 0 },
    { label: '15–25%', min: 15, max: 25, count: 0 },
    { label: '25–35%', min: 25, max: 35, count: 0 },
    { label: '35%+', min: 35, max: 101, count: 0 }
  ]

  for (let t = 0; t < safeTrials; t++) {
    const res = simulateBB84({
      count: photonCount,
      eveEnabled,
      channelNoiseRate,
      attackMode: eveEnabled ? 'intercept-resend' : 'none'
    })
    qbers.push(res.qber)
    siftedSum += res.siftedPhotons
    if (res.securityStatus === 'DISTURBANCE_DETECTED') detected++

    const bucket = buckets.find(b => res.qber >= b.min && res.qber < b.max) ?? buckets[buckets.length - 1]
    bucket.count++
  }

  return {
    trials: safeTrials,
    photonCount,
    eveEnabled,
    channelNoiseRate,
    meanQber: qbers.reduce((a, b) => a + b, 0) / safeTrials,
    minQber: Math.min(...qbers),
    maxQber: Math.max(...qbers),
    detectionRate: (detected / safeTrials) * 100,
    meanSiftedBits: siftedSum / safeTrials,
    histogram: buckets.map(({ label, count }) => ({ label, count }))
  }
}

export { parity }
