# AvESLuTion Voice — Offline Voice Assets & Local Engine Layout (`v1.1.0`)

This directory separates **small, GitHub/Drive-friendly voice assets** (tracked in Git with full EN/ZH stem symmetry across all 4 offline voices) from the **optional local GPU/CPU F5-TTS neural runtime** (kept locally and excluded via `.gitignore`).

## Tracked in GitHub & Google Drive (64 Cataloged Files)

- **`AvESLuTion-Voice-Offline-Voices-All.zip`** (~20.81 MB, Windows-safe `0x20` ZIP attributes) — Complete offline pack containing **64 files**: all **48 broadcast-mastered `-16 LUFS` 24 kHz WAV clips** (`Quentin`, `Clara`, `Miles`, and `Arthur` across EN & ZH and all 6 narrator styles) plus **16 symmetric EN/ZH reference stems & transcripts** + `manifest.json`.
- **`quentin/`** (4 files):
  - `quentin_ref.wav` & `quentin_ref.txt` — Clean English studio stem & transcript.
  - `quentin_ref_zh.wav` & `quentin_ref_zh.txt` — Clean Mandarin Chinese studio stem & transcript.
- **`clara/`** (4 files):
  - `clara_ref.wav` & `clara_ref.txt` — Clean English studio stem & transcript.
  - `clara_ref_zh.wav` & `clara_ref_zh.txt` — Clean Mandarin Chinese studio stem & transcript.
- **`miles/`** (4 files):
  - `miles_ref.wav` & `miles_ref.txt` — Clean English studio stem & transcript.
  - `miles_ref_zh.wav` & `miles_ref_zh.txt` — Clean Mandarin Chinese studio stem & transcript.
- **`arthur/`** (4 files):
  - `arthur_ref.wav` & `arthur_ref.txt` — Clean English aged-baritone stem & transcript.
  - `arthur_ref_zh.wav` & `arthur_ref_zh.txt` — Clean Mandarin Chinese aged-baritone stem & transcript.

All 48 individual style WAV clips and `manifest.json` live in [`../public/offline-voices/`](../public/offline-voices/).

---

## Two Unlimited Offline Custom-Script Engines

### 1. Air-Gapped Cloud VM / CPU ONNX Engine (`../03_Models/`)
For Linux VMs with **no GPU**, **no Bun**, **no PyTorch**, and **no outbound internet**, prepare lightweight Kokoro-82M INT8 weights + `voices-v1.0.bin` (automatically split into Drive-safe **`<= 8 MB`** chunks via `bun run setup:onnx-models` / `03_Models/reassemble_models.py` to stay below the hard 10 MB Drive agent download cap) inside [`../03_Models/`](../03_Models/) and run:

```bash
python3 scripts/vo_cli.py \
  --input 01_Inputs/sample_job.json \
  --engine onnx \
  --lufs -16 \
  --out-dir 02_Outputs/episode_01/ \
  --pack-zip
```

### 2. Local Workstation F5-TTS Engine (`engine/`, Excluded from Git)
If you want **zero-shot voice cloning** (including your own uploaded/recorded reference stems from the Voice Cloner Lab or `01_Inputs/`) alongside all 4 built-in offline voices on a Windows/Linux workstation, install the shared `F5-TTS v1 Base` engine locally into:
- `offline_voices/engine/venv/` — OS-specific Python 3.11 PyTorch (CUDA or CPU) + `f5-tts==1.2.0` (~5.7 GB CUDA / ~2.2 GB CPU)
- `offline_voices/engine/hf_cache/` — Pre-cached `F5TTS_v1_Base` & `vocos-mel-24khz` model weights (~1.34 GB)

Install once in 1 command:
```powershell
bun run setup:offline-engine
```

Verify anytime with:
```powershell
bun run setup:arthur-offline
```

For full Drive-first cloud VM & workstation instructions, see [`../agent.md`](../agent.md) and [`../HANDOVER_CURRENT.md`](../HANDOVER_CURRENT.md).
