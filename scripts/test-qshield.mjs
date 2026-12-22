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
const seededA = simulateBB84({ count: 64, eveEnabled: true, attackMode: 'intercept_resend', channelNoiseRate: 0.02, seed: 2026 })
const seededB = simulateBB84({ count: 64, eveEnabled: true, attackMode: 'intercept_resend', channelNoiseRate: 0.02, seed: 2026 })
assert.equal(seededA.seedUsed, 2026)
assert.equal(seededA.qber, seededB.qber, 'Deterministic seed must produce identical QBER')
assert.deepEqual(seededA.siftedKey, seededB.siftedKey, 'Deterministic seed must produce identical sifted keys')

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

console.log(
  `All Q-SHIELD tests passed: polarization, BB84, Cascade EC, AES-GCM round-trip + mismatch reject, CSV cross-check (8000 rows), held-out sampleRows accuracy=${sampleAcc.toFixed(1)}% (${sampleCorrect}/200).`
)
