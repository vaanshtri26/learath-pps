# Q-SHIELD — Final Test Report (`FINAL_TEST_REPORT.md`)

**Date:** 14 December 2026  
**Workspace:** `c:\Users\vaans\OneDrive\Desktop\Q SHEILD`  
**Git Checkpoint:** `2399444` (local checkpoint created before 40-minute build; no remote push performed)

---

## 1. Automated CLI & Build Verification

| Check | Command | Exit Code | Observed Result |
|---|---|---:|---|
| **Dataset Pipeline** | `node scripts/build-dataset.mjs` | `0` | Parsed `qkd_dataset_randomized.csv`: `8,000` rows, `8` classes × `1,000`, `0` missing, `0` invalid, `0` duplicates. Stratified 80/20 split (seed `20261214`): Train `6,400` / Test `1,600`. Held-out 8-class Gaussian NB accuracy = **`96.69%`** (`1,547/1,600`). Binary attack detection: NB **`99.3%`** (`2.5%` FPR) vs. QBER≥15% rule **`57.0%`** (`0.0%` FPR). |
| **BB84 & Live Module Tests** | `npm.cmd test` (`verify-bb84.mjs` + `test-qshield.mjs`) | `0` | `verify-bb84.mjs`: Eve-off `0.00%`, Eve-on `24.85%`. `test-qshield.mjs`: 2D/3D polarization match (`H/V/D/A`), genuine detection rate, sample-bit exclusion invariant, Monte Carlo 60-trial convergence, Cascade parity EC + leaked-bit tracking, Web Crypto **AES-GCM** round-trip + 1-bit key-mismatch rejection, CSV-to-JSON cross-check (`8,000` rows), and `96.5%` (`193/200`) accuracy on un-cherry-picked held-out `sampleRows`. |
| **ESLint** | `npm.cmd run lint` | `0` | **0 errors, 0 warnings**. |
| **Production Build** | `npm.cmd run build` (`tsc -b && vite build`) | `0` | `584 modules transformed` in `339ms`. Main JS: **`347.54 kB`** (`100.25 kB` gzip). Lazy `QuantumScene3D` chunk: `1,079.23 kB` (`298.21 kB` gzip). CSS: `37.44 kB` (`8.18 kB` gzip). |

---

## 2. Local Automated Mobile (`375×812`) & WebGL QA (Chrome CDP)

Executed locally via Node.js Chrome DevTools Protocol against headless Google Chrome (`--headless=new --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`) with explicit mobile device emulation (`Emulation.setDeviceMetricsOverride`: `width: 375`, `height: 812`, `deviceScaleFactor: 2`, `mobile: true`) serving the production build at `http://127.0.0.1:4173/`.

**Console & Runtime Status:** **`0` console errors**, **`0` uncaught page exceptions**, `1` non-fatal warning.  
**Overall Automated Interactive Suite:** **`14 / 14 PASS`** (including `PHOSPHOR // CHARCOAL` Dark Mode & `PAPER // STONE` Light Mode live toggle + `qa_cyber_dark_1440.png`, `qa_cyber_light_1440.png`, and `qa_375x812.png` visual verification).

| # | Interactive Check | Result | Observed Evidence |
|---:|---|---|---|
| 1 | Mobile `375×812` Overview zero horizontal overflow | **PASS** | `scrollWidth=375`, `innerWidth=375` |
| 2 | `PhotonCore` 2D canvas renders on load | **PASS** | Canvas width > 0; hero headline rendered cleanly |
| 3 | Overview Guided Tour & `PhotonCore` `V (+1)` interactive toggle | **PASS** | `tourOpen=true`, header updated to `POLARIZATION CORE · |V⟩ BASIS + · 90°` |
| 4 | `BB84 Simulation` (Eve OFF) run | **PASS** | `QBER=0.0%`, `tableRows=12`, `scrollWidth=375/375` |
| 5 | `Eve` toggle preserves prior results & shows stale banner | **PASS** | `staleBanner=true`, `stillHasTable=true` |
| 6 | `BB84 Simulation` (Eve ON) re-run | **PASS** | `QBER=15.6%`, `staleCleared=true` |
| 7 | `3D Network` WebGL canvas initializes without fallback error | **PASS** | `hasCanvas=true`, `hasWebGLContext=true`, `hasFallbackError=false`, `scrollWidth=375/375` |
| 8 | `3D Network` Initialize & Eve controls visible without fullscreen | **PASS** | `initVisible=true`, `eveVisible=true` |
| 9 | `Photon Inspector` auto-selects `#1` and updates immediately on change | **PASS** | `initial="Photon #1"`, `after="Photon #2"` |
| 10 | `Threat Intelligence` shows real dataset & 8×8 confusion matrix | **PASS** | `8,000` rows, `96.69%` accuracy, `matrixRows=8`, `scrollWidth=375/375` |
| 11 | `Key Extraction` Cascade + Web Crypto AES-GCM live verification | **PASS** | `cascadePasses=3`, `aesVerified=true`, `scrollWidth=375/375` |
| 12 | `Monte Carlo` 100-trial histogram updates cleanly | **PASS** | `5` QBER distribution buckets rendered |
| 13 | Zero console errors & zero uncaught page exceptions | **PASS** | `errors=0`, `exceptions=0`, `warnings=1` |

### Verified Viewport Screenshots
- **`375×812` Mobile Overview (`qa_375x812.png`):** Visually verified — zero horizontal overflow, full-width stacked CTAs, crisp readable typography, `PhotonCore` framed cleanly.
- **`375×812` Mobile 3D Network (`qa_3d_375x812.png`):** Visually verified — `RE-RUN BB84`, `EVE: ON`, `RESET VIEW`, and `FULLSCREEN` controls all visible and cleanly stacked without fullscreen.
- **`768×1024` Tablet (`qa_768x1024_v2.png`), `1024×768` Laptop (`qa_1024x768.png`), `1440×900` Desktop (`qa_1440x900_v2.png`):** Visually verified cleanly rendered with zero clipping.

---

## 3. MP4 Reference Video Visual Verification

- **Source:** User-uploaded `Screen_Recording_2026-12-14_142538.mp4` (`28.03s`, `508×634`).
- **Extraction:** Extracted **29 PNG frames** (1 fps, `0s`–`28s`) locally via headless Chrome `<video>` + `<canvas>` into temporary `qa_frames/`, inspected key frames (`frame_001.png`, `frame_008.png`, `frame_016.png`, `frame_024.png`), and deleted `qa_frames/` cleanly afterward (`QA_FRAMES_EXISTS=False`).
- **Visual Fidelity Check vs. Q-SHIELD:**
  - *Reference warm-ivory monochrome panel (`frame_001.png`):* Adapted cleanly into Q-SHIELD's warm-ivory 4-step beginner story band (`story-ivory-band`) with crisp ink contrast and structured step cards.
  - *Reference dark burgundy/espresso core display (`frame_008.png`, `frame_016.png`, `frame_024.png`):* Adapted cleanly into Q-SHIELD's framed `PhotonCore` particle polarization rosette (corner brackets, fine diagnostic grid, monospaced header, particle cloud that aligns to real BB84 angles) and burgundy diagnostic proof panel (`story-diagnostic-band`), while preserving Q-SHIELD's navy/cyan/violet/crimson semantic color roles and readable body text.
