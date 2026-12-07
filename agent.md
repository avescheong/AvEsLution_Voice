# AvESLuTion Voice — AI Agent Playbook & Closed-Loop Offline Guide (`v1.1.0`)

> **Brand Identity Rule**: Always preserve exact casing **`AvESLuTion Voice`** across UI copy, exports, CLI manifests, and documentation.  
> **Drive-First Quick Truth**: This repository is a bilingual (**English & Mandarin Chinese**) closed-loop voiceover studio that runs equally well **headlessly inside an air-gapped Linux cloud VM** (`Python 3.11` + `onnxruntime` + `numpy` + `scipy` + `ffmpeg`, zero Bun/GPU/internet), **on a local workstation** (`F5-TTS v1 Base` zero-shot neural engine + Express/Vite Web UI or `AvESLuTion_Voice.exe`), or **in static browser mode** bridged via `vo_job.json` ↔ `vo_result_pack.zip`.

---

## 1. Architecture Overview (Four Synthesis Paths)

| Engine / Mode | Voices Supported | Script Scope | Runtime Requirements | API Key / Internet? |
| :--- | :--- | :--- | :--- | :--- |
| **Headless Air-Gapped ONNX (`--engine onnx`)** | `OfflineQuentin`, `OfflineFemale`, `OfflineMale`, `ElderMan` (+ Kokoro/Piper mappings) | Unlimited EN & 中文 custom scripts + 30 tags + acoustic SRT + `-16`/`-14 LUFS` mastering | `Python 3.11`, `onnxruntime`, `numpy`, `scipy`, `ffmpeg` + self-hosted weights in `03_Models/` | **No** |
| **Unlimited Local F5-TTS (`--engine f5-tts`)** | All 4 offline voices (with symmetric EN+ZH stems) + **unlimited custom zero-shot WAV clones** | Unlimited EN & 中文 custom scripts + 30 tags + custom `--ref-wav` cloning | Shared Python 3.10–3.12 `F5-TTS v1 Base` in `offline_voices/engine/` (`bun run setup:offline-engine`) | **No** |
| **Bundled Studio Clips (`--engine bundled`)** | All 4 offline voices (`OfflineQuentin`, `OfflineFemale`, `OfflineMale`, `ElderMan`) | **48 pre-mastered `-16 LUFS` WAV clips** + **16 symmetric EN/ZH reference stems** (64 files) + DSP/stitching | Built directly into repo & `AvESLuTion_Voice.exe` (zero extra install) | **No** |
| **Online Cloud Mode (`--engine gemini` / Web UI)** | All **14 built-in voices** + unlimited **Custom Cloned Voice DNA** personas | Any EN or 中文 custom script + Gemini AI Auto-tag + EN ↔ ZH translation | Internet + Gemini key (`GEMINI_API_KEY` or browser `localStorage`) | **Yes** |

---

## 2. Priority Workflow A — Air-Gapped Cloud VM / Google Drive Closed-Loop VO

Whenever an AI agent is pointed at the `AvEsLuTion_Voice_Studio` Google Drive folder or a Linux VM checkout (no Bun, no GPU, no internet):

1. **O(1) Discovery**: Read [`HANDOVER_CURRENT.md`](HANDOVER_CURRENT.md) and [`DRIVE_MANIFEST.json`](DRIVE_MANIFEST.json) first.
2. **Drive Retrieval Rule (Hard 10 MB Per-File Cap — CRITICAL)**:
   - **Never** download any file `> 10 MB` (such as `offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip` at ~21 MB or unsplit `.onnx`/`.bin` binaries) via Google Drive MCP / Drive agent download tools—requests over 10 MB fail with `File too large for download, over limit of 10 MB`.
   - Always pull **`03_Models/*.part_XXX`** (`<= 8 MB` each) + **`03_Models/SHA256SUMS.txt`** + **`03_Models/reassemble_models.py`** for neural ONNX synthesis, OR individual **`< 1 MB` WAVs** from `public/offline-voices/` and `offline_voices/<voice>/`.
3. **Verify & Reassemble `<= 8 MB` Model Chunks (`kokoro-v1.0.int8.onnx` + `voices-v1.0.bin`)**:
   ```bash
   python3 03_Models/reassemble_models.py --models-dir 03_Models
   ```
   - `scripts/vo_onnx_engine.py` also invokes this automatically before inference.
   - To prepare Drive-safe `<= 8 MB` chunks on an internet-connected PC first, run `bun run setup:onnx-models` (or `python3 scripts/prepare_onnx_models.py`), which downloads `kokoro-v1.0.int8.onnx` (~88 MB -> ~11 chunks) + `voices-v1.0.bin` (~27 MB -> ~4 chunks), deletes unsplit `> 8 MB` originals, and runs a `--engine onnx --strict-neural` smoke test.
4. **Render a Complete Broadcast-Mastered Voiceover Episode**:
   ```bash
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --engine auto \
     --lufs -16 \
     --out-dir 02_Outputs/episode_01/ \
     --pack-zip
   ```
   - Use `--lufs -14` for YouTube / documentary video voiceovers (`000_Video_Workflow` / `aigeek-documentary` Stage 3.5); `-16` is default for podcasts/audiobooks.
   - Add `--auto-tag natural` to apply deterministic EN/ZH 30-tag direction automatically.
   - Pass `--ref-wav 01_Inputs/my_voice.wav --ref-text "Exact spoken transcript"` for 100% offline zero-shot voice cloning on F5-TTS hosts.
   - Add `--strict-neural` to fail explicitly if neither `f5-tts` nor `03_Models/*.onnx` is installed.
5. **Deliverables Produced in `02_Outputs/<episode>/`**:
   - `seg_01.wav`, `seg_02.wav`, ... — 24 kHz mono prosody-shaped per-segment WAVs
   - `master_vo.wav` — 24 kHz 16-bit mono WAV mastered with EQ/compression + true ITU-R BS.1770 `loudnorm`
   - `master_vo.mp3` — 192 kbps MP3
   - `master_vo.srt` — Acoustically aligned (RMS onset/offset locked), tag-free subtitles
   - `cues.json` — Full machine-readable timing, speaker, engine, and mastering manifest
   - `vo_result_pack.zip` — Windows-safe (`0x20`) archive ready for 1-click **Import Result Pack** in the browser UI.

---

## 3. Priority Workflow B — Local Workstation Unlimited F5-TTS Engine (`offline_voices/engine/`)

For Windows or Linux developer workstations with internet access during setup (and optional NVIDIA CUDA GPU):

### Phase 1 — Preflight Checks
- Confirm **Bun** (`1.4+`) and compatible **Python (`3.10`, `3.11` [Recommended], or `3.12`)** (avoid Python 3.13+ and the Windows Store stub).
- Ensure ≥8 GB free disk space for CUDA (`~5.7 GB venv + ~1.34 GB hf_cache`) or ≥3 GB for CPU-only.
- **Guardrail**: Never run `bun run setup:offline-engine` inside air-gapped cloud VMs; use **Workflow A** (`scripts/vo_cli.py` + `03_Models/`) instead.

### Phase 2 — 1-Command Automated Build
Run from the repository root:
```bash
bun install
bun run setup:offline-engine
```
Optional runtime overrides:
- `AVESLUTION_OFFLINE_VOICES_DIR`: Point to an external `offline_voices` folder.
- `AVESLUTION_ARTHUR_PYTHON`: Point to a prebuilt F5-TTS Python executable.
- `AVESLUTION_HF_CACHE`: Point to a pre-cached Hugging Face `hub/` directory.

---

## 4. Mandatory Verification Gates (Run Before Declaring Done)

1. **Python CLI & DSP Unit + Smoke Test Gate** (runs anywhere with Python 3.11 + FFmpeg):
   ```bash
   python3 -m unittest scripts/vo_cli_test.py
   ```
2. **TypeScript Lint & Unit Test Gate** (when Bun/Node is available):
   ```bash
   bun run lint
   bun test
   ```
3. **Local F5-TTS Readiness Gate** (only on workstations with `offline_voices/engine/`):
   ```bash
   bun run setup:arthur-offline
   ```
   Confirm `getAvailableOfflineVoices()` advertises all 4 voices: `["OfflineQuentin", "OfflineFemale", "OfflineMale", "ElderMan"]`.
4. **Browser End-to-End Check**: Verify Studio Offline Mode, Auto-tag, **Export VO Job (`vo_job.json`)**, **Import Result Pack (`vo_result_pack.zip`)**, and zero console/page errors.

---

## 5. Troubleshooting Reference

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| No `bun` or `torch` in cloud VM | Standard air-gapped Linux VM baseline | Use `python3 scripts/vo_cli.py` (`onnxruntime` + `numpy` + `scipy` + `ffmpeg`) instead of Bun/Express. |
| `--engine onnx` falls back to `bundled` | No `.onnx` checkpoint placed in `03_Models/` yet | Run `bun run setup:onnx-models` on an internet-connected PC to create `<= 8 MB` chunks (`kokoro-v1.0.int8.onnx.part_*` + `voices-v1.0.bin.part_*` + `SHA256SUMS.txt`), upload to Drive `03_Models/`, and run `python3 03_Models/reassemble_models.py`. |
| `File too large for download, over limit of 10 MB` | Attempted to pull `> 10 MB` archive (e.g., `AvESLuTion-Voice-Offline-Voices-All.zip` or unsplit `.onnx`) via Drive MCP | Never download `> 10 MB` files via Drive MCP; pull `03_Models/*.part_XXX` (`<= 8 MB` each) + `SHA256SUMS.txt` or individual `< 1 MB` WAVs from `public/offline-voices/`. |
| `Python 3.10–3.12 was not found` on Windows | Microsoft Store stub or Python 3.13+ | Install Python **3.11.x** from python.org with `py` launcher, then re-run `bun run setup:offline-engine`. |
| `getaddrinfo ENOTFOUND generativelanguage.googleapis.com` | Attempted cloud-only voice/translation offline | Switch to **Offline Studio** or run `scripts/vo_cli.py --engine auto` locally. |
| Custom cloned voice falls back to Gemini persona | Local F5-TTS engine not installed or no reference WAV | Add `referenceTranscript` in Voice Cloner Lab and either install `offline_voices/engine/` locally OR click **Export VO Job** to render via `scripts/vo_cli.py`! |

---

## 6. Repository Structure & Sacred Invariants

- **Sacred Invariants (DO NOT BREAK)**:
  - Brand casing: **`AvESLuTion Voice`**.
  - IndexedDB database name: **`sonora_studio_db`** (`src/utils/projectStore.ts`).
  - Gemini model IDs: `gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-4-hydrogen`.
  - Single 30-tag source of truth: [`shared/expression_tags.json`](shared/expression_tags.json) (consumed by both `src/utils/expressionTags.ts` and `scripts/vo_dsp.py`).
  - Windows-safe ZIP external attributes: Always write `0x20` (`FILE_ATTRIBUTE_ARCHIVE`) in `src/utils/zipBuilder.ts`, `scripts/package-release.ts`, and `scripts/vo_cli.py`.
  - Keep `"src/server/standalone.ts"` in `tsconfig.json` `"exclude"`.
  - Never commit `offline_voices/engine/`, `releases/`, `dist/`, `src/generated/`, `*.exe`, or heavy `.onnx` binary weights into Git (host ONNX weights in Google Drive `03_Models/`).
