# AvESLuTion Voice v1.1.2 — Text to Audio Studio

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected projects.

**AvESLuTion Voice** (`v1.1.2`) is a bilingual (**English & Mandarin Chinese**) text-to-audio, zero-shot voice cloning, multi-voice dialogue, headless Python CLI, and broadcast audio mastering studio. It combines a **Two-Tier Voice Engine** (**Tier 1 Primary**: Studio Neural Audio Ingest `--engine ingest` & local GPU/MPS/CPU F5-TTS; **Tier 2 Fallback**: upgraded air-gapped Kokoro-82M FP16/INT8 ONNX with stressed CMUdict/Pinyin dictionary G2P), **14 built-in voices** (**64 cataloged offline voice assets**), **portable Windows & macOS releases with a built-in 1-click PyTorch + F5-TTS auto-installer**, a **Closed-Loop Google Drive VO Bridge**, an **Instant Voice Cloner Lab**, a **shared 30-tag Human Performance spec**, real-time **Broadcast Mastering DSP + ITU-R BS.1770 LUFS normalization**, and local IndexedDB project persistence.

---

## What's New in `v1.1.2` (Two-Tier Voice Engine, Dictionary G2P & Portable Win/Mac Auto-Installer)

- **Portable Windows & macOS Releases + 1-Click PyTorch & F5-TTS Auto-Installer**: GitHub Releases now ships ready-to-run portable ZIPs for **Windows (`win-x64`)**, **macOS Apple Silicon (`macos-arm64`)**, and **macOS Intel (`macos-x64`)**. Each bundle packs the compiled binary with a built-in `--install-engine` command and double-click launcher (**`Install-Offline-Engine.bat`** on Windows / **`Install-Offline-Engine.command`** on macOS) that automatically detects/installs Python 3.11, creates an isolated `offline_voices/engine/venv/`, installs PyTorch (**NVIDIA CUDA 12.4** / **Apple Silicon MPS GPU** / **CPU**) + `f5-tts==1.2.0`, and caches `F5TTS_v1_Base` weights locally—with **zero Bun or Node.js required**!
- **Tier 1 Primary Studio Audio Ingest (`--engine ingest` / `--ingest-dir`)**: Drop raw per-turn Studio WAV/MP3 takes (from Gemini native Studio TTS or a local F5-TTS workstation) into `01_Inputs/` via per-turn `audioFile` or `--ingest-dir <folder>` to run AvESLuTion Voice's full finishing pipeline (`>150 ms` silence trim, expression pauses, multi-speaker stitching, acoustic RMS SRT, true `-16`/`-14 LUFS` `studio` mastering, `cues.json`, and `<10 MB` `vo_result_pack.zip`).
- **Tier 2 Air-Gapped ONNX Real Dictionary G2P & FP16 Support**: Upgraded `scripts/vo_onnx_engine.py` + `scripts/prepare_onnx_models.py` to build and load compact gzipped pure-Python G2P dictionaries (`03_Models/cmudict_ipa.json.gz` ~125k English words with `ˈ`/`ˌ` stress marks + `03_Models/zh_pinyin_ipa.json.gz` Mandarin IPA, `<3 MB` combined) plus `--variant fp16` (`kokoro-v1.0.fp16.onnx`, auto-prioritized over `int8`/`fp32`) while keeping every Drive chunk `<= 8 MB`.
- **180s+ `< 10 MB` Drive Result Pack & Browser Web Audio MP3 Import**: Added `--pack-mp3-only` (and automatic switch when full WAV+MP3 `vo_result_pack.zip` exceeds `9.5 MB`) so 3-minute+ episodes stay `~4 MB` under Drive's 10 MB limit, and upgraded Web UI **Import Result Pack** to seamlessly decode `master_vo.mp3` via `AudioContext.decodeAudioData`.
- **Tight Pacing Silence Trimming (`trim_chunk_silence`)**: Trims excessive leading/trailing silence (`> 150 ms`) from every synthesized and ingested chunk before inserting explicit `pauseAfterMs`.

---

## Online Interactive Demo (GitHub Pages)

Preview the browser UI at:
👉 **https://avescheong.github.io/AvEsLution_Voice/**

> [!IMPORTANT]
> **Demo & Closed-Loop Bridge:** Because GitHub Pages is static-only with no local Python/GPU backend, offline synthesis in the hosted web demo uses the **48 pre-recorded studio sample clips** or browser speech. For unlimited offline custom scripts, either:
> 1. Click **Export VO Job (`vo_job.json`)** in the web UI, drop it into your Google Drive `01_Inputs/` folder, render via `python3 scripts/vo_cli.py`, and click **Import Result Pack (`vo_result_pack.zip`)** back into the browser; OR
> 2. Download the desktop release from [GitHub Releases](https://github.com/avescheong/AvEsLution_Voice/releases/latest) or run locally from source (`bun run setup:offline-engine`).

- **Optional Cloud Voices (BYOK)**: Open **Settings → Gemini Speech & Translation Engine** and paste your own [Google AI Studio](https://aistudio.google.com/apikey) key to test Gemini cloud voices, AI Director Auto-Tag, and EN ↔ ZH translation directly from the browser. Your key stays strictly in your browser's `localStorage`.
- **Explore More Products (Eco Hub)**: Visit [AvESLuTion Eco Hub](https://avescheong.github.io/GitHub_Aves_Cheong/) to browse other tools and apps.

---

## Key Features

### 1. Headless Closed-Loop Python CLI (`scripts/vo_cli.py`) & Air-Gapped ONNX Runtime
- **Zero Bun / Zero GPU / Zero Internet Required**: Point any AI agent or batch script directly at a Google Drive folder or local repo checkout:
  ```bash
  python3 scripts/vo_cli.py \
    --input 01_Inputs/sample_job.json \
    --engine auto \
    --lufs -16 \
    --out-dir 02_Outputs/episode_01/ \
    --pack-zip
  ```
- **Automatic Engine Selection (`--engine auto`)**:
  1. **`f5-tts`** — Local CUDA/CPU `offline_voices/engine/` (unlimited custom EN/ZH + zero-shot voice cloning).
  2. **`onnx`** — Air-gapped CPU `03_Models/` (`Kokoro-82M` / `Piper VITS` via `onnxruntime` + `numpy` + pure-Python EN/ZH G2P).
  3. **`gemini`** — Gemini Cloud TTS REST (only when `GEMINI_API_KEY` + internet are present).
  4. **`bundled`** — 48 pre-mastered studio clips (pass `--strict-neural` to require a neural engine).
- **Complete Broadcast Deliverables**: Emits `seg_01.wav`, ..., `master_vo.wav` (24 kHz 16-bit mono, ITU-R BS.1770 mastered to `-16` or `-14 LUFS`), `master_vo.mp3` (192 kbps), acoustically aligned tag-free `master_vo.srt`, `cues.json`, and `vo_result_pack.zip`.

### 2. Single Narrator Studio, Dedicated Offline/Online Modes & 14 Built-In EN/ZH Voices
- **14 Built-In Voices (+ Unlimited Custom Cloned Voices)**:
  - **4 Bundled Bilingual Offline Studio Voices** (48 pre-mastered `-16 LUFS` 24 kHz mono WAV clips + **16 symmetric EN/ZH reference stem & transcript files** = **64 cataloged files**):
    - **Quentin (`OfflineQuentin`)** — Offline Neural Narrator & Educator · Warm Baritone (`offline_voices/quentin/`).
    - **Clara (`OfflineFemale`)** — Remastered Offline Female · Warm, Articulate, Silky Midrange (`offline_voices/clara/`).
    - **Miles (`OfflineMale`)** — Offline Male · Bright, Lively, Clear Resonance (`offline_voices/miles/`).
    - **Arthur (`ElderMan`)** — Old Man · Aged Baritone & Seasoned Gravitas (`offline_voices/arthur/`).
  - **5 Adult Voices**: `Kore`, `Puck`, `Charon`, `Fenrir`, `Zephyr`.
  - **1 Additional Senior Voice**: `Eleanor` (`ElderWoman` · Aged Alto).
  - **2 Teen Voices**: `Lucas` (Teenager Male), `Chloe` (Teenager Female).
  - **2 Child Voices**: `Leo` (Male Child), `Mia` (Female Child).
- **Dedicated Offline Studio vs Online Cloud Mode**: Switch cleanly at the top of **Studio** between **Offline Studio** (emerald — 4 offline voices + 30-tag offline Auto-tag) and **Online Cloud** (blue — full 14-voice cast, Gemini AI Auto-tag, and EN ↔ ZH translation).
- **6 Narrator Styles**: `Documentary`, `Conversational`, `News Anchor`, `Storyteller`, `Calm & Meditative`, and `Commercial`, plus custom delivery notes.
- **Smart Script Tools**: Tag-aware word/duration estimator, EN ↔ ZH translation with Undo, language mismatch detection, and automatic chapter splitting for scripts >3,500 chars.

### 3. Shared 30 Human Performance Auto-Tags (`shared/expression_tags.json`)
- **Single Source of Truth for Web UI + Python CLI**: All 30 tags across *Tone & Emotion (13)*, *Human Reactions (10)*, and *Pacing & Pauses (7)* are defined once in [`shared/expression_tags.json`](shared/expression_tags.json) and consumed by both `src/utils/expressionTags.ts` and `scripts/vo_dsp.py`.
- **Online + Offline Auto-Tagging**: Automatically inserts director beats at `Subtle`, `Natural`, or `Expressive` intensity with 1-click Undo, synchronized inline highlighting, and automatic timeout/error fallback to the local deterministic 30-tag engine.

### 4. Instant Voice Cloner Lab (Cloud DNA + 100% Offline Zero-Shot)
- Upload `.mp3`/`.wav`/`.m4a`/`.ogg`/`.webm`, record from mic, or 1-click load **Quentin Reference (EN / 中文)**.
- Extracts real acoustic Voice DNA (`F0 Hz`, warmth/clarity balance, vocal register, mastering match) AND stores an optional **Reference Transcript** so custom cloned voices synthesize **100% offline** via local F5-TTS or embed directly inside exported `vo_job.json` manifests.

### 5. Multi-Voice Dialogue, Clip Stitcher, Waveform Deck & Broadcast Mastering DSP
- **Multi-Voice Dialogue & Offline Clip Stitcher**: Compose `[VoiceName]: Line` EN/ZH dialogue scripts or merge saved clips offline with custom silence gaps, 24 kHz resampling, cosine cross-fades, and peak normalization.
- **Broadcast Mastering DSP, WSOLA Speed/Pitch & Exports**: 4 mastering presets (**Natural Studio**, **Podcast Warmth**, **Broadcast Crisp**, **Raw Unprocessed**), `0.50x–2.00x` speed & `±6 st` pitch DSP, A/B take compare, synchronized teleprompter, and MP3/WAV/SRT export.
- **Workspace Settings & Brand Kit**: Configure & verify your Gemini API key, download offline voice packs, export/import Closed-Loop Drive VO jobs/packs, customize 6 accent palettes and 4 font pairings, and download custom-colored SVG/PNG **AvESLuTion Voice** logos.

---

## Quick Start

### Option A: Portable Windows & macOS Releases + 1-Click Auto-Installer (Recommended for End Users — Zero Bun Required!)
1. Download the portable ZIP for your OS from [GitHub Releases](https://github.com/avescheong/AvEsLution_Voice/releases/latest):
   - **Windows (x64)**: `AvESLuTion-Voice-v1.1.2-win-x64.zip`
   - **macOS Apple Silicon (M1/M2/M3/M4)**: `AvESLuTion-Voice-v1.1.2-macos-arm64.zip`
   - **macOS Intel**: `AvESLuTion-Voice-v1.1.2-macos-x64.zip`
2. Extract the ZIP folder anywhere on your computer.
3. **One-Time Unlimited Local Neural Engine Setup**: Double-click **`Install-Offline-Engine.bat`** (Windows) or **`Install-Offline-Engine.command`** (macOS) — it runs the bundled binary's `--install-engine --auto-python` command to automatically install Python 3.11 (via `winget`/`brew` if missing), create an isolated `offline_voices/engine/venv/`, install PyTorch (**NVIDIA CUDA 12.4** / **Apple MPS GPU** / **CPU**) + `f5-tts==1.2.0`, and pre-cache `F5TTS_v1_Base` + `vocos` weights locally.
4. **Launch the Studio**: Double-click **`AvESLuTion_Voice.exe`** (Windows) or **`Start-AvESLuTion-Voice.command`** (macOS) to open the Studio at `http://localhost:3000` and generate unlimited offline voiceovers!

### Option B: Headless Python 3.11 CLI (Tier 1 Studio Ingest & Tier 2 Air-Gapped ONNX)
```bash
# Tier 1 (Primary — Best Quality): Ingest raw Studio WAV/MP3 takes + full finishing pipeline:
python3 scripts/vo_cli.py \
  --input 01_Inputs/sample_job.json \
  --ingest-dir 01_Inputs/takes/ \
  --engine ingest \
  --lufs -16 \
  --out-dir 02_Outputs/episode_01/ \
  --pack-zip

# Tier 2 (Fallback — Air-Gapped ONNX): One-time prep on a connected PC (Kokoro FP16/INT8 + CMUdict/Pinyin G2P dicts, <=8 MB chunks):
python3 scripts/prepare_onnx_models.py --variant fp16
# (or `bun run setup:onnx-models` for INT8)

# Render headlessly on any air-gapped Linux VM (auto-compacts >9.5 MB packs to mp3-only <10 MB):
python3 scripts/vo_cli.py \
  --input 01_Inputs/sample_job.json \
  --engine auto \
  --lufs -16 \
  --out-dir 02_Outputs/sample_run/ \
  --pack-zip
```

### Option C: Web Studio & Unlimited Local F5-TTS from Source (Developers)
**Prerequisites**: [Bun](https://bun.sh/) (`1.4+`) + Python `3.10–3.12`
```bash
bun install
bun run setup:offline-engine   # Installs isolated PyTorch (CUDA/MPS/CPU) + F5-TTS + weights
bun run dev                    # Open http://localhost:3000
```

### Option D: Build Portable Windows / macOS Executables Locally
```bash
bun run build:exe              # Windows AvESLuTion_Voice.exe
bun run build:mac:arm64        # macOS Apple Silicon AvESLuTion_Voice
bun run build:mac:x64          # macOS Intel AvESLuTion_Voice
bun run package:release        # Full Windows portable release ZIP + offline packs + SHA256SUMS
bun run package:release:mac    # Full macOS portable release ZIP + offline packs + SHA256SUMS
```

---

## Downloading Everything from GitHub & Google Drive

All source code, **all 48 pre-mastered WAV clips**, and **all 16 symmetric EN/ZH reference stems** (**64 files**) are tracked directly in Git:

1. **Automated Cross-Platform GitHub Releases**: Every push to `main` (or `v*` tag / manual workflow dispatch) runs TypeScript + Python tests, builds **Windows (`win-x64`)**, **macOS Apple Silicon (`macos-arm64`)**, and **macOS Intel (`macos-x64`)** portable bundles (each with the 1-click PyTorch + F5-TTS auto-installer), packages all 5 offline voice ZIPs, and publishes `SHA256SUMS.txt`.
2. **Direct 1-Click Offline Voices ZIP (Right Inside GitHub)**:
   - 👉 **[`offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip`](offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip)** — complete 64-file pack (48 broadcast-mastered `-16 LUFS` WAV clips + 16 symmetric EN/ZH reference stems & transcripts + `manifest.json`).
3. **In-App Downloads**: Open **Settings → Permanent Offline Voice Assets** to download **All Offline Voices (.zip)**, individual packs (**Quentin**, **Clara**, **Miles**, **Arthur**), or **`manifest.json`**.

---

## Available Scripts & Tests

| Command | Description |
| :--- | :--- |
| `bun run setup:onnx-models` | 1-command Kokoro-82M + `voices-v1.0.bin` + CMUdict/Pinyin G2P dicts, `<= 8 MB` Drive chunking & `--strict-neural` smoke test (`--variant fp16` supported) |
| `python3 scripts/vo_cli.py --input 01_Inputs/sample_job.json --engine auto --out-dir 02_Outputs/run/ --pack-zip` | Headless Python 3.11 Two-Tier closed-loop voiceover CLI (`--engine ingest`, `--ingest-dir`, `--pack-mp3-only`) |
| `python3 -m unittest scripts/vo_cli_test.py` | Run Python CLI, Tier 1 ingest, silence trim, dictionary G2P, Kokoro ONNX, LUFS & `<10 MB` pack tests |
| `python3 03_Models/reassemble_models.py` | Verify & reassemble split `<= 8 MB` `.part_XXX` ONNX weights & voice archives in `03_Models/` |
| `bun run dev` | Start Express API + Vite dev middleware on `http://localhost:3000` |
| `bun run build` | Build production frontend assets into `dist/` |
| `bun run start` | Serve production `dist/` and Express API (`NODE_ENV=production`) |
| `bun run build:exe` / `bun run build:mac` | Compile standalone Windows (`AvESLuTion_Voice.exe`) or macOS (`AvESLuTion_Voice`) binary with built-in `--install-engine` |
| `bun run package:release` / `bun run package:release:mac` | Package Windows or macOS portable ZIP (including 1-click auto-installer scripts & `arthur_f5_worker.py`) + `SHA256SUMS.txt` |
| `bun run package:offline-voices` | Refresh `public/offline-voices/manifest.json` (64 files) and rebuild ZIP packs |
| `bun run setup:offline-engine` | 1-command local install of PyTorch (CUDA/MPS/CPU) + F5-TTS + weights into `offline_voices/engine/` |
| `bun run setup:arthur-offline` | Verify local `offline_voices/engine/` and stem installation |
| `bun test` | Run TypeScript unit tests (`src/utils/*.test.ts`, `src/server/*.test.ts`) |
| `bun run lint` | Run TypeScript type-checking (`tsc --noEmit`) |

---

## Project Structure

```text
AvEsLution_Voice/
├── LICENSE                             # MIT License
├── HANDOVER_CURRENT.md                 # Closed-loop Drive/VM handover & O(1) quickstart
├── DRIVE_MANIFEST.json                 # O(1) machine-readable Drive folder, CLI & stem manifest
├── agent.md                            # Drive-first AI agent playbook & local F5-TTS runbook
├── requirements.txt                    # Pinned Python 3.11 ONNX/DSP runtime dependencies
├── shared/
│   └── expression_tags.json            # Single source of truth for all 30 Human Performance Tags (TS + Python)
├── 01_Inputs/                          # Closed-loop Drive inputs (sample_job.json + custom stems)
├── 02_Outputs/                         # Rendered episodes (master_vo.wav/.mp3/.srt, cues.json, vo_result_pack.zip)
├── 03_Models/                          # Self-hosted CPU ONNX weights + reassemble_models.py + SHA256SUMS.txt
├── 99_Archive/                         # Superseded takes & legacy assets
├── public/
│   └── offline-voices/                 # 48 pre-mastered EN/ZH WAV clips + manifest.json (64 total cataloged files)
├── offline_voices/
│   ├── README.md                       # Symmetric stems & offline engine guide
│   ├── AvESLuTion-Voice-Offline-Voices-All.zip  # 64-file complete offline voice pack
│   ├── quentin/                        # EN & ZH reference WAVs + transcripts (4 files)
│   ├── clara/                          # EN & ZH reference WAVs + transcripts (4 files)
│   ├── miles/                          # EN & ZH reference WAVs + transcripts (4 files)
│   ├── arthur/                         # EN & ZH reference WAVs + transcripts (4 files)
│   └── engine/                         # (Local only, gitignored) Shared F5-TTS venv/ + hf_cache/
├── scripts/
│   ├── vo_cli.py                       # Standalone Python 3.11 headless voiceover CLI
│   ├── vo_dsp.py                       # Shared-tag Python DSP, acoustic SRT aligner & ITU-R BS.1770 LUFS mastering
│   ├── vo_onnx_engine.py               # Air-gapped CPU ONNX TTS backend (Kokoro-82M v1.0 / Piper VITS) + pure-Python G2P
│   ├── prepare_onnx_models.py          # 1-command Kokoro-82M INT8 download, <=8 MB Drive chunking & --strict-neural test
│   ├── vo_cli_test.py                  # Python unittest suite for CLI, DSP, G2P, ONNX schema, SRT & 8 MB reassembly
│   ├── arthur_f5_worker.py             # Persistent warm CUDA/CPU F5-TTS worker for all 4 voices + zero-shot clones
│   ├── build-exe.ts                    # Compiles standalone AvESLuTion_Voice.exe
│   ├── package-offline-voices.ts       # Refreshes manifest.json (64 files) & builds offline ZIP packs
│   ├── package-release.ts              # Builds Windows-safe release bundle & SHA256SUMS.txt
│   └── setup-offline-engine.ts         # 1-command installer for local offline_voices/engine/
└── src/
    ├── App.tsx                         # Root state, Drive VO Bridge handlers & offline zero-shot clone routing
    ├── server/                         # Express API, offline voice packs & local F5-TTS bridge
    ├── components/                     # StudioView, SettingsView (Drive VO Bridge), VoiceClonerModal, etc.
    ├── types/audio.ts                  # 14 built-in voices, styles, sample scripts & types
    └── utils/                          # driveJobBridge.ts, expressionTags.ts, zipBuilder.ts (0x20 + reader), etc.
```

---

## License

**AvESLuTion Voice** is released under the **[MIT License](LICENSE)**.
