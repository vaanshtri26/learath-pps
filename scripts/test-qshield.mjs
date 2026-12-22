/**
 * End-to-end verification tests for Q-SHIELD:
 * - src/polarization.ts
 * - src/bb84.ts (including AES-GCM Web Crypto round-trip & rejection on mismatch)
 * - src/threatClassifier.ts & src/data/qkdModel.json cross-checked against qkd_dataset_randomized.csv
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  decryptWithDerivedAesGcm,
  encryptWithDerivedAesGcm,
  runCascadeErrorCorrection,
  runMonteCarlo,
  simulateBB84,
  toeplitzPrivacyAmplification
} from '../src/bb84.ts'
import { photonSymbol, polarizationRadians } from '../src/polarization.ts'
import {
  CLASS_ORDER,
  classifyQkdTelemetry,
  QKD_MODEL_DATA
} from '../src/threatClassifier.ts'
import {
  computeHardwareQberFromRawCounts,
  IBM_HARDWARE_RESULTS
} from '../src/ibmHardware.ts'
import {
  BASELINE_SCENES,
  buildMatchedShotPool,
  computeDetectorPosterior,
  computeEveDiagnosticFromRawCounts,
  findNoEveHardwareCircuit,
  replayHardwareShotFromCircuit
} from '../src/baselineStory.ts'

// 1. Polarization consistency (2D & 3D single source of truth)
assert.equal(photonSymbol(0, '+'), '↔')
assert.equal(polarizationRadians(0, '+'), 0)
assert.equal(photonSymbol(1, '+'), '↕')
assert.equal(polarizationRadians(1, '+'), Math.PI / 2)
assert.equal(photonSymbol(0, '×'), '↗')
assert.equal(polarizationRadians(0, '×'), Math.PI / 4)
assert.equal(photonSymbol(1, '×'), '↘')
assert.equal(polarizationRadians(1, '×'), -Math.PI / 4)

// 2. Clean BB84 run, genuine detection rate, & sample exclusion invariant
const clean = simulateBB84({ count: 128, eveEnabled: false, attackMode: 'none', channelNoiseRate: 0 })
assert.equal(clean.qber, 0)
assert.equal(clean.securityStatus, 'EVE_DISABLED')
assert.equal(clean.signalDetectionRate, clean.detectedPhotons / clean.photons.length)
assert.equal(
  clean.sampleIndices.length + clean.remainingAliceKey.length,
  clean.siftedKey.length,
  'Public sample bits + remaining private bits must equal total sifted key length'
)
assert.equal(clean.remainingAliceKey.length, clean.remainingBobKey.length)

// 2b. Deterministic seeded runs must be reproducible bit-for-bit
const seededA = simulateBB84({ count: 64, eveEnabled: true, attackMode: 'intercept-resend', channelNoiseRate: 0.02, seed: 2026 })
const seededB = simulateBB84({ count: 64, eveEnabled: true, attackMode: 'intercept-resend', channelNoiseRate: 0.02, seed: 2026 })
assert.equal(seededA.seedUsed, 2026)
assert.equal(seededA.qber, seededB.qber, 'Deterministic seed must produce identical QBER')
assert.deepEqual(seededA.siftedKey, seededB.siftedKey, 'Deterministic seed must produce identical sifted keys')
assert.ok(seededA.photons.every(p => p.eveBasis !== null), 'Full intercept-resend must intercept all photons')

// 2c. Partial intercept (50%) must intercept a subset of photons and report active Eve status
const partial = simulateBB84({ count: 128, eveEnabled: true, attackMode: 'partial-intercept', channelNoiseRate: 0, seed: 2026 })
const interceptedCount = partial.photons.filter(p => p.eveBasis !== null).length
assert.ok(
  interceptedCount > 0 && interceptedCount < partial.photons.length,
  `Partial intercept should intercept a strict subset of photons, got ${interceptedCount}/${partial.photons.length}`
)
assert.notEqual(partial.securityStatus, 'EVE_DISABLED', 'Partial intercept must not report EVE_DISABLED')
assert.equal(partial.expectedQber, 12.5, '50% partial intercept with 0% noise must have 12.5% expected QBER')

// 3. Intercept-resend Monte Carlo convergence (~25% expected QBER)
const mc = runMonteCarlo(60, 256, true, 0)
assert.ok(mc.meanQber > 20 && mc.meanQber < 30, `Expected mean QBER near 25%, got ${mc.meanQber.toFixed(2)}%`)
assert.ok(mc.detectionRate >= 90, `Expected >=90% detection at 256 photons, got ${mc.detectionRate}%`)

// 4. Cascade parity error correction + Toeplitz PA + AES-GCM Web Crypto round-trip
const alice = [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0]
const bob = [...alice]
bob[3] ^= 1
bob[14] ^= 1
const ec = runCascadeErrorCorrection(alice, bob)
assert.equal(ec.remainingMismatches, 0, 'Cascade should correct isolated single-bit block errors')
assert.ok(ec.leakedParityBits > 0, 'Cascade must track leaked parity bits')

const pa = toeplitzPrivacyAmplification(ec.reconciledKey, ec.leakedParityBits)
assert.ok(pa !== null && pa.compressedBits.length >= 2)

const msg = 'Q-SHIELD AES-GCM VERIFIED'
const encrypted = await encryptWithDerivedAesGcm(msg, pa.compressedBits)
const decrypted = await decryptWithDerivedAesGcm(encrypted, pa.compressedBits)
assert.equal(decrypted, msg, 'AES-GCM must round-trip with matching derived key')

const wrongKey = [...pa.compressedBits]
wrongKey[0] ^= 1
await assert.rejects(
  () => decryptWithDerivedAesGcm(encrypted, wrongKey),
  'AES-GCM must reject decryption when derived key differs by 1 bit'
)

// 5. Cross-check generated qkdModel.json against actual qkd_dataset_randomized.csv
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const csvLines = readFileSync(resolve(root, 'qkd_dataset_randomized.csv'), 'utf8').trim().split(/\r?\n/)
assert.equal(csvLines.length - 1, QKD_MODEL_DATA.profile.rows, 'JSON row count must match actual CSV')
assert.equal(QKD_MODEL_DATA.profile.rows, 8000)
assert.equal(QKD_MODEL_DATA.profile.missingValues, 0)
for (const cls of CLASS_ORDER) {
  assert.equal(QKD_MODEL_DATA.profile.classCounts[cls], 1000, `Expected 1000 rows for ${cls}`)
}

// 6. Verify held-out sampleRows (200 un-cherry-picked test rows, 25 per class)
assert.equal(QKD_MODEL_DATA.sampleRows.length, 200)
let sampleCorrect = 0
for (const row of QKD_MODEL_DATA.sampleRows) {
  const pred = classifyQkdTelemetry(row)
  if (pred.predictedClass === row.label) sampleCorrect++
  if (row.label === 'pns_attack' || row.label === 'rng_attack' || row.label === 'detector_blinding_attack') {
    assert.equal(pred.qberOnlyFlagged, false, `Stealth class ${row.label} row should sit below QBER 15%`)
  }
}
const sampleAcc = (sampleCorrect / QKD_MODEL_DATA.sampleRows.length) * 100
assert.ok(sampleAcc >= 90, `Expected >=90% accuracy on un-cherry-picked held-out sample rows, got ${sampleAcc.toFixed(1)}%`)

// 7. Recompute IBM Quantum real-hardware BB84 QBER directly from raw counts
const hwSourceRaw = readFileSync(resolve(root, 'quantum-hardware', 'results.json'), 'utf8').trim()
const hwAppRaw = readFileSync(resolve(root, 'src', 'data', 'results.json'), 'utf8').trim()
assert.equal(hwAppRaw, hwSourceRaw, 'src/data/results.json must be an exact copy of quantum-hardware/results.json')
assert.equal(IBM_HARDWARE_RESULTS.job_id, 'dcl45du3bgfs73dr87lg')
assert.equal(IBM_HARDWARE_RESULTS.raw_counts.length, 24)

const hwQber = computeHardwareQberFromRawCounts(IBM_HARDWARE_RESULTS.raw_counts)
assert.equal(hwQber.totalShots, 24576, 'Expected 24 x 1024 = 24576 total hardware shots')
assert.equal(hwQber.noEve.wrong_bits, 29, 'Expected No Eve wrong Bob bits = 29')
assert.equal(hwQber.noEve.total_shots, 4096, 'Expected No Eve matched-basis shots = 4096')
assert.equal(hwQber.eve.wrong_bits, 2117, 'Expected Eve wrong Bob bits = 2117')
assert.equal(hwQber.eve.total_shots, 8192, 'Expected Eve matched-basis shots = 8192')
assert.ok(
  Math.abs(hwQber.noEve.qber - IBM_HARDWARE_RESULTS.qber.no_eve_matched.qber) < 1e-12,
  'Recomputed No Eve QBER must match recorded JSON'
)
assert.ok(
  Math.abs(hwQber.eve.qber - IBM_HARDWARE_RESULTS.qber.eve_matched.qber) < 1e-12,
  'Recomputed Eve QBER must match recorded JSON'
)

// 8. G3 Baseline Story verification: all 9 scenes ready, Eve diagnostic, without-replacement pools, & log-space posterior
assert.equal(BASELINE_SCENES.length, 9, 'Expected 9 Baseline Test scenes (00..08)')
for (const sc of BASELINE_SCENES) {
  assert.equal(sc.ready, true, `Scene ${sc.code} must be ready in G3`)
}

const eveDiag = computeEveDiagnosticFromRawCounts(IBM_HARDWARE_RESULTS.raw_counts)
assert.equal(eveDiag.sameBasis.wrongBits, 95, 'Expected Eve same-basis wrong bits = 95')
assert.equal(eveDiag.sameBasis.totalShots, 4096, 'Expected Eve same-basis shots = 4096')
assert.equal(eveDiag.wrongBasis.wrongBits, 2022, 'Expected Eve wrong-basis wrong bits = 2022')
assert.equal(eveDiag.wrongBasis.totalShots, 4096, 'Expected Eve wrong-basis shots = 4096')
assert.equal(eveDiag.combined.wrongBits, 2117, 'Expected Eve combined wrong bits = 2117')
assert.equal(eveDiag.combined.totalShots, 8192, 'Expected Eve combined shots = 8192')
assert.ok(
  Math.abs(eveDiag.sameBasis.errorPercent - IBM_HARDWARE_RESULTS.qber.eve_diagnostic_same_basis.error_percent) < 1e-12
)
assert.ok(
  Math.abs(eveDiag.wrongBasis.errorPercent - IBM_HARDWARE_RESULTS.qber.eve_diagnostic_wrong_basis.error_percent) < 1e-12
)

const noEvePool = buildMatchedShotPool(IBM_HARDWARE_RESULTS.raw_counts, 'no-eve', 2026701)
assert.equal(noEvePool.totalShots, 4096)
assert.equal(noEvePool.wrongBits, 29)
assert.equal(noEvePool.deck.length, 4096)
let noEveDeckOnes = 0
for (let i = 0; i < noEvePool.deck.length; i++) noEveDeckOnes += noEvePool.deck[i]
assert.equal(noEveDeckOnes, 29, 'No-Eve shuffled without-replacement deck must preserve exact error count')

const evePool = buildMatchedShotPool(IBM_HARDWARE_RESULTS.raw_counts, 'eve', 2026702)
assert.equal(evePool.totalShots, 8192)
assert.equal(evePool.wrongBits, 2117)
assert.equal(evePool.deck.length, 8192)
let eveDeckOnes = 0
for (let i = 0; i < evePool.deck.length; i++) eveDeckOnes += evePool.deck[i]
assert.equal(eveDeckOnes, 2117, 'Eve shuffled without-replacement deck must preserve exact error count')

// Log-space Bayesian posterior checks (including n=0, n=10, n=30, and large n=500 stability)
const post0 = computeDetectorPosterior(0, 0, hwQber.noEve.qber, hwQber.eve.qber)
assert.equal(post0.confidencePercent, 50)
assert.equal(post0.favored, 'undecided')

const postClean10 = computeDetectorPosterior(10, 0, hwQber.noEve.qber, hwQber.eve.qber)
const postClean30 = computeDetectorPosterior(30, 0, hwQber.noEve.qber, hwQber.eve.qber)
assert.equal(postClean10.favored, 'no-eve')
assert.equal(postClean30.favored, 'no-eve')
assert.ok(
  postClean30.confidencePercent > postClean10.confidencePercent,
  'Confidence must climb as more clean shots are drawn'
)

const postEve30 = computeDetectorPosterior(30, 8, hwQber.noEve.qber, hwQber.eve.qber)
assert.equal(postEve30.favored, 'eve')
assert.ok(postEve30.confidencePercent > 99.9, `Expected >99.9% Eve confidence at 8/30 errors, got ${postEve30.confidencePercent}`)

const postLarge500 = computeDetectorPosterior(500, 128, hwQber.noEve.qber, hwQber.eve.qber)
assert.ok(Number.isFinite(postLarge500.pEvePosterior), 'Posterior must remain finite at n=500')
assert.equal(postLarge500.favored, 'eve')

// Scene 04 No-Eve circuit lookup & replay check
const matchedCirc = findNoEveHardwareCircuit(IBM_HARDWARE_RESULTS.raw_counts, 0, 'Z', 'Z')
assert.ok(matchedCirc && matchedCirc.name === 'no_eve_a0_AZ_BZ')
const mismatchedCirc = findNoEveHardwareCircuit(IBM_HARDWARE_RESULTS.raw_counts, 0, 'Z', 'X')
assert.ok(mismatchedCirc && mismatchedCirc.name === 'no_eve_a0_AZ_BX')
const mismatchReplay = replayHardwareShotFromCircuit(mismatchedCirc, 1)
assert.equal(mismatchReplay.isMatched, false)
assert.equal(mismatchReplay.isHardwareError, false, 'Basis mismatch must never be flagged as a matched hardware error')

console.log(
  `All Q-SHIELD tests passed: polarization, BB84, Cascade EC, AES-GCM round-trip + mismatch reject, CSV cross-check (8000 rows), held-out sampleRows accuracy=${sampleAcc.toFixed(1)}% (${sampleCorrect}/200), IBM hardware QBER No Eve=${hwQber.noEve.wrong_bits}/${hwQber.noEve.total_shots} (${hwQber.noEve.qber_percent.toFixed(2)}%), Eve=${hwQber.eve.wrong_bits}/${hwQber.eve.total_shots} (${hwQber.eve.qber_percent.toFixed(2)}%), G3 Eve same=${eveDiag.sameBasis.errorPercent.toFixed(2)}% / wrong=${eveDiag.wrongBasis.errorPercent.toFixed(2)}%, Detector pools & log-space posterior verified.`
)
