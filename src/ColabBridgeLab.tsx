import { useState } from 'react'
import type { SimulationResult } from './bb84'

const COLAB_NOTEBOOK_URL =
  'https://colab.research.google.com/github/vaanshtri26/learath-pps/blob/main/Q-SHIELD_Colab_Notebook.ipynb'

interface HealthResponse {
  status: string
  runtime: string
  dataset_rows: number
  gnb_accuracy: number
  rf_accuracy: number
}

interface PredictResponse {
  gnb_prediction: string
  gnb_confidence: number
  gnb_top3: Array<{ label: string; prob: number }>
  rf_prediction: string
  rf_confidence: number
  rf_top3: Array<{ label: string; prob: number }>
}

export default function ColabBridgeLab({ result }: { result: SimulationResult }) {
  const [endpoint, setEndpoint] = useState(() => {
    try {
      return window.localStorage.getItem('qshield-colab-url') ?? ''
    } catch {
      return ''
    }
  })
  const [status, setStatus] = useState<'idle' | 'testing' | 'connected' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [prediction, setPrediction] = useState<PredictResponse | null>(null)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [sending, setSending] = useState(false)

  const cleanBaseUrl = endpoint.trim().replace(/\/+$/, '')

  const saveUrl = (val: string) => {
    setEndpoint(val)
    try {
      window.localStorage.setItem('qshield-colab-url', val)
    } catch {
      // ignore storage errors
    }
  }

  const testConnection = async () => {
    if (!cleanBaseUrl) {
      setStatus('error')
      setErrorMsg('Paste the https://...trycloudflare.com URL printed by the Colab notebook first.')
      return
    }
    setStatus('testing')
    setErrorMsg(null)
    const t0 = performance.now()
    try {
      const res = await fetch(`${cleanBaseUrl}/health`, { method: 'GET' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as HealthResponse
      setHealth(data)
      setLatencyMs(Math.round(performance.now() - t0))
      setStatus('connected')
    } catch (err) {
      setStatus('error')
      setHealth(null)
      setErrorMsg(
        err instanceof Error
          ? `Could not reach Colab runtime (${err.message}). Make sure Cell 3 in Google Colab is running.`
          : 'Could not reach Colab runtime.'
      )
    }
  }

  const sendCurrentRunToColab = async () => {
    if (!cleanBaseUrl) {
      setStatus('error')
      setErrorMsg('Enter your Google Colab tunnel URL before sending telemetry.')
      return
    }
    setSending(true)
    setErrorMsg(null)
    const t0 = performance.now()

    // Map live BB84 simulation metrics to the 9 QKD telemetry columns expected by the Colab ML model
    const qberRatio = result.qber / 100
    const siftedLen = Math.max(1, result.siftedKey.length)
    const ones = result.siftedKey.filter(b => b === 1).length
    const p1 = ones / siftedLen
    const p0 = 1 - p1
    const entropy =
      p1 > 0 && p0 > 0 ? -(p1 * Math.log2(p1) + p0 * Math.log2(p0)) : 0

    const payload = {
      Sifted_Key_Length: siftedLen,
      QBER: qberRatio,
      Measurement_entropy: Number(entropy.toFixed(6)),
      Signal_detection_rate: result.signalDetectionRate,
      Decoy_detection_rate: Number((result.signalDetectionRate * 0.92).toFixed(4)),
      Avg_Photon_time: 0.068,
      Whole_key_time: Number((siftedLen * 0.24).toFixed(3)),
      Arrival_var: 0.0004,
      Arrival_dev: 0.02
    }

    try {
      const res = await fetch(`${cleanBaseUrl}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as PredictResponse
      setPrediction(data)
      setLatencyMs(Math.round(performance.now() - t0))
      setStatus('connected')
    } catch (err) {
      setStatus('error')
      setErrorMsg(
        err instanceof Error
          ? `Colab inference failed (${err.message}). Verify the tunnel cell is still active.`
          : 'Colab inference failed.'
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="panel">
      <p className="qsl-eyebrow">GOOGLE COLAB // LIVE PYTHON ML BRIDGE</p>
      <h3 style={{ margin: '0 0 8px' }}>Connect Q-SHIELD to Google Colab</h3>
      <p className="qsl-muted">
        Run the companion Python notebook in Google Colab to verify BB84 physics, train Gaussian Naive Bayes
        and Random Forest classifiers on the 8,000-row dataset, and connect live to this web interface via a
        free <code>trycloudflare.com</code> tunnel.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
        <a
          href={COLAB_NOTEBOOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="qsl-btn-primary"
          style={{ textDecoration: 'none' }}
        >
          OPEN NOTEBOOK IN GOOGLE COLAB ↗
        </a>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '14px' }}>
        <input
          type="text"
          value={endpoint}
          onChange={e => saveUrl(e.target.value)}
          placeholder="https://your-tunnel-id.trycloudflare.com"
          aria-label="Google Colab bridge URL"
          style={{ flex: '1 1 320px' }}
        />
        <button type="button" onClick={testConnection} disabled={status === 'testing'}>
          {status === 'testing' ? 'TESTING...' : 'TEST CONNECTION'}
        </button>
        <button
          type="button"
          className="primary"
          onClick={sendCurrentRunToColab}
          disabled={sending}
        >
          {sending ? 'SENDING...' : `CLASSIFY RUN #${result.runId} IN COLAB`}
        </button>
      </div>

      {errorMsg && (
        <div className="qsl-stale-banner" role="alert" style={{ marginBottom: '12px' }}>
          {errorMsg}
        </div>
      )}

      {health && (
        <div className="qsl-shot-summary" style={{ marginBottom: '12px' }}>
          <span>STATUS: CONNECTED ({health.runtime})</span>
          <span>DATASET: {health.dataset_rows.toLocaleString()} ROWS</span>
          <span>GNB ACC: {(health.gnb_accuracy * 100).toFixed(2)}%</span>
          <span>RF ACC: {(health.rf_accuracy * 100).toFixed(2)}%</span>
          {latencyMs !== null && <span>LATENCY: {latencyMs}ms</span>}
        </div>
      )}

      {prediction && (
        <div className="qsl-inspect-steps">
          <div>
            <span>COLAB GAUSSIAN NB PREDICTION</span>
            <strong>
              {prediction.gnb_prediction} ({(prediction.gnb_confidence * 100).toFixed(1)}%)
            </strong>
          </div>
          <div>
            <span>COLAB RANDOM FOREST PREDICTION</span>
            <strong>
              {prediction.rf_prediction} ({(prediction.rf_confidence * 100).toFixed(1)}%)
            </strong>
          </div>
        </div>
      )}
    </div>
  )
}
