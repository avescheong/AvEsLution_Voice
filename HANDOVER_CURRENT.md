# AvESLuTion Voice — Current Handover State (`v1.1.0`)

- **Brand Name (Sacred Casing):** `AvESLuTion Voice`
- **Version:** `v1.1.0` — Closed-Loop Google Drive & Headless Air-Gapped Edition
- **Target Drive Folder:** `AvEsLuTion_Voice_Studio` (`https://drive.google.com/drive/folders/1r3AtzBN33z9GxqETisMrGs0l9-TdeGwr`)
- **Last Updated:** 2026-12-07

---

## 1. O(1) Quickstart for Any AI Agent or Cloud VM

1. **Read `DRIVE_MANIFEST.json` first** for instant file paths, folder roles, and voice stem inventory.
2. **Render a complete voiceover headlessly (Zero Bun, Zero Node, Zero API keys)**:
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
3. **Sync Back to Browser UI (Zero-Key Round-Trip)**:
   - Browser user clicks **Export VO Job** → drops `vo_job.json` into `01_Inputs/`.
   - Agent renders to `02_Outputs/<episode>/vo_result_pack.zip`.
   - Browser user clicks **Import Result Pack** → loads `master_vo.wav`, waveform, and aligned `.srt` cues directly into `sonora_studio_db` IndexedDB.

---

## 2. Closed-Loop Folder Contract

| Folder | Role | Tracked in Git / Drive |
| :--- | :--- | :--- |
| `01_Inputs/` | Incoming `vo_job.json`, `.txt`/`.md` scripts, and user reference stems (`*.wav` + `*.txt`) | Yes (`sample_job.json` + README) |
| `02_Outputs/` | Rendered episodes (`master_vo.wav`, `master_vo.mp3`, `master_vo.srt`, `cues.json`, `vo_result_pack.zip`, `seg_*.wav`) | README tracked; renders local/Drive |
| `03_Models/` | Self-hosted CPU ONNX weights (`kokoro-v1.0*.onnx` or Piper VITS `.onnx` + `.onnx.json`), split `.part_XXX` chunks, `SHA256SUMS.txt`, and `reassemble_models.py` | Scripts & README tracked; upload weights to Drive |
| `99_Archive/` | Superseded takes and legacy assets | README tracked |
| `offline_voices/` | Symmetric EN + ZH clean studio stems (`quentin/`, `clara/`, `miles/`, `arthur/` — 16 files) + `AvESLuTion-Voice-Offline-Voices-All.zip` (64 files) | Yes (`engine/` gitignored) |
| `shared/` | Language-agnostic `expression_tags.json` (30 Human Performance Tags shared by TS & Python) | Yes |

---

## 3. What Was Completed in `v1.1.0`

- **P0 — Headless Python 3.11 CLI + Air-Gapped ONNX Engine**: Built `scripts/vo_cli.py`, `scripts/vo_dsp.py`, and `scripts/vo_onnx_engine.py` (Kokoro-82M & Piper VITS CPU inference + pure-Python EN/ZH G2P with zero `espeak-ng`, zero PyTorch, and zero Bun).
- **P1 — Closed-Loop Drive Protocol & Web UI Bridge**: Added `01_Inputs/`, `02_Outputs/`, `03_Models/` (+ `reassemble_models.py`), `99_Archive/`, `HANDOVER_CURRENT.md`, `DRIVE_MANIFEST.json`, and 1-click **Export VO Job** / **Import Result Pack** in the Studio and Settings UI.
- **P1 — Symmetric EN+ZH Reference Stems & Offline Cloning**: Added EN + ZH clean stems & transcripts for **all 4 offline voices** (`Quentin`, `Clara`, `Miles`, `Arthur` = 16 stem/transcript files + 48 style clips = **64 cataloged files**) and wired custom uploaded/recorded WAVs + transcripts directly into offline F5-TTS synthesis and exported VO jobs.
- **P1 — Shared Tag Spec & Python DSP Parity**: Extracted `shared/expression_tags.json` consumed by both `src/utils/expressionTags.ts` and `scripts/vo_dsp.py`.
- **P2 — Acoustic SRT Alignment, True LUFS Mastering & Bug Fixes**: Added RMS speech-onset SRT timing + FFmpeg ITU-R BS.1770 `loudnorm` (`-16` / `-14` LUFS), fixed `getAvailableOfflineVoices()` + `offlineArthurTts.test.ts` to advertise all 4 offline voices, fixed Windows-safe `0x20` external file attributes in `zipBuilder.ts` & `package-release.ts`, and added root `requirements.txt`.

---

## 4. Remaining External Action (User / Drive Upload)

- Upload your chosen lightweight CPU ONNX weights (e.g., `kokoro-v1.0.int8.onnx` + `voices-v1.0.bin`, split via `python3 03_Models/reassemble_models.py --split ... --chunk-mb 24`) into Google Drive `AvEsLuTion_Voice_Studio/03_Models/` and record their permanent Drive File IDs in `DRIVE_MANIFEST.json`.
