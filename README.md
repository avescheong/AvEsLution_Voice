# AvESLuTion Voice — Text to Audio Studio (`v1.1.0`)

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected projects.

**AvESLuTion Voice** (`v1.1.0`) is a bilingual (**English & Mandarin Chinese**) text-to-audio, zero-shot voice cloning, multi-voice dialogue, headless Python CLI, and broadcast audio mastering studio. It combines **14 built-in voices** (including **4 bundled offline studio voices** with **48 pre-mastered WAVs** + **16 symmetric EN/ZH reference stems** = **64 cataloged files**), a **standalone air-gapped Python 3.11 CLI** (`scripts/vo_cli.py`) supporting **ONNX CPU (`Kokoro-82M` / `Piper VITS`)** and **local F5-TTS**, a **Closed-Loop Google Drive VO Bridge**, an **Instant Voice Cloner Lab**, a **shared 30-tag Human Performance spec** (`shared/expression_tags.json`), real-time **Broadcast Vocal Mastering DSP + ITU-R BS.1770 LUFS normalization**, and local IndexedDB project persistence.

---

## What's New in `v1.1.0` (Closed-Loop Drive & Headless Air-Gapped Edition)

- **Headless Agent-Callable Python 3.11 CLI (`scripts/vo_cli.py`)**: Verified live inside an air-gapped Gemini Linux VM (`Python 3.11` + `onnxruntime` + `numpy` + `scipy` + `ffmpeg`, zero Bun/PyTorch/internet). Emits per-segment WAVs, `master_vo.wav` (true `-16.1 LUFS` / `-0.9 dBTP` broadcast mastering or `-14 LUFS` video preset), `master_vo.mp3` (192 kbps), acoustically aligned tag-free `master_vo.srt`, `cues.json`, and 1-click importable `vo_result_pack.zip`.
- **Air-Gapped CPU ONNX TTS Backend (`scripts/vo_onnx_engine.py`) & 1-Command Model Prep (`bun run setup:onnx-models`)**: Runs **Kokoro-82M v1.0 INT8** (`kokoro-v1.0.int8.onnx` + `voices-v1.0.bin` `.npz` archive) or **Piper VITS** checkpoints from `03_Models/` with a **pure-Python EN/ZH G2P phonemizer** (complete Kokoro v1.0 IPA vocab, zero `espeak-ng`, `int64 [1, N]` `tokens`/`input_ids`, token-length-indexed `float32 [1, 256]` `style`, `float32 [1]` `speed`, and 24 kHz `float32` audio). `scripts/prepare_onnx_models.py` downloads, splits both weights & voice archives into Drive-safe **`<= 8 MB`** `.part_XXX` chunks (safely under the **10 MB per-file Google Drive agent download limit**), removes unsplit `> 8 MB` originals, and runs a `--engine onnx --strict-neural` smoke test.
- **Closed-Loop Google Drive Contract & Zero-Key Web UI Bridge**: Standardized `01_Inputs/`, `02_Outputs/`, `03_Models/` (`reassemble_models.py` with `--chunk-mb 8` default & `> 9.5 MB` warning), `99_Archive/`, `HANDOVER_CURRENT.md`, and `DRIVE_MANIFEST.json`, paired with 1-click **Export VO Job (`vo_job.json`)** (`-16 LUFS` Podcast / `-14 LUFS` Video toggle) and **Import Result Pack (`.zip` / `.json` / `.wav`)** inside **Studio** and **Settings**.
- **Symmetric EN + ZH Stems & 100% Offline Zero-Shot Cloning**: All 4 offline voices (**Quentin**, **Clara**, **Miles**, and **Arthur**) ship with complete EN + ZH studio reference stems and exact transcripts (**64 cataloged files**, every individual WAV `< 1 MB` for Drive retrieval). Custom uploaded/recorded WAVs + optional transcripts from **Instant Voice Cloner Lab** route directly into offline F5-TTS synthesis and embed into exported `vo_job.json` manifests.
- **Shared 30-Tag Spec, Acoustic SRT Alignment & True LUFS Mastering**: Extracted `shared/expression_tags.json` consumed by both TypeScript (`src/utils/expressionTags.ts`) and Python (`scripts/vo_dsp.py`), added RMS speech-onset detection for acoustically locked `.srt`/`cues.json`, added FFmpeg ITU-R BS.1770 `loudnorm` (`-16` / `-14 LUFS`), fixed Windows-safe `0x20` ZIP external file attributes across all packagers, and added root `requirements.txt`.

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

### Option A: Headless Python 3.11 CLI & Air-Gapped ONNX Setup (Cloud VM / Agent / Batch)
```bash
# 1. On an internet-connected PC (one-time): download Kokoro-82M INT8 + voices-v1.0.bin,
#    split into Drive-safe <=8 MB chunks in 03_Models/, and verify with --strict-neural:
bun run setup:onnx-models
# (or directly: python3 scripts/prepare_onnx_models.py)

# 2. On any air-gapped Linux VM (Python 3.11 + onnxruntime + numpy + scipy + ffmpeg):
pip install -r requirements.txt

# 3. Render a complete broadcast-mastered episode + vo_result_pack.zip
#    (auto-reassembles 03_Models/*.part_XXX with SHA-256 verification before inference):
python3 scripts/vo_cli.py \
  --input 01_Inputs/sample_job.json \
  --engine auto \
  --lufs -16 \
  --out-dir 02_Outputs/sample_run/ \
  --pack-zip
```
> **Google Drive 10 MB Download Rule:** When pulling assets from Google Drive via an AI agent tool, never download files `> 10 MB` (such as `AvESLuTion-Voice-Offline-Voices-All.zip`). Pull `03_Models/*.part_XXX` (`<= 8 MB` each) + `SHA256SUMS.txt` or individual `< 1 MB` WAVs from `public/offline-voices/`.

### Option B: Web Studio from Source (Development & Local Server)
**Prerequisites**: [Bun](https://bun.sh/) (`1.4+`)
```powershell
bun install
bun run dev
# Open http://localhost:3000
```

### Option C: Unlimited Local GPU/CPU Neural Engine (`offline_voices/engine/`)
```powershell
bun run setup:offline-engine
bun run setup:arthur-offline
```

### Option D: Standalone Windows Executable (`AvESLuTion_Voice.exe`)
```powershell
bun run build:exe
```
Double-click `AvESLuTion_Voice.exe` anywhere on Windows (keep `offline_voices/` next to the `.exe` to unlock unlimited custom-script F5-TTS offline).

---

## Downloading Everything from GitHub & Google Drive

All source code, **all 48 pre-mastered WAV clips**, and **all 16 symmetric EN/ZH reference stems** (**64 files**) are tracked directly in Git:

1. **Direct 1-Click Offline Voices ZIP (Right Inside GitHub)**:
   - 👉 **[`offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip`](offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip)** — complete 64-file pack (48 broadcast-mastered `-16 LUFS` WAV clips + 16 symmetric EN/ZH reference stems & transcripts + `manifest.json`), built with Windows-safe `0x20` ZIP attributes.
   - Or browse individual assets in [`public/offline-voices/`](public/offline-voices/) and [`offline_voices/`](offline_voices/).
2. **Automated GitHub Releases**: Every push to `main` (or `v*` tag / manual workflow dispatch) tests, builds `AvESLuTion_Voice.exe`, and publishes all 5 offline ZIP packs + portable Windows ZIP + `SHA256SUMS.txt`.
3. **In-App Downloads**: Open **Settings → Permanent Offline Voice Assets** to download **All Offline Voices (.zip)**, individual packs (**Quentin**, **Clara**, **Miles**, **Arthur**), or **`manifest.json`**.

---

## Available Scripts & Tests

| Command | Description |
| :--- | :--- |
| `bun run setup:onnx-models` | 1-command Kokoro-82M INT8 + `voices-v1.0.bin` download, `<= 8 MB` Drive chunking & `--engine onnx --strict-neural` smoke test |
| `python3 scripts/vo_cli.py --input 01_Inputs/sample_job.json --engine auto --out-dir 02_Outputs/run/ --pack-zip` | Headless Python 3.11 closed-loop voiceover render (zero Bun/Node/API keys) |
| `python3 -m unittest scripts/vo_cli_test.py` | Run Python CLI, DSP, G2P, Kokoro ONNX schema, acoustic SRT, LUFS & 8 MB chunker tests |
| `python3 03_Models/reassemble_models.py` | Verify & reassemble split `<= 8 MB` `.part_XXX` ONNX weights & voice archives in `03_Models/` |
| `bun run dev` | Start Express API + Vite dev middleware on `http://localhost:3000` |
| `bun run build` | Build production frontend assets into `dist/` |
| `bun run start` | Serve production `dist/` and Express API (`NODE_ENV=production`) |
| `bun run build:exe` | Build Vite bundle and compile standalone `AvESLuTion_Voice.exe` |
| `bun run package:offline-voices` | Refresh `public/offline-voices/manifest.json` (64 files) and rebuild ZIP packs |
| `bun run package:release` | Package Windows portable ZIP, `.exe`, offline packs, CLI scripts & `SHA256SUMS.txt` |
| `bun run setup:offline-engine` | 1-command local install of PyTorch + F5-TTS + weights into `offline_voices/engine/` |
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
