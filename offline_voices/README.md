# AvESLuTion Voice — Offline Voice Reference Stems

This directory stores clean, reusable reference stems for offline voice cloning and local F5-TTS synthesis.

## Included in This Repository (Ready to Download)

- **1-Click Complete Offline Voices Pack**: [`AvESLuTion-Voice-Offline-Voices-All.zip`](AvESLuTion-Voice-Offline-Voices-All.zip) — contains all 36 broadcast-mastered EN & ZH WAV clips for **Quentin**, **Clara**, and **Miles**, plus the clean **Quentin** EN/ZH reference stems and `manifest.json`.

### `quentin/` — Quentin (Narrator & Educator · Warm Baritone)
- `quentin_ref.wav` & `quentin_ref.txt` — Clean English reference audio stem and transcript.
- `quentin_ref_zh.wav` & `quentin_ref_zh.txt` — Clean Mandarin Chinese reference audio stem and transcript.

All 36 broadcast-mastered `-16 LUFS` 24 kHz mono WAV style clips for **Quentin**, **Clara**, and **Miles** (English & Mandarin Chinese across all 6 narrator styles) are tracked in [`../public/offline-voices/`](../public/offline-voices/) alongside [`manifest.json`](../public/offline-voices/manifest.json).

## Optional Local F5-TTS Runtime (`arthur/`)

If you run the optional local CUDA/CPU F5-TTS worker for **Arthur (Old Man · Aged Baritone)**, place your local runtime inside `offline_voices/arthur/`:
- `arthur_ref.wav` & `arthur_ref.txt` — Reference audio and transcript.
- `venv/` & `hf_cache/` — Local Python 3.11 environment and cached HuggingFace weights (automatically excluded from Git by `.gitignore` due to multi-gigabyte model weights).

Verify an Arthur local installation anytime with:
```powershell
bun run setup:arthur-offline
```
