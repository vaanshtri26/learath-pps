# Q-SHIELD — Final Test Report (`FINAL_TEST_REPORT.md`)

**Date:** 22 December 2026  
**Workspace:** `c:\Users\vaans\OneDrive\Desktop\Q SHEILD`  
**Architecture:** 9-Chapter Continuous Editorial Narrative (`Chapter 00`–`Chapter 08`, Deep Oxblood `#12080a` + Warm Ivory `#ebe4d8`, `OXBLOOD // DARK` & `PAPER // LIGHT` dual-theme)

---

## 1. Automated CLI & Build Verification

| Check | Command | Exit Code | Observed Result |
|---|---|---:|---|
| **Dataset Pipeline** | `node scripts/build-dataset.mjs` | `0` | Parsed `qkd_dataset_randomized.csv`: `8,000` rows, `8` classes × `1,000`, `0` missing, `0` invalid, `0` duplicates. Stratified 80/20 split (seed `20261214`): Train `6,400` / Test `1,600`. Held-out 8-class Gaussian NB accuracy = **`96.69%`** (`1,547/1,600`). Binary attack detection: NB **`99.3%`** (`2.5%` FPR) vs. QBER≥15% rule **`57.0%`** (`0.0%` FPR). |
| **BB84 & Live Module Tests** | `npm.cmd test` (`verify-bb84.mjs` + `test-qshield.mjs`) | `0` | `verify-bb84.mjs`: Eve-off `0.00%`, Eve-on `25.78%`. `test-qshield.mjs`: 2D/3D polarization match (`H/V/D/A`), deterministic seed reproducibility (`seed: 2026`), genuine detection rate, sample-bit exclusion invariant, Monte Carlo 60-trial convergence, Cascade parity EC + leaked-bit tracking, Web Crypto **AES-GCM** round-trip + 1-bit key-mismatch rejection, CSV-to-JSON cross-check (`8,000` rows), and `96.5%` (`193/200`) accuracy on un-cherry-picked held-out `sampleRows`. |
| **ESLint** | `npm.cmd run lint` | `0` | **0 errors, 0 warnings**. |
| **Production Build** | `npm.cmd run build` (`tsc -b && vite build`) | `0` | `584 modules transformed` in `458ms`. Main JS: **`346.45 kB`** (`101.61 kB` gzip). Lazy `QuantumScene3D` chunk: `1,079.53 kB` (`298.33 kB` gzip). CSS: `35.56 kB` (`7.13 kB` gzip). |

---

## 2. Local Automated Narrative (`1440×900` + `375×812`) & WebGL QA (Chrome CDP)

Executed locally via Node.js Chrome DevTools Protocol against headless Google Chrome (`--headless=new --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`) serving the production build at `http://127.0.0.1:4173/`.

**Console & Runtime Status:** **`0` console errors**, **`0` uncaught page exceptions**, `1` non-fatal warning.  
**Overall Automated Interactive Suite:** **`10 / 10 PASS`** across desktop (`1440×900` dark & light) and true mobile (`375×812`, `deviceScaleFactor: 2`, `mobile: true`).

| # | Interactive Check | Result | Observed Evidence |
|---:|---|---|---|
| 1 | All 9 narrative chapters (`#ch-00`–`#ch-08`) & sticky pills rendered | **PASS** | `chapters=9`, `pills=9` |
| 2 | Chapter 00 Hero & `PhotonCore` rendered cleanly at `1440×900` | **PASS** | `h1="Trust the channel. Question the signal."`, `scrollWidth=1425/1440` |
| 3 | Chapter 04 WebGL 3D BB84 canvas initializes without fallback error | **PASS** | `hasCanvas=true`, `hasWebGL=true`, `hasFallback=false`, `hasControls=true` |
| 4 | Chapter 04 Eve toggle, stale banner, simulation & Photon Inspector `#2` sync | **PASS** | `stale=true`, `cleared=true`, `rows=12`, `title="Photon #2"` |
| 5 | Chapter 05 Threat Telemetry real dataset & 8×8 confusion matrix | **PASS** | `8,000` rows, `96.69%` accuracy, `matrixRows=8` |
| 6 | Chapter 06 Monte Carlo 100-trial histogram runs cleanly | **PASS** | `buckets=5` |
| 7 | Chapter 07 Cascade + Web Crypto AES-GCM live verification | **PASS** | `cascadePasses=3`, `aesVerified=true` |
| 8 | Dual-Theme toggle switches cleanly to `PAPER // LIGHT` mode | **PASS** | `dataset.theme="light"` |
| 9 | Mobile `375×812` zero horizontal overflow across all 9 chapters | **PASS** | `scrollWidth=375`, `innerWidth=375` |
| 10 | Zero console errors & zero uncaught page exceptions | **PASS** | `errors=0`, `exceptions=0`, `warnings=1` |

### Verified Viewport Screenshots
- **`qa_narrative_dark_1440.png`:** Chapter 00 Deep Oxblood hero + `PhotonCore` diagnostic frame + sticky chapter nav verified.
- **`qa_narrative_ch04_1440.png`:** Chapter 04 Interactive 3D Laboratory + Reproducibility/Noise/Mode controls + Live Context panel verified.
- **`qa_narrative_light_1440.png`:** `PAPER // LIGHT` dual-theme contrast & Chapter 01 Dual-Channel diagram verified.
- **`qa_narrative_mobile_375.png`:** True `375×812` mobile viewport verified with zero horizontal overflow (`375/375`).

---

## 3. MP4 Reference Video Visual Verification

- **Source:** User-uploaded `Screen_Recording_2026-12-14_142538.mp4` (`28.03s`, `508×634`).
- **Extraction:** Extracted **29 PNG frames** (1 fps, `0s`–`28s`) locally via headless Chrome `<video>` + `<canvas>` into temporary `qa_frames/`, inspected key frames (`frame_001.png`, `frame_008.png`, `frame_016.png`, `frame_024.png`), and deleted `qa_frames/` cleanly afterward (`QA_FRAMES_EXISTS=False`).
- **Visual Fidelity Check vs. Q-SHIELD:**
  - *Reference warm-ivory monochrome panel (`frame_001.png`):* Adapted cleanly into Q-SHIELD's warm-ivory 4-step beginner story band (`story-ivory-band`) with crisp ink contrast and structured step cards.
  - *Reference dark burgundy/espresso core display (`frame_008.png`, `frame_016.png`, `frame_024.png`):* Adapted cleanly into Q-SHIELD's framed `PhotonCore` particle polarization rosette (corner brackets, fine diagnostic grid, monospaced header, particle cloud that aligns to real BB84 angles) and burgundy diagnostic proof panel (`story-diagnostic-band`), while preserving Q-SHIELD's navy/cyan/violet/crimson semantic color roles and readable body text.
