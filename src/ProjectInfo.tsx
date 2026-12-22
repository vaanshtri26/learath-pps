import { QKD_MODEL_DATA } from './threatClassifier'

const architecture = [
  {
    number: '01',
    title: 'Quantum State Preparation',
    description:
      'Alice generates random bits (using JS or Web Crypto randomness) and encodes them into rectilinear (+) or diagonal (×) photon polarization states.'
  },
  {
    number: '02',
    title: 'Quantum Channel & Attack Models',
    description:
      'Photons traverse a configurable channel supporting fiber noise, Intercept-Resend (MITM), Photon Number Splitting (PNS), Weak RNG bias, and Detector Blinding.'
  },
  {
    number: '03',
    title: 'Measurement & Basis Sifting',
    description:
      'Bob measures in independent random bases, retains matching-basis positions, and publicly sacrifices a 25% check sample to estimate QBER.'
  },
  {
    number: '04',
    title: 'Cascade Error Correction & Privacy Amplification',
    description:
      'Remaining private bits undergo multi-pass block parity reconciliation (tracking leaked parity bits) and Toeplitz compression before message encryption.'
  },
  {
    number: '05',
    title: 'Multi-Feature Threat Classification',
    description:
      'A client-side Gaussian Naive Bayes classifier trained on the simulated 8,000-row Kaggle QKD dataset catches stealthy low-QBER attacks via entropy and detection-rate telemetry.'
  }
]

export default function ProjectInfo() {
  return (
    <section className="project-info">
      <div className="section-heading">
        <span className="eyebrow">SYSTEM DOCUMENTATION</span>
        <h2>Inside Q-SHIELD</h2>
        <p>
          An interactive educational platform simulating BB84 quantum key distribution,
          post-processing, and multi-vector QKD threat detection.
        </p>
      </div>

      <div className="architecture-list">
        {architecture.map(item => (
          <div className="architecture-card" key={item.number}>
            <span className="architecture-number">{item.number}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="technology-panel">
        <h3>Technology Stack</h3>
        <div className="technology-tags">
          <span>React 19</span>
          <span>TypeScript</span>
          <span>Vite</span>
          <span>Three.js &amp; React Three Fiber</span>
          <span>Web Crypto API</span>
          <span>Gaussian Naive Bayes (Simulated Kaggle QKD Dataset)</span>
        </div>
      </div>

      <div className="limitations-panel">
        <h3>Scientific Scope &amp; Limitations</h3>
        <ul>
          <li>
            Q-SHIELD is an educational software simulator, not physical single-photon optical hardware.
          </li>
          <li>
            Cascade error correction and Toeplitz compression illustrate leakage accounting and key shrinking;
            production QKD also requires authenticated classical channels (Wegman-Carter MAC) and finite-key proofs.
          </li>
          <li>
            The 8-class Gaussian Naive Bayes threat classifier evaluates 5 statistical telemetry features learned from
            the supplied simulated {QKD_MODEL_DATA.profile.rows.toLocaleString()}-row Kaggle dataset (<code>{QKD_MODEL_DATA.source.file}</code>) with{' '}
            {(QKD_MODEL_DATA.metrics.accuracy * 100).toFixed(2)}% held-out test accuracy on {QKD_MODEL_DATA.model.testRows.toLocaleString()} unseen rows.
          </li>
        </ul>
      </div>
    </section>
  )
}
