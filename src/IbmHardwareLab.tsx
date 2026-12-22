import { useMemo, useState } from 'react'
import {
  APP_QBER_ALERT_THRESHOLD_PERCENT,
  computeHardwareQberFromRawCounts,
  IBM_HARDWARE_RESULTS
} from './ibmHardware'

type CircuitFilter = 'all' | 'no-eve' | 'eve' | 'matched'

function formatCounts(counts: Record<string, number> | null): string {
  if (!counts) return '—'
  const entries = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))
  return entries.map(([bit, n]) => `${bit}: ${n}`).join(', ')
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC')
}

export default function IbmHardwareLab() {
  const [filter, setFilter] = useState<CircuitFilter>('all')

  const data = IBM_HARDWARE_RESULTS
  const recomputed = useMemo(
    () => computeHardwareQberFromRawCounts(data.raw_counts),
    [data.raw_counts]
  )

  const circuitCounts = useMemo(() => {
    let noEveAll = 0
    let eveAll = 0
    let matchedAll = 0
    let noEveMatched = 0
    let eveMatched = 0
    let noEveMismatched = 0
    for (const c of data.raw_counts) {
      if (c.eve_present) {
        eveAll++
        if (c.bases_match) eveMatched++
      } else {
        noEveAll++
        if (c.bases_match) noEveMatched++
        else noEveMismatched++
      }
      if (c.bases_match) matchedAll++
    }
    return {
      total: data.raw_counts.length,
      noEveAll,
      eveAll,
      matchedAll,
      noEveMatched,
      eveMatched,
      noEveMismatched
    }
  }, [data.raw_counts])

  const filteredCircuits = useMemo(() => {
    return data.raw_counts.filter(c => {
      if (filter === 'no-eve') return !c.eve_present
      if (filter === 'eve') return c.eve_present
      if (filter === 'matched') return c.bases_match
      return true
    })
  }, [data.raw_counts, filter])

  // SVG chart geometry (No Eve vs Eve QBER, 0%–35% scale)
  const chartW = 560
  const chartH = 260
  const padL = 54
  const padR = 24
  const padT = 24
  const padB = 54
  const plotW = chartW - padL - padR
  const plotH = chartH - padT - padB
  const maxPct = 35

  const yPos = (pct: number) => padT + plotH - (Math.min(maxPct, Math.max(0, pct)) / maxPct) * plotH
  const barH = (pct: number) => (Math.min(maxPct, Math.max(0, pct)) / maxPct) * plotH

  const groups = [
    {
      id: 'no-eve',
      label: 'No Eve (Matched Bases)',
      sublabel: `${recomputed.noEve.wrong_bits}/${recomputed.noEve.total_shots} wrong`,
      idealPct: 0,
      hwPct: recomputed.noEve.qber_percent,
      sePct: recomputed.noEve.std_error_percent,
      color: '#78B7C2'
    },
    {
      id: 'eve',
      label: 'Eve Intercept-Resend',
      sublabel: `${recomputed.eve.wrong_bits}/${recomputed.eve.total_shots} wrong`,
      idealPct: 25,
      hwPct: recomputed.eve.qber_percent,
      sePct: recomputed.eve.std_error_percent,
      color: '#EF6540'
    }
  ]

  const yTicks = [0, 5, 10, 15, 20, 25, 30, 35]
  const thresholdY = yPos(APP_QBER_ALERT_THRESHOLD_PERCENT)

  return (
    <section className="ibm-hw-lab" aria-label="Recorded IBM Quantum hardware BB84 results">
      {/* Header & Recorded-Run Disclosure */}
      <div className="ibm-hw-head">
        <div>
          <p className="qsl-eyebrow">IBM QUANTUM PLATFORM // STATIC HARDWARE RECORD</p>
          <h3>BB84 Validation on Real IBM Quantum Hardware</h3>
        </div>
        <span className="ibm-hw-badge">RECORDED RUN ON REAL IBM HARDWARE</span>
      </div>

      <div className="ibm-hw-notice" role="note">
        <strong>Scientific &amp; Scope Disclosure:</strong> This is a{' '}
        <strong>recorded run on real IBM hardware</strong> (static data bundled in{' '}
        <code>src/data/results.json</code>; no API key and no live IBM calls in the browser). It ran
        on <strong>superconducting transmon qubits</strong> — <strong>no photons</strong> were
        transmitted. All 24 circuits are repeated deterministic test circuits to measure QBER
        statistics and <strong>produce no secret key</strong>. Kept separate from the browser BB84
        simulator and the Kaggle threat classifier.
      </div>

      {/* Run Provenance Metadata */}
      <dl className="ibm-hw-meta-grid">
        <div>
          <dt>IBM Backend</dt>
          <dd>{data.backend}</dd>
        </div>
        <div>
          <dt>Physical Qubit</dt>
          <dd>
            q{data.physical_qubit}
            <small>
              Readout err {(data.physical_qubit_calibration.readout_error * 100).toFixed(2)}%
            </small>
          </dd>
        </div>
        <div>
          <dt>Job ID</dt>
          <dd className="ibm-hw-mono-break">{data.job_id}</dd>
        </div>
        <div>
          <dt>Completed (UTC)</dt>
          <dd>{formatUtcTimestamp(data.completed_utc)}</dd>
        </div>
        <div>
          <dt>Total Shots</dt>
          <dd>
            {recomputed.totalShots.toLocaleString()}
            <small>
              {data.num_circuits} circuits × {data.shots_per_circuit.toLocaleString()} shots
            </small>
          </dd>
        </div>
      </dl>

      {/* Chart + Key QBER Summary */}
      <div className="ibm-hw-visual-grid">
        <div className="ibm-hw-chart-card">
          <div className="ibm-hw-card-head">
            <h4>No Eve vs. Eve QBER (Matched Bases)</h4>
            <span>
              IBM HARDWARE ± 1 SE · IDEAL (0%, 25%) · {APP_QBER_ALERT_THRESHOLD_PERCENT}% = APP
              TEACHING THRESHOLD, NOT A UNIVERSAL SECURITY LIMIT
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="ibm-hw-svg"
            role="img"
            aria-label={`Bar chart comparing real IBM hardware QBER: No Eve ${recomputed.noEve.qber_percent.toFixed(2)}% plus or minus ${recomputed.noEve.std_error_percent.toFixed(2)}% versus ideal 0%, and Eve ${recomputed.eve.qber_percent.toFixed(2)}% plus or minus ${recomputed.eve.std_error_percent.toFixed(2)}% versus ideal 25%, with 15% alert threshold`}
          >
            {/* Horizontal grid & Y axis labels */}
            {yTicks.map(tick => {
              const y = yPos(tick)
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    stroke="#3A3330"
                    strokeWidth={tick === 0 ? 1.4 : 0.8}
                    strokeDasharray={tick === 0 ? undefined : '3 4'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#A69C93"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {tick}%
                  </text>
                </g>
              )
            })}

            {/* 15% App Alert Threshold */}
            <line
              x1={padL}
              y1={thresholdY}
              x2={chartW - padR}
              y2={thresholdY}
              stroke="#A69C93"
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <text
              x={chartW - padR - 4}
              y={thresholdY - 6}
              textAnchor="end"
              fill="#E6DFD5"
              fontSize="10"
              fontWeight="600"
              fontFamily="IBM Plex Mono, monospace"
            >
              APP THRESHOLD ({APP_QBER_ALERT_THRESHOLD_PERCENT}%)
            </text>

            {/* Grouped Bars: Ideal vs Hardware with ±1 SE error bars */}
            {groups.map((g, idx) => {
              const slotW = plotW / groups.length
              const centerX = padL + slotW * idx + slotW / 2
              const barW = 52
              const gap = 12
              const idealX = centerX - barW - gap / 2
              const hwX = centerX + gap / 2

              const idealHeight = Math.max(2, barH(g.idealPct))
              const idealY = yPos(g.idealPct) - (g.idealPct === 0 ? 2 : 0)

              const hwHeight = Math.max(3, barH(g.hwPct))
              const hwY = yPos(g.hwPct)
              const errTop = yPos(g.hwPct + g.sePct)
              const errBot = yPos(Math.max(0, g.hwPct - g.sePct))
              const hwCenterX = hwX + barW / 2

              return (
                <g key={g.id}>
                  {/* Ideal bar */}
                  <rect
                    x={idealX}
                    y={idealY}
                    width={barW}
                    height={idealHeight}
                    rx="2"
                    fill="#2E2825"
                  />
                  <text
                    x={idealX + barW / 2}
                    y={idealY - 6}
                    textAnchor="middle"
                    fill="#A69C93"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    Ideal {g.idealPct}%
                  </text>

                  {/* Hardware bar */}
                  <rect
                    x={hwX}
                    y={hwY}
                    width={barW}
                    height={hwHeight}
                    rx="2"
                    fill={g.color}
                    fillOpacity="0.92"
                  />

                  {/* ±1 SE error bar */}
                  <line
                    x1={hwCenterX}
                    y1={errTop}
                    x2={hwCenterX}
                    y2={errBot}
                    stroke="#E6DFD5"
                    strokeWidth="1.6"
                  />
                  <line
                    x1={hwCenterX - 6}
                    y1={errTop}
                    x2={hwCenterX + 6}
                    y2={errTop}
                    stroke="#E6DFD5"
                    strokeWidth="1.6"
                  />
                  <line
                    x1={hwCenterX - 6}
                    y1={errBot}
                    x2={hwCenterX + 6}
                    y2={errBot}
                    stroke="#E6DFD5"
                    strokeWidth="1.6"
                  />

                  <text
                    x={hwCenterX}
                    y={errTop - 7}
                    textAnchor="middle"
                    fill="#E6DFD5"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {g.hwPct.toFixed(2)}% ± {g.sePct.toFixed(2)}%
                  </text>

                  {/* X-axis labels */}
                  <text
                    x={centerX}
                    y={chartH - 28}
                    textAnchor="middle"
                    fill="#E6DFD5"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {g.label}
                  </text>
                  <text
                    x={centerX}
                    y={chartH - 12}
                    textAnchor="middle"
                    fill="#A69C93"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {g.sublabel}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>

        {/* Summary Stat Cards */}
        <div className="ibm-hw-stats-col">
          <div className="ibm-hw-stat-card is-safe">
            <span>NO EVE · MATCHED BASES ({circuitCounts.noEveMatched} CIRCUITS)</span>
            <strong>
              {recomputed.noEve.qber_percent.toFixed(2)}% ±{' '}
              {recomputed.noEve.std_error_percent.toFixed(2)}%
            </strong>
            <p>
              {recomputed.noEve.wrong_bits.toLocaleString()} /{' '}
              {recomputed.noEve.total_shots.toLocaleString()} wrong Bob bits (Ideal: 0.00%).
              Residual error reflects physical readout &amp; single-qubit gate noise on q
              {data.physical_qubit}.
            </p>
          </div>

          <div className="ibm-hw-stat-card is-alert">
            <span>EVE INTERCEPT-RESEND · MATCHED BASES ({circuitCounts.eveMatched} CIRCUITS)</span>
            <strong>
              {recomputed.eve.qber_percent.toFixed(2)}% ±{' '}
              {recomputed.eve.std_error_percent.toFixed(2)}%
            </strong>
            <p>
              {recomputed.eve.wrong_bits.toLocaleString()} /{' '}
              {recomputed.eve.total_shots.toLocaleString()} wrong Bob bits (Ideal: 25.00%). Exceeds
              the {APP_QBER_ALERT_THRESHOLD_PERCENT}% app teaching threshold by +
              {(recomputed.eve.qber_percent - APP_QBER_ALERT_THRESHOLD_PERCENT).toFixed(2)} pts
              ({APP_QBER_ALERT_THRESHOLD_PERCENT}% = app teaching threshold, not a universal
              security limit).
            </p>
          </div>

          <div className="ibm-hw-stat-card is-info">
            <span>
              SANITY CHECK · NO EVE MISMATCHED BASES ({circuitCounts.noEveMismatched} CIRCUITS)
            </span>
            <strong>
              {recomputed.sanityMismatched.qber_percent.toFixed(2)}% ±{' '}
              {recomputed.sanityMismatched.std_error_percent.toFixed(2)}%
            </strong>
            <p>
              {recomputed.sanityMismatched.wrong_bits.toLocaleString()} /{' '}
              {recomputed.sanityMismatched.total_shots.toLocaleString()} mismatches (Ideal: 50.00%),
              confirming unbiased basis projection on real hardware.
            </p>
          </div>
        </div>
      </div>

      {/* All 24 Circuits Raw Counts Table */}
      <div className="ibm-hw-table-section">
        <div className="qsl-log-controls">
          <div>
            <p className="qsl-eyebrow">
              RAW HARDWARE COUNTS // ALL {circuitCounts.total} CIRCUITS
            </p>
            <h4 className="ibm-hw-table-title">
              Single SamplerV2 Job ({data.shots_per_circuit.toLocaleString()} shots each ·{' '}
              {data.execution_mode})
            </h4>
          </div>
          <div className="qsl-pill-group" role="group" aria-label="Filter hardware circuits">
            <button
              type="button"
              className={`qsl-pill ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({circuitCounts.total})
            </button>
            <button
              type="button"
              className={`qsl-pill ${filter === 'no-eve' ? 'active' : ''}`}
              onClick={() => setFilter('no-eve')}
            >
              No Eve ({circuitCounts.noEveAll})
            </button>
            <button
              type="button"
              className={`qsl-pill ${filter === 'eve' ? 'active' : ''}`}
              onClick={() => setFilter('eve')}
            >
              Eve ({circuitCounts.eveAll})
            </button>
            <button
              type="button"
              className={`qsl-pill ${filter === 'matched' ? 'active' : ''}`}
              onClick={() => setFilter('matched')}
            >
              Matched Bases ({circuitCounts.matchedAll})
            </button>
          </div>
        </div>

        <div className="table-wrap ibm-hw-table-wrap">
          <table className="results">
            <thead>
              <tr>
                <th>#</th>
                <th>Circuit</th>
                <th>Eve</th>
                <th>Alice Bit</th>
                <th>Alice Basis</th>
                <th>Eve Basis</th>
                <th>Bob Basis</th>
                <th>Matched</th>
                <th>Raw Bob Counts</th>
                <th>Raw Eve Counts</th>
                <th>Wrong / Shots</th>
                <th>Error %</th>
              </tr>
            </thead>
            <tbody>
              {filteredCircuits.map(c => {
                const count0 = c.bob_counts['0'] ?? 0
                const count1 = c.bob_counts['1'] ?? 0
                const shots = count0 + count1
                const wrong = c.alice_bit === 0 ? count1 : count0
                const errorRate = shots > 0 ? wrong / shots : 0
                const isHighErr =
                  c.bases_match && errorRate >= APP_QBER_ALERT_THRESHOLD_PERCENT / 100
                const isCleanMatch = c.bases_match && !isHighErr
                return (
                  <tr
                    key={c.index}
                    className={isHighErr ? 'row-err' : isCleanMatch ? 'row-kept' : ''}
                  >
                    <td>{c.index}</td>
                    <td>{c.name}</td>
                    <td>{c.eve_present ? 'YES' : 'NO'}</td>
                    <td>{c.alice_bit}</td>
                    <td>{c.alice_basis}</td>
                    <td>{c.eve_basis ?? '—'}</td>
                    <td>{c.bob_basis}</td>
                    <td>{c.bases_match ? 'YES' : 'NO'}</td>
                    <td>{formatCounts(c.bob_counts)}</td>
                    <td>{formatCounts(c.eve_counts)}</td>
                    <td>
                      {wrong.toLocaleString()} / {shots.toLocaleString()}
                    </td>
                    <td>{(errorRate * 100).toFixed(2)}%</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
