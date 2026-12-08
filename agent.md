# AvESLuTion Voice v1.1.2 — AI Agent Playbook & Closed-Loop Offline Guide

> **Brand Identity Rule**: Always preserve exact casing **`AvESLuTion Voice`** across UI copy, exports, CLI manifests, and documentation.  
> **Two-Tier Architecture**:
> - **Tier 1 (Primary — Best Broadcast Quality)**: `--engine ingest` (Studio Neural Audio Ingest from Gemini Studio TTS or local F5-TTS takes) and `--engine f5-tts` (local CUDA/MPS/CPU workstation).
> - **Tier 2 (Fallback — Upgraded Air-Gapped ONNX)**: `--engine onnx` (Kokoro-82M FP16/INT8 + stressed CMUdict/Pinyin gzipped G2P dictionaries in `03_Models/`) whenever Tier 1 is unavailable.

---

## 1. Architecture Overview (Two-Tier Voice Engine + Portable Releases)

| Tier / Engine | Voices Supported | Script Scope | Runtime Requirements | API Key / Internet? |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1 Primary — Studio Ingest (`--engine ingest`)** | Any multi-speaker cast (Gemini native Studio TTS or F5-TTS WAV/MP3 takes in `01_Inputs/`) | Unlimited EN & 中文 takes → silence trim (`>150 ms`), pauses, multi-speaker stitch, acoustic RMS SRT, `-16`/`-14 LUFS` `studio` mastering, `<10 MB` ZIP | `Python 3.11` + `ffmpeg` (zero Bun/GPU/internet needed for finishing) | **No** (for CLI finishing) |
| **Tier 1 Primary — Local F5-TTS (`--engine f5-tts`)** | All 4 offline voices (symmetric EN+ZH stems) + **unlimited custom zero-shot WAV clones** | Unlimited EN & 中文 custom scripts + 30 tags + custom `--ref-wav` cloning | `offline_voices/engine/` (1-click via `Install-Offline-Engine.bat` on Windows, `Install-Offline-Engine.command` on macOS Apple MPS/CPU, or `bun run setup:offline-engine`) | **No** |
| **Tier 2 Fallback — Air-Gapped ONNX (`--engine onnx`)** | `OfflineQuentin`, `OfflineFemale`, `OfflineMale`, `ElderMan` (+ Kokoro/Piper mappings) | Unlimited EN & 中文 custom scripts with stressed dictionary G2P (`cmudict_ipa.json.gz` + `zh_pinyin_ipa.json.gz`) + FP16/INT8 Kokoro | `Python 3.11`, `onnxruntime`, `numpy`, `scipy`, `ffmpeg` + `03_Models/` | **No** |
| **Bundled Clips (`--engine bundled`) / Cloud (`--engine gemini`)** | 4 bundled offline voices (48 clips + 16 stems) or 14 Gemini Cloud voices | Studio previews, quick smoke tests, or BYOK browser cloud mode | Built-in / `GEMINI_API_KEY` | No / Yes |

---

## 2. Priority Workflow A — Air-Gapped Cloud VM / Google Drive Closed-Loop VO

Whenever an AI agent is pointed at the `AvEsLuTion_Voice_Studio` Google Drive folder or a Linux VM checkout (no Bun, no GPU, no internet):

1. **O(1) Discovery**: Read [`HANDOVER_CURRENT.md`](HANDOVER_CURRENT.md) and [`DRIVE_MANIFEST.json`](DRIVE_MANIFEST.json) first.
2. **Drive Transfer Rules (Hard 10 MB Per-File Cap — CRITICAL)**:
   - **Never** download any file `> 10 MB` via Google Drive MCP / Drive agent download tools.
   - Pull **`03_Models/*.part_XXX`** (`<= 8 MB` each) + **`03_Models/cmudict_ipa.json.gz`** + **`03_Models/zh_pinyin_ipa.json.gz`** + **`03_Models/SHA256SUMS.txt`** + **`03_Models/reassemble_models.py`**.
   - On 3-minute+ episodes, `vo_cli.py --pack-zip` automatically compacts `vo_result_pack.zip` to **`mp3-only`** (`~4 MB`, omitting `master_vo.wav`) whenever the full ZIP exceeds `9.5 MB` (or force via `--pack-mp3-only`). Browser **Import Result Pack** decodes `master_vo.mp3` via Web Audio `decodeAudioData`.
3. **Render with Tier 1 Primary (`--engine ingest`) — Recommended When Studio Takes Are Available**:
   ```bash
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --ingest-dir 01_Inputs/takes/ \
     --engine ingest \
     --lufs -16 \
     --out-dir 02_Outputs/episode_01/ \
     --pack-zip
   ```
   - Or supply `"audioFile": "turn_01.wav"` directly inside each turn of `vo_job.json` (`--engine auto` selects `ingest` automatically).
4. **Render with Tier 2 Fallback (`--engine onnx` / `--engine auto`)**:
   ```bash
   python3 03_Models/reassemble_models.py --models-dir 03_Models
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --engine auto \
     --lufs -16 \
     --out-dir 02_Outputs/episode_01/ \
     --pack-zip
   ```
   - Use `--lufs -14` for YouTube / documentary video voiceovers; `-16` is default for podcasts/audiobooks; mastering defaults to `studio`.
   - To prepare `03_Models/` on an internet-connected PC first, run `python3 scripts/prepare_onnx_models.py --variant fp16` (or `bun run setup:onnx-models` for INT8), which also builds `cmudict_ipa.json.gz` & `zh_pinyin_ipa.json.gz`.
5. **Deliverables Produced in `02_Outputs/<episode>/`**:
   - `seg_01.wav`, `seg_02.wav`, ... — 24 kHz mono silence-trimmed (`>150 ms` edges trimmed) & prosody-shaped per-segment WAVs
   - `master_vo.wav` — 24 kHz 16-bit mono WAV mastered with `studio` EQ/compression + true ITU-R BS.1770 `loudnorm`
   - `master_vo.mp3` — 192 kbps MP3
   - `master_vo.srt` — Acoustically aligned (RMS onset/offset locked), tag-free subtitles
   - `cues.json` — Full machine-readable timing, speaker, engine tier, and mastering manifest
   - `vo_result_pack.zip` — Windows-safe (`0x20`) `< 10 MB` archive ready for 1-click **Import Result Pack** in the browser UI.

---

## 3. Priority Workflow B — Local Workstation & Portable Win/Mac F5-TTS Engine (`offline_voices/engine/`)

For **Windows**, **macOS (Apple Silicon MPS GPU & Intel)**, or **Linux** workstations:

### Portable Release Users (Zero Bun / Zero Node Required)
1. Download `AvESLuTion-Voice-v1.1.2-win-x64.zip` (Windows), `macos-arm64.zip` (Apple Silicon), or `macos-x64.zip` (macOS Intel) from GitHub Releases and unzip.
2. Double-click **`Install-Offline-Engine.bat`** (Windows) or **`Install-Offline-Engine.command`** (macOS) — invokes the compiled binary's built-in `--install-engine --auto-python` command to auto-detect/install Python 3.11, create `offline_voices/engine/venv/`, install PyTorch (`CUDA 12.4` / `Apple MPS` / `CPU`) + `f5-tts==1.2.0`, and cache `F5TTS_v1_Base` + `vocos` weights locally.
3. Double-click `AvESLuTion_Voice.exe` (Windows) or `Start-AvESLuTion-Voice.command` (macOS) for unlimited offline custom voiceover!

### Source Developers (Bun + Python 3.10–3.12)
- Ensure ≥8 GB free disk space for CUDA (`~5.7 GB venv + ~1.34 GB hf_cache`) or ≥3 GB for macOS MPS/CPU.
- **Guardrail**: Never run `bun run setup:offline-engine` inside air-gapped cloud VMs; use **Workflow A** (`scripts/vo_cli.py`) instead.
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
