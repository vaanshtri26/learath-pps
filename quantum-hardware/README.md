# Q-SHIELD — Real IBM Quantum Hardware Validation (BB84)

This folder contains the real-hardware BB84 quantum circuit experiment for **Q-SHIELD**, built with **Qiskit** and executed on an **IBM Quantum processor** using `qiskit-ibm-runtime` (`SamplerV2` in job mode).

## Plain-Language Explanation for Judges

- **What this proves:** In the BB84 protocol, Alice encodes each bit (`0` or `1`) in one of two bases (`Z` or `X`), and Bob measures in a chosen basis. When Alice and Bob pick the same basis and nobody eavesdrops, Bob should recover Alice's bit (`0%` ideal error). If an eavesdropper (**Eve**) intercepts the qubit, measures it in a random basis, and resends it, quantum mechanics guarantees that Eve disturbs the state half the time she guesses the wrong basis — raising the **Quantum Bit Error Rate (QBER)** to **25% ideal** (well above the 11% BB84 abort threshold).
- **Superconducting qubits, not photons:** This experiment runs on a **real IBM Quantum superconducting processor** (transmon qubits cooled to ~15 mK), **not** an optical fiber link. **No photons are transmitted.** Instead, it directly verifies the underlying quantum mechanics of BB84 — state preparation, basis rotation, and mid-circuit measurement disturbance by Eve — on live physical quantum hardware.
- **Repeated test circuits, not a secret key:** All 24 deterministic `(Alice bit, Alice basis, [Eve basis], Bob basis)` combinations (8 without Eve + 16 with Eve) are run for 1,024 shots each in a single hardware job to measure statistically rigorous QBERs and standard errors. Repeating fixed test circuits validates the physics and eavesdropper detectability; it does **not** produce a secret cryptographic key.
- **Why hardware QBER differs from ideal (0% and 25%):** Real quantum processors experience readout assignment error, single-qubit gate infidelity, $T_1/T_2$ relaxation and dephasing, and extra noise during Eve's mid-circuit measurement. We report the raw, unfiltered hardware numbers alongside their standard errors and explain the physical error budget.

## Files

- [`bb84_ibm_hardware.ipynb`](./bb84_ibm_hardware.ipynb) — End-to-end Qiskit notebook designed to run on a Google Colab kernel inside Antigravity.
- `results.json` — Complete JSON audit record (backend, physical qubit, job ID, UTC timestamps, shots, raw counts for all 24 circuits, and QBER summary), saved here after the real IBM Quantum job completes.

## How to Run

1. Open `quantum-hardware/bb84_ibm_hardware.ipynb` in Antigravity and select a **Google Colab** kernel (sign in to Google when prompted).
2. Run **Steps 1–6** to install dependencies, build and verify the 24 circuits, authenticate to IBM Quantum (`channel="ibm_quantum_platform"` via `getpass()`), pick the least-busy operational real backend with mid-circuit measurement support, select its lowest-readout-error qubit, and inspect the logical & transpiled circuit diagrams.
3. Confirm the backend, physical qubit, diagrams, and shot count (`24 × 1,024 = 24,576` total shots), then run **Step 7** and type `yes` to submit the single `SamplerV2` job.
4. Run **Steps 8–11** to retrieve the real hardware results, generate the QBER bar chart, and copy the printed JSON into `quantum-hardware/results.json`.
