import { useEffect, useRef, useState } from 'react'
import type { SimulationResult } from './bb84'

const COLAB_NOTEBOOK_URL =
  'https://colab.research.google.com/github/vaanshtri26/learath-pps/blob/main/Q-SHIELD_Colab_Notebook.ipynb'

const FETCH_TIMEOUT_MS = 12000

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

function sanitizeBridgeBaseUrl(raw: string): { ok: true; baseUrl: string } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return {
      ok: false,
      error: 'Paste the https://...trycloudflare.com URL printed by the Colab notebook first.'
    }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return {
      ok: false,
      error: 'Invalid URL format. Enter a full https:// tunnel URL (or http://localhost for local testing).'
    }
  }
  const isHttps = parsed.protocol === 'https:'
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  if (!isHttps && !isLocalHttp) {
    return {
      ok: false,
      error: 'Only https:// URLs (or http://localhost / http://127.0.0.1) are permitted for the Colab bridge.'
    }
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '')
  return { ok: true, baseUrl: `${parsed.origin}${cleanPath}` }
}

function isValidHealthResponse(data: unknown): data is HealthResponse {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  return (
    typeof d.status === 'string' &&
    typeof d.runtime === 'string' &&
    typeof d.dataset_rows === 'number' &&
    Number.isFinite(d.dataset_rows) &&
    typeof d.gnb_accuracy === 'number' &&
    Number.isFinite(d.gnb_accuracy) &&
    typeof d.rf_accuracy === 'number' &&
    Number.isFinite(d.rf_accuracy)
  )
}

function isValidTop3(arr: unknown): arr is Array<{ label: string; prob: number }> {
  if (!Array.isArray(arr)) return false
  return arr.every(
    item =>
      item &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).label === 'string' &&
      typeof (item as Record<string, unknown>).prob === 'number' &&
      Number.isFinite((item as Record<string, unknown>).prob)
  )
}

function isValidPredictResponse(data: unknown): data is PredictResponse {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  return (
    typeof d.gnb_prediction === 'string' &&
    typeof d.gnb_confidence === 'number' &&
    Number.isFinite(d.gnb_confidence) &&
    typeof d.rf_prediction === 'string' &&
    typeof d.rf_confidence === 'number' &&
    Number.isFinite(d.rf_confidence) &&
    (d.gnb_top3 === undefined || isValidTop3(d.gnb_top3)) &&
    (d.rf_top3 === undefined || isValidTop3(d.rf_top3))
  )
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

  const activeControllersRef = useRef<Set<AbortController>>(new Set())
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    const controllers = activeControllersRef.current
    return () => {
      mountedRef.current = false
      controllers.forEach(c => c.abort())
      controllers.clear()
    }
  }, [])

  const fetchWithTimeout = async (url: string, init: RequestInit): Promise<Response> => {
    const controller = new AbortController()
    activeControllersRef.current.add(controller)
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    try {
      return await fetch(url, { ...init, signal: controller.signal })
    } finally {
      window.clearTimeout(timer)
      activeControllersRef.current.delete(controller)
    }
  }

  const saveUrl = (val: string) => {
    setEndpoint(val)
    try {
      window.localStorage.setItem('qshield-colab-url', val)
    } catch {
      // ignore storage errors
    }
  }

  const testConnection = async () => {
    const validated = sanitizeBridgeBaseUrl(endpoint)
    if (!validated.ok) {
      setStatus('error')
      setErrorMsg(validated.error)
      return
    }
    setStatus('testing')
    setErrorMsg(null)
    const t0 = performance.now()
    try {
      const res = await fetchWithTimeout(`${validated.baseUrl}/health`, { method: 'GET' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const rawData: unknown = await res.json()
      if (!isValidHealthResponse(rawData)) {
        throw new Error('Unexpected /health JSON payload from bridge endpoint')
      }
      if (!mountedRef.current) return
      setHealth(rawData)
      setLatencyMs(Math.round(performance.now() - t0))
      setStatus('connected')
    } catch (err) {
      if (!mountedRef.current) return
      setStatus('error')
      setHealth(null)
      const isAbort = err instanceof DOMException && err.name === 'AbortError'
      setErrorMsg(
        isAbort
          ? `Colab bridge timed out after ${FETCH_TIMEOUT_MS / 1000}s. Verify the tunnel cell is running.`
          : err instanceof Error
            ? `Could not reach Colab runtime (${err.message}). Make sure Cell 3 in Google Colab is running.`
            : 'Could not reach Colab runtime.'
      )
    }
  }

  const sendCurrentRunToColab = async () => {
    const validated = sanitizeBridgeBaseUrl(endpoint)
    if (!validated.ok) {
      setStatus('error')
      setErrorMsg(validated.error)
      return
    }
    setSending(true)
    setErrorMsg(null)
    const t0 = performance.now()

    // Map live BB84 simulation metrics to the 9 QKD telemetry columns expected by the Colab ML model
    const qberRatio = result.qber / 100
    const siftedLen = result.siftedKey.length
    const entropy = result.measurementEntropy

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
      const res = await fetchWithTimeout(`${validated.baseUrl}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const rawData: unknown = await res.json()
      if (!isValidPredictResponse(rawData)) {
        throw new Error('Unexpected /predict JSON payload from bridge endpoint')
      }
      if (!mountedRef.current) return
      setPrediction({
        ...rawData,
        gnb_top3: rawData.gnb_top3 ?? [],
        rf_top3: rawData.rf_top3 ?? []
      })
      setLatencyMs(Math.round(performance.now() - t0))
      setStatus('connected')
    } catch (err) {
      if (!mountedRef.current) return
      setStatus('error')
      const isAbort = err instanceof DOMException && err.name === 'AbortError'
      setErrorMsg(
        isAbort
          ? `Colab inference timed out after ${FETCH_TIMEOUT_MS / 1000}s. Verify the tunnel cell is still active.`
          : err instanceof Error
            ? `Colab inference failed (${err.message}). Verify the tunnel cell is still active.`
            : 'Colab inference failed.'
      )
    } finally {
      if (mountedRef.current) {
        setSending(false)
      }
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
