# AvESLuTion Voice v1.1.2 — Current Handover State

- **Brand Name (Sacred Casing):** `AvESLuTion Voice`
- **Version:** `v1.1.2` — Two-Tier Voice Engine, Dictionary G2P & Portable Win/Mac Auto-Installer
- **Target Drive Folder:** `AvEsLuTion_Voice_Studio` (`https://drive.google.com/drive/folders/1r3AtzBN33z9GxqETisMrGs0l9-TdeGwr`)
- **Last Updated:** 2026-12-08

---

## 1. Two-Tier Voice Engine Architecture (Primary + Fallback)

| Tier | Engine | When to Use | Output Pipeline |
| :--- | :--- | :--- | :--- |
| **Tier 1 (Primary — Best Broadcast Quality)** | `--engine ingest` (or `--engine f5-tts`) | **Primary path**: Drop per-turn Studio WAV/MP3 takes (from Gemini native Studio TTS or a local F5-TTS workstation) into `01_Inputs/` (`audioFile` in `vo_job.json` or `--ingest-dir <folder>`), OR synthesize locally via `offline_voices/engine/` F5-TTS. | 24 kHz mono decode → `>150 ms` silence trim → expression pauses → multi-speaker stitch → acoustic RMS SRT → `-16`/`-14 LUFS` `studio` mastering → `<10 MB` Drive-safe `vo_result_pack.zip` |
| **Tier 2 (Fallback — Upgraded Air-Gapped ONNX)** | `--engine onnx` | **Automatic air-gapped fallback**: Upgraded Kokoro-82M v1.0 ONNX (`fp16` prioritized over `int8`/`fp32`) + pure-Python stressed dictionary G2P (`cmudict_ipa.json.gz` + `zh_pinyin_ipa.json.gz`). | Same full broadcast finishing pipeline (`trim_chunk_silence`, RMS SRT, ITU-R BS.1770 LUFS, `<10 MB` pack) |

---

## 2. O(1) Quickstart for Any AI Agent or Cloud VM

1. **Read `DRIVE_MANIFEST.json` first** for instant file paths, folder roles, and voice stem inventory.
2. **Drive Retrieval & Write-Back Rules (Hard 10 MB Per-File Limit — CRITICAL)**:
   - **Never** download files `> 10 MB` via Drive MCP / Drive agent download tools.
   - Pull **`03_Models/*.part_XXX`** (`<= 8 MB` each) + **`03_Models/cmudict_ipa.json.gz`** + **`03_Models/zh_pinyin_ipa.json.gz`** + **`03_Models/SHA256SUMS.txt`** + **`03_Models/reassemble_models.py`**.
   - On 3-minute+ episodes, `vo_cli.py --pack-zip` automatically compacts `vo_result_pack.zip` to **`mp3-only`** (~4 MB, omitting `master_vo.wav`) whenever the full ZIP exceeds `9.5 MB` (or pass `--pack-mp3-only` explicitly). The browser UI's **Import Result Pack** decodes `master_vo.mp3` seamlessly via Web Audio `decodeAudioData`.
3. **Render a complete voiceover headlessly (Zero Bun, Zero Node, Zero API keys)**:
   ```bash
   # Tier 1 Primary — Ingest pre-rendered Studio WAV/MP3 takes:
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --ingest-dir 01_Inputs/takes/ \
     --engine ingest \
     --lufs -16 \
     --out-dir 02_Outputs/episode_01/ \
     --pack-zip

   # Tier 2 Fallback — Air-gapped ONNX auto-selection:
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --engine auto \
     --lufs -16 \
     --out-dir 02_Outputs/episode_01/ \
     --pack-zip
   ```
   - `--engine auto` resolves in order: `ingest` (Tier 1) → `f5-tts` (Tier 1 Local) → `onnx` (Tier 2 Fallback) → `gemini` → `bundled`.
4. **Sync Back to Browser UI (Zero-Key Round-Trip)**:
   - Browser user clicks **Export VO Job** → drops `vo_job.json` into `01_Inputs/`.
   - Agent renders to `02_Outputs/<episode>/vo_result_pack.zip` (`< 10 MB`).
   - Browser user clicks **Import Result Pack** → loads `master_vo.wav` or `master_vo.mp3`, waveform, and aligned `.srt` cues directly into `sonora_studio_db` IndexedDB.

---

## 3. What Was Completed & Verified in `v1.1.2`

- **Tier 1 Primary Ingest Mode (`--engine ingest` + `--ingest-dir`)**: Accepts per-turn `audioFile` paths in `vo_job.json` or natural-sorted takes in `--ingest-dir` (WAV/MP3/M4A/OGG/FLAC), decodes to 24 kHz mono, trims excess edge silence, stitches with explicit & tag pauses, aligns acoustic RMS SRT, masters with `studio` EQ/comp + ITU-R BS.1770 LUFS, and outputs `cues.json` + `vo_result_pack.zip`.
- **Tier 2 ONNX Real Dictionary G2P + FP16 Support (`vo_onnx_engine.py` + `prepare_onnx_models.py`)**: Pure-Python gzipped `cmudict_ipa.json.gz` (~125k English words with `ˈ`/`ˌ` stress marks) + `zh_pinyin_ipa.json.gz` (`< 3 MB` total), plus `--variant fp16` (`kokoro-v1.0.fp16.onnx`) prioritized over `int8`/`fp32`.
- **180s+ `< 10 MB` Drive Result Pack Fix (`--pack-mp3-only` + Auto-Compact + Web Audio MP3 Import)**: Auto-switches `vo_result_pack.zip` to `mp3-only` above `9.5 MB`, and upgrades Web UI `parseImportedDriveArtifact` to decode `master_vo.mp3` via `AudioContext.decodeAudioData`.
- **Excess Chunk Silence Trimming (`trim_chunk_silence`)**: Trims leading/trailing silence `> 150 ms` on every synthesized & ingested chunk so inter-sentence gaps stay tight.
- **Portable Windows & macOS Releases + 1-Click Auto-Installer**: Cross-platform `build-exe.ts` + `package-release.ts` + `.github/workflows/release-assets.yml` shipping `win-x64`, `macos-arm64`, and `macos-x64` portable ZIPs with built-in `--install-engine` (`Install-Offline-Engine.bat` / `Install-Offline-Engine.command`) and Apple Silicon MPS GPU support in `arthur_f5_worker.py`.

---

## 4. Local PC → Drive `03_Models/` Prep (Optional Tier 2 Upgrade)

```bash
# Default INT8 + CMUdict/Pinyin gzipped G2P dicts:
bun run setup:onnx-models

# Cleaner FP16 + CMUdict/Pinyin gzipped G2P dicts (all chunks <= 8 MB):
python3 scripts/prepare_onnx_models.py --variant fp16
```
Upload `03_Models/*.part_XXX`, `cmudict_ipa.json.gz`, `zh_pinyin_ipa.json.gz`, and `SHA256SUMS.txt` to Drive `AvEsLuTion_Voice_Studio/03_Models/`.
