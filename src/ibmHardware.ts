import rawHardwareResults from './data/results.json' with { type: 'json' }

export interface HardwareCircuitRecord {
  index: number
  name: string
  eve_present: boolean
  alice_bit: number
  alice_basis: 'Z' | 'X'
  eve_basis: 'Z' | 'X' | null
  bob_basis: 'Z' | 'X'
  bases_match: boolean
  shots: number
  bob_counts: Record<string, number>
  eve_counts: Record<string, number> | null
  wrong_bob_bits: number
  error_rate: number
}

export interface HardwareQberMetric {
  wrong_bits: number
  total_shots: number
  qber: number
  qber_percent: number
  std_error: number
  std_error_percent: number
  ideal_percent: number
}

export interface IbmHardwareResults {
  project: string
  experiment: string
  disclaimer: string
  backend: string
  physical_qubit: number
  physical_qubit_calibration: {
    qubit: number
    readout_error: number
    sx_error: number | null
    t1_us: number | null
    t2_us: number | null
  }
  job_id: string
  submitted_utc: string
  completed_utc: string
  shots_per_circuit: number
  num_circuits: number
  total_shots: number
  execution_mode: string
  qber: {
    no_eve_matched: HardwareQberMetric
    eve_matched: HardwareQberMetric
    sanity_no_eve_mismatched: HardwareQberMetric
    eve_diagnostic_same_basis: {
      wrong_bits: number
      total_shots: number
      error_percent: number
      ideal_percent: number
    }
    eve_diagnostic_wrong_basis: {
      wrong_bits: number
      total_shots: number
      error_percent: number
      ideal_percent: number
    }
  }
  raw_counts: HardwareCircuitRecord[]
}

export const IBM_HARDWARE_RESULTS = rawHardwareResults as IbmHardwareResults

export const APP_QBER_ALERT_THRESHOLD_PERCENT = 15

export interface RecomputedHardwareQber {
  noEve: HardwareQberMetric
  eve: HardwareQberMetric
  sanityMismatched: HardwareQberMetric
  totalShots: number
}

function summarizeGroup(wrong: number, total: number, idealPercent: number): HardwareQberMetric {
  const qber = total > 0 ? wrong / total : 0
  const stdError = total > 0 ? Math.sqrt((qber * (1 - qber)) / total) : 0
  return {
    wrong_bits: wrong,
    total_shots: total,
    qber,
    qber_percent: qber * 100,
    std_error: stdError,
    std_error_percent: stdError * 100,
    ideal_percent: idealPercent
  }
}

/**
 * Recompute No-Eve, Eve, and Mismatched-Basis QBER directly from raw Bob counts.
 */
export function computeHardwareQberFromRawCounts(
  circuits: HardwareCircuitRecord[]
): RecomputedHardwareQber {
  let noEveWrong = 0
  let noEveTotal = 0
  let eveWrong = 0
  let eveTotal = 0
  let sanityWrong = 0
  let sanityTotal = 0
  let totalShots = 0

  for (const c of circuits) {
    const count0 = c.bob_counts['0'] ?? 0
    const count1 = c.bob_counts['1'] ?? 0
    const shots = count0 + count1
    const wrong = c.alice_bit === 0 ? count1 : count0
    totalShots += shots

    const basesMatch = c.alice_basis === c.bob_basis
    if (!c.eve_present && basesMatch) {
      noEveWrong += wrong
      noEveTotal += shots
    } else if (c.eve_present && basesMatch) {
      eveWrong += wrong
      eveTotal += shots
    } else if (!c.eve_present && !basesMatch) {
      sanityWrong += wrong
      sanityTotal += shots
    }
  }

  return {
    noEve: summarizeGroup(noEveWrong, noEveTotal, 0),
    eve: summarizeGroup(eveWrong, eveTotal, 25),
    sanityMismatched: summarizeGroup(sanityWrong, sanityTotal, 50),
    totalShots
  }
}
