# AvESLuTion Voice — Current Handover State (`v1.1.0`)

- **Brand Name (Sacred Casing):** `AvESLuTion Voice`
- **Version:** `v1.1.0` — Closed-Loop Google Drive & Headless Air-Gapped Edition
- **Target Drive Folder:** `AvEsLuTion_Voice_Studio` (`https://drive.google.com/drive/folders/1r3AtzBN33z9GxqETisMrGs0l9-TdeGwr`)
- **Last Updated:** 2026-12-07

---

## 1. O(1) Quickstart for Any AI Agent or Cloud VM

1. **Read `DRIVE_MANIFEST.json` first** for instant file paths, folder roles, and voice stem inventory.
2. **Drive Retrieval Rule (Hard 10 MB Per-File Limit — CRITICAL)**:
   - **Never** download files `> 10 MB` (such as `offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip` at ~21 MB or unsplit `.onnx`/`.bin` binaries) via Drive MCP / Drive agent download tools.
   - Always pull **`03_Models/*.part_XXX`** (`<= 8 MB` each) + **`03_Models/SHA256SUMS.txt`** + **`03_Models/reassemble_models.py`** (or individual **`< 1 MB` WAVs** from `public/offline-voices/` and `offline_voices/<voice>/`).
3. **Render a complete voiceover headlessly (Zero Bun, Zero Node, Zero API keys)**:
   ```bash
   python3 scripts/vo_cli.py \
     --input 01_Inputs/sample_job.json \
     --engine auto \
     --lufs -16 \
     --out-dir 02_Outputs/sample_run/ \
     --pack-zip
   ```
   - `--engine auto` resolves in order: `f5-tts` (local GPU/CPU `offline_voices/engine/`) → `onnx` (air-gapped CPU `03_Models/` Kokoro-82M / Piper VITS) → `gemini` (only if `GEMINI_API_KEY` + internet exist) → `bundled` (48 pre-mastered studio clips).
   - Use `--lufs -14` for video voiceovers (`-16` default for podcasts/audiobooks).
   - Use `--ref-wav 01_Inputs/<voice>.wav --ref-text "<transcript>"` for 100% offline zero-shot voice cloning.
4. **Sync Back to Browser UI (Zero-Key Round-Trip)**:
   - Browser user clicks **Export VO Job** → drops `vo_job.json` into `01_Inputs/`.
   - Agent renders to `02_Outputs/<episode>/vo_result_pack.zip`.
   - Browser user clicks **Import Result Pack** → loads `master_vo.wav`, waveform, and aligned `.srt` cues directly into `sonora_studio_db` IndexedDB.

---

## 2. Closed-Loop Folder Contract

| Folder | Role | Tracked in Git / Drive |
| :--- | :--- | :--- |
| `01_Inputs/` | Incoming `vo_job.json`, `.txt`/`.md` scripts, and user reference stems (`*.wav` + `*.txt`) | Yes (`sample_job.json` + README) |
| `02_Outputs/` | Rendered episodes (`master_vo.wav`, `master_vo.mp3`, `master_vo.srt`, `cues.json`, `vo_result_pack.zip`, `seg_*.wav`) | README tracked; renders local/Drive |
| `03_Models/` | Self-hosted CPU ONNX weights (`kokoro-v1.0.int8.onnx` + `voices-v1.0.bin`) split into Drive-safe **`<= 8 MB` `.part_XXX` chunks**, `SHA256SUMS.txt`, and `reassemble_models.py` | Scripts & README tracked; upload `<= 8 MB` chunks to Drive |
| `99_Archive/` | Superseded takes and legacy assets | README tracked |
| `offline_voices/` | Symmetric EN + ZH clean studio stems (`quentin/`, `clara/`, `miles/`, `arthur/` — 16 files, all `< 1 MB`) + `AvESLuTion-Voice-Offline-Voices-All.zip` (GitHub direct download only; `> 10 MB`, skip via Drive MCP) | Yes (`engine/` gitignored) |
| `shared/` | Language-agnostic `expression_tags.json` (30 Human Performance Tags shared by TS & Python) | Yes |

---

## 3. What Was Completed & Verified in `v1.1.0`

- **Verified Live in Air-Gapped Gemini Linux VM** (`Python 3.11` + `onnxruntime` + `numpy` + `scipy` + `ffmpeg`, zero Bun/PyTorch/internet): Passed `vo_cli_test.py`, `scripts/vo_cli.py`, true `-16.1 LUFS` / `-0.9 dBTP` mastering, acoustic SRT alignment, and closed-loop `vo_result_pack.zip` write-back to `02_Outputs/`.
- **Drive-Safe 8 MB Model Chunk Ceiling & 1-Command Prep (`scripts/prepare_onnx_models.py` / `bun run setup:onnx-models`)**: Lowered `03_Models/reassemble_models.py` default `--chunk-mb` from `24.0` to **`8.0`** (with stderr warning above `9.5 MB` for the hard 10 MB Drive MCP download limit), added multi-file splitting for BOTH `kokoro-v1.0.int8.onnx` (~88 MB -> ~11 chunks) and `voices-v1.0.bin` (~27 MB -> ~4 chunks) with `--remove-original`, and added 1-command download + split + `--engine onnx --strict-neural` verification.
- **Verified Kokoro-82M v1.0 ONNX Schema (`scripts/vo_onnx_engine.py`)**: Verified and hardened exact `kokoro-v1.0.int8.onnx` tensor contracts (`tokens`/`input_ids` as `int64 [1, N]`, `voices-v1.0.bin` `.npz` ZIP archive loading, `style` as `float32 [1, 256]` indexed by unpadded phoneme token count `len(phonemes)`, `speed` as `float32 [1]`, long-script `<= 510`-phoneme chunking, complete Kokoro v1.0 EN/ZH IPA vocab, and sanitized 24 kHz `float32` output).
- **Closed-Loop Drive Protocol, Symmetric EN+ZH Stems & Web UI Bridge**: 64 cataloged offline voice assets (48 clips + 16 symmetric EN/ZH stems/transcripts), `shared/expression_tags.json` (30 tags shared by TS & Python), 1-click **Export VO Job** / **Import Result Pack** in Studio & Settings, and Windows-safe `0x20` ZIP attributes.

---

## 4. Remaining External Action (User / Local PC → Drive Upload)

Run the 1-command prep script on any internet-connected PC, then upload the resulting `03_Models/*.part_XXX` (`<= 8 MB` each) + `03_Models/SHA256SUMS.txt` to Google Drive `AvEsLuTion_Voice_Studio/03_Models/`:

```bash
bun run setup:onnx-models
# or directly: python3 scripts/prepare_onnx_models.py
```

Once those `<= 8 MB` chunks are in Drive `03_Models/`, air-gapped Gemini Linux VMs can pull every chunk under the 10 MB limit, auto-reassemble with SHA-256 verification, and synthesize unlimited custom EN/ZH scripts via `--engine onnx --strict-neural`.
