import { useMemo, useState } from 'react'
import {
  CLASS_ORDER,
  classifyQkdTelemetry,
  QKD_MODEL_DATA,
  THREAT_CATALOG,
  type QkdTelemetryInput,
  type QkdThreatClass
} from './threatClassifier'

type CompareMetric = 'QBER' | 'Measurement_entropy' | 'Signal_detection_rate' | 'Sifted_Key_Length'

const METRIC_LABELS: Record<CompareMetric, { label: string; format: (v: number) => string; max: number }> = {
  QBER: { label: 'Mean QBER (%)', format: v => `${(v * 100).toFixed(2)}%`, max: 0.35 },
  Measurement_entropy: { label: 'Mean Measurement Entropy', format: v => v.toFixed(4), max: 1.0 },
  Signal_detection_rate: { label: 'Mean Signal Detection Rate', format: v => v.toFixed(3), max: 0.65 },
  Sifted_Key_Length: { label: 'Mean Sifted Key Length', format: v => `${Math.round(v)} bits`, max: 400 }
}

export default function ThreatDetectorLab() {
  const { source, profile, classMeans, model, metrics, sampleRows } = QKD_MODEL_DATA

  const [selectedClass, setSelectedClass] = useState<QkdThreatClass>('pns_attack')
  const [rowOffset, setRowOffset] = useState(0)
  const [customInput, setCustomInput] = useState<QkdTelemetryInput | null>(null)
  const [compareMetric, setCompareMetric] = useState<CompareMetric>('QBER')
  const [showConfusion, setShowConfusion] = useState(false)

  const classSampleRows = useMemo(
    () => sampleRows.filter(r => r.label === selectedClass),
    [sampleRows, selectedClass]
  )

  const activeRow = classSampleRows[rowOffset % Math.max(1, classSampleRows.length)]
  const activeTelemetry: QkdTelemetryInput = customInput ?? {
    QBER: activeRow.QBER,
    Measurement_entropy: activeRow.Measurement_entropy,
    Signal_detection_rate: activeRow.Signal_detection_rate,
    Decoy_detection_rate: activeRow.Decoy_detection_rate,
    Sifted_Key_Length: activeRow.Sifted_Key_Length
  }

  const prediction = classifyQkdTelemetry(activeTelemetry)
  const meta = THREAT_CATALOG[prediction.predictedClass]
  const isRealRow = customInput === null
  const isCorrectOnRealRow = isRealRow && prediction.predictedClass === activeRow.label

  const selectClass = (cls: QkdThreatClass) => {
    setSelectedClass(cls)
    setRowOffset(0)
    setCustomInput(null)
  }

  const stepRow = (delta: number) => {
    setCustomInput(null)
    setRowOffset(prev => (prev + delta + classSampleRows.length) % classSampleRows.length)
  }

  const updateSlider = (key: keyof QkdTelemetryInput, value: number) => {
    setCustomInput({ ...activeTelemetry, [key]: value })
  }

  const nbBin = metrics.binary.naiveBayes
  const qberBin = metrics.binary.qberOnlyRule

  return (
    <section className="threat-lab">
      <div className="lab-heading">
        <p className="tag">SIMULATED KAGGLE DATASET · SEPARATE FROM REAL IBM HARDWARE RUN</p>
        <h2>QKD Threat Lab (Simulated Kaggle Dataset)</h2>
        <p>
          Trained and evaluated on the supplied <strong>simulated</strong> Kaggle QKD telemetry dataset (<code>{source.file}</code> —{' '}
          <strong>{profile.rows.toLocaleString()}</strong> rows, <strong>{CLASS_ORDER.length}</strong> balanced classes,{' '}
          <strong>{profile.missingValues}</strong> missing values, <strong>{profile.duplicateRows}</strong> duplicates).
          This simulated telemetry benchmark is kept strictly separate from the recorded real IBM Quantum hardware run in{' '}
          <code>07 // IBM HARDWARE</code>. A Gaussian Naive Bayes model is fitted strictly on an 80% stratified training split ({model.trainRows.toLocaleString()} rows)
          and scored on the held-out 20% test split ({model.testRows.toLocaleString()} rows).
        </p>
      </div>

      {/* A. Dataset Provenance & Benchmark Summary */}
      <div className="attack-stat-grid">
        <div className="attack-stat">
          <p>DATASET ROWS (VERIFIED)</p>
          <h3>{profile.rows.toLocaleString()}</h3>
          <small>1,000 per class · 0 missing · 0 duplicates</small>
        </div>
        <div className="attack-stat">
          <p>HELD-OUT 8-CLASS ACCURACY</p>
          <h3>{(metrics.accuracy * 100).toFixed(2)}%</h3>
          <small>{metrics.correct} / {model.testRows} unseen test rows (Gaussian NB)</small>
        </div>
        <div className="attack-stat">
          <p>QBER &ge; 15% RULE (BINARY)</p>
          <h3 className="accent-red">{(qberBin.detectionRate * 100).toFixed(1)}%</h3>
          <small>Attack detection · {(qberBin.falsePositiveRate * 100).toFixed(1)}% false positive</small>
        </div>
        <div className="attack-stat">
          <p>5-FEATURE MODEL (BINARY)</p>
          <h3 className="accent-cyan">{(nbBin.detectionRate * 100).toFixed(1)}%</h3>
          <small>Attack detection · {(nbBin.falsePositiveRate * 100).toFixed(1)}% false positive</small>
        </div>
      </div>

      {/* B. Normal vs Attack Telemetry Comparison (Real Dataset Means) */}
      <div className="editorial-panel">
        <div className="results-toolbar">
          <div>
            <span className="tag">SIMULATED DATASET CLASS AVERAGES</span>
            <h3>Why QBER Alone Misses Stealth Attacks</h3>
            <p className="result-description">
              Compare simulated per-class means across all {profile.rows.toLocaleString()} rows. Switch metrics to see
              how PNS, Weak RNG, and Detector Blinding stay near 2% QBER while diverging on other telemetry signals.
            </p>
          </div>
          <div className="results-filters">
            {(Object.keys(METRIC_LABELS) as CompareMetric[]).map(m => (
              <button
                key={m}
                type="button"
                className={`filter-pill ${compareMetric === m ? 'active' : ''}`}
                onClick={() => setCompareMetric(m)}
              >
                {METRIC_LABELS[m].label}
              </button>
            ))}
          </div>
        </div>

        <div className="dataset-bars">
          {CLASS_ORDER.map(cls => {
            const val = classMeans[cls][compareMetric]
            const pct = Math.min(100, Math.max(2, (val / METRIC_LABELS[compareMetric].max) * 100))
            const qberFlagPct = qberBin.perClassFlagRate[cls] * 100
            const nbFlagPct = nbBin.perClassFlagRate[cls] * 100
            return (
              <div className="analytics-bar-row" key={cls}>
                <label>
                  <span>
                    <strong>{THREAT_CATALOG[cls].label}</strong>{' '}
                    <small>(QBER&ge;15% flags {qberFlagPct.toFixed(0)}% · NB flags {nbFlagPct.toFixed(0)}%)</small>
                  </span>
                  <b>{METRIC_LABELS[compareMetric].format(val)}</b>
                </label>
                <div className="analytics-track">
                  <i
                    className={cls === 'normal' ? '' : THREAT_CATALOG[cls].severity === 'stealth' ? 'threshold-bar' : 'over-limit'}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* C. Interactive Held-Out Test Row Explorer */}
      <div className="threat-preset-bar">
        <div className="threat-preset-buttons">
          {CLASS_ORDER.map(cls => (
            <button
              key={cls}
              type="button"
              className={`preset-pill ${selectedClass === cls ? 'active' : ''}`}
              onClick={() => selectClass(cls)}
            >
              {THREAT_CATALOG[cls].shortLabel} ({(metrics.perClass[cls].recall * 100).toFixed(0)}%)
            </button>
          ))}
        </div>

        <div className="row-stepper">
          <button type="button" className="filter-pill" onClick={() => stepRow(-1)}>
            ← Prev Held-Out Row
          </button>
          <span>
            Row {(rowOffset % classSampleRows.length) + 1} / {classSampleRows.length}
          </span>
          <button type="button" className="filter-pill" onClick={() => stepRow(1)}>
            Next Held-Out Row →
          </button>
          {!isRealRow && (
            <button type="button" className="filter-pill active" onClick={() => setCustomInput(null)}>
              Reset to Dataset Row
            </button>
          )}
        </div>
      </div>

      <p className="threat-source-caption">
        {isRealRow ? (
          <>
            Inspecting <strong>actual unseen test row</strong> from <code>{source.file}</code> — True label:{' '}
            <strong>{THREAT_CATALOG[activeRow.label].label}</strong> · Model result:{' '}
            <strong className={isCorrectOnRealRow ? 'accent-cyan' : 'accent-red'}>
              {isCorrectOnRealRow ? 'CORRECT' : 'MISCLASSIFIED (boundary overlap)'}
            </strong>
          </>
        ) : (
          <>Inspecting <strong>custom slider input</strong> (hypothetical sensitivity test, not a dataset row)</>
        )}
      </p>

      <div className="threat-grid">
        <div className="threat-sliders">
          <div className="slider-row">
            <label htmlFor="t-qber">
              <span>QBER (Error Fraction)</span>
              <b>{(activeTelemetry.QBER * 100).toFixed(2)}%</b>
            </label>
            <input
              id="t-qber"
              type="range"
              min={0}
              max={0.4}
              step={0.002}
              value={activeTelemetry.QBER}
              onChange={e => updateSlider('QBER', Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <label htmlFor="t-entropy">
              <span>Measurement Entropy</span>
              <b>{activeTelemetry.Measurement_entropy.toFixed(4)}</b>
            </label>
            <input
              id="t-entropy"
              type="range"
              min={0.75}
              max={1}
              step={0.002}
              value={activeTelemetry.Measurement_entropy}
              onChange={e => updateSlider('Measurement_entropy', Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <label htmlFor="t-signal">
              <span>Signal Detection Rate</span>
              <b>{activeTelemetry.Signal_detection_rate.toFixed(4)}</b>
            </label>
            <input
              id="t-signal"
              type="range"
              min={0.22}
              max={0.68}
              step={0.004}
              value={activeTelemetry.Signal_detection_rate}
              onChange={e => updateSlider('Signal_detection_rate', Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <label htmlFor="t-decoy">
              <span>Decoy Detection Rate</span>
              <b>{activeTelemetry.Decoy_detection_rate.toFixed(4)}</b>
            </label>
            <input
              id="t-decoy"
              type="range"
              min={0.2}
              max={0.68}
              step={0.004}
              value={activeTelemetry.Decoy_detection_rate}
              onChange={e => updateSlider('Decoy_detection_rate', Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <label htmlFor="t-length">
              <span>Sifted Key Length</span>
              <b>{Math.round(activeTelemetry.Sifted_Key_Length)} bits</b>
            </label>
            <input
              id="t-length"
              type="range"
              min={140}
              max={420}
              step={1}
              value={activeTelemetry.Sifted_Key_Length}
              onChange={e => updateSlider('Sifted_Key_Length', Number(e.target.value))}
            />
          </div>

          <p className="educational-note">
            Features used: {model.features.join(', ')}. {profile.leakageNote}
          </p>
        </div>

        <div className={`threat-verdict-card severity-${meta.severity}`}>
          <div className="verdict-top">
            <span className="tag">GAUSSIAN NAIVE BAYES PREDICTION</span>
            <span
              className={`qber-compare-badge ${
                prediction.qberOnlyFlagged
                  ? 'alert'
                  : prediction.predictedClass === 'normal'
                    ? 'clean'
                    : 'missed_by_qber'
              }`}
            >
              {prediction.qberOnlyFlagged
                ? 'QBER >= 15% RULE: FLAGGED'
                : prediction.predictedClass === 'normal'
                  ? 'QBER RULE: CLEAN'
                  : 'QBER >= 15% RULE: MISSED'}
            </span>
          </div>

          <h3>{meta.label}</h3>
          <p className="verdict-confidence">
            Posterior probability: <strong>{prediction.confidence.toFixed(1)}%</strong>{' '}
            <small>(Gaussian NB assumption; not a guarantee)</small>
          </p>
          <p>{meta.summary}</p>

          <div className="verdict-block">
            <strong>Feature evidence for this row</strong>
            <ul>
              {prediction.anomalies.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="verdict-block">
            <strong>Why QBER alone is insufficient</strong>
            <p>{meta.whyQberAloneFails}</p>
          </div>

          <div className="verdict-block">
            <strong>Mitigation</strong>
            <p>{meta.mitigation}</p>
          </div>

          <div className="prob-bars">
            {prediction.probabilities.slice(0, 4).map(p => (
              <div className="analytics-bar-row" key={p.id}>
                <label>
                  <span>{p.label}</span>
                  <b>{p.probability.toFixed(1)}%</b>
                </label>
                <div className="analytics-track">
                  <i className={p.id === 'normal' ? '' : 'over-limit'} style={{ width: `${Math.max(2, p.probability)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* D. Held-Out Confusion Matrix & Limitations */}
      <div className="benchmark-footer">
        <div className="results-toolbar">
          <div>
            <h3>Model Limitations &amp; Held-Out Confusion Matrix</h3>
            <p className="result-description">
              On {model.testRows.toLocaleString()} held-out rows, the model had{' '}
              <strong>{nbBin.fp} false positives</strong> on normal traffic ({(nbBin.falsePositiveRate * 100).toFixed(1)}%)
              and <strong>{nbBin.fn} missed attacks</strong> ({(100 - nbBin.detectionRate * 100).toFixed(1)}%),
              with most multi-class confusion between Wavelength-Dependent Trojan and MITM.
            </p>
          </div>
          <button
            type="button"
            className="secondary-action"
            onClick={() => setShowConfusion(v => !v)}
          >
            {showConfusion ? 'Hide 8×8 Confusion Matrix' : 'Show 8×8 Confusion Matrix'}
          </button>
        </div>

        {showConfusion && (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>True \ Pred</th>
                  {CLASS_ORDER.map(c => (
                    <th key={c}>{THREAT_CATALOG[c].shortLabel}</th>
                  ))}
                  <th>Recall</th>
                </tr>
              </thead>
              <tbody>
                {CLASS_ORDER.map(actual => (
                  <tr key={actual}>
                    <td><strong>{THREAT_CATALOG[actual].shortLabel}</strong></td>
                    {CLASS_ORDER.map(pred => {
                      const n = metrics.confusion[actual][pred]
                      return (
                        <td key={pred} className={actual === pred ? 'matched' : n > 0 ? 'error' : 'discarded'}>
                          {n}
                        </td>
                      )
                    })}
                    <td>{(metrics.perClass[actual].recall * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
