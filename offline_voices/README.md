# AvESLuTion Voice — Offline Voice Assets & Local Engine Layout

This directory cleanly separates **small, GitHub-friendly voice assets** (tracked in Git) from the **shared local GPU/CPU neural runtime** (kept locally and excluded via `.gitignore`).

## Tracked in GitHub (Clean & Lean)

- **`AvESLuTion-Voice-Offline-Voices-All.zip`** (~22.47 MB) — Complete offline pack containing **54 files**: all **48 broadcast-mastered `-16 LUFS` 24 kHz WAV clips** (`Quentin`, `Clara`, `Miles`, and `Arthur` across EN & ZH and all 6 narrator styles), **4 Quentin reference stems/transcripts**, **2 Arthur reference stem/transcript files**, plus `manifest.json`.
- **`arthur/`** (`0.44 MB`):
  - `arthur_ref.wav` & `arthur_ref.txt` — Clean Arthur (Old Man · Aged Baritone) reference stem and transcript.
- **`quentin/`** (`0.72 MB`):
  - `quentin_ref.wav` & `quentin_ref.txt` — Clean English reference stem and transcript.
  - `quentin_ref_zh.wav` & `quentin_ref_zh.txt` — Clean Mandarin Chinese reference stem and transcript.

All 48 individual WAV clips and `manifest.json` live in [`../public/offline-voices/`](../public/offline-voices/).

---

## Local Unlimited Custom-Script Engine (`engine/`, Excluded from Git)

If you want to generate **unlimited brand-new custom scripts 100% offline** (Arthur, Quentin, Clara & Miles), the shared F5-TTS v1 Base engine runs locally from:
- `offline_voices/engine/venv/` — OS-specific Python 3.11 PyTorch (CUDA or CPU) + `f5-tts` virtual environment (~5.7 GB)
- `offline_voices/engine/hf_cache/` — Pre-cached `F5TTS_v1_Base` & `vocos-mel-24khz` model weights (~1.34 GB)

GitHub rejects files over 100 MB (and Python `venv/` environments are tied to your OS/Python install path), so any user who clones the repo can install `offline_voices/engine/` once in 1 command:

```powershell
bun run setup:offline-engine
```

Verify an existing local engine anytime with:
```powershell
bun run setup:arthur-offline
```

For full agent & developer instructions (including GPU/CPU preflight checks, manual commands, verification gates, and troubleshooting), see [`../agent.md`](../agent.md).
