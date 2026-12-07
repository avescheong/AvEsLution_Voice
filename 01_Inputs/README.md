# 01_Inputs — Incoming Voiceover Jobs & Custom Reference Stems

Drop incoming voiceover scripts or exported Web UI job manifests here so any AI agent or headless worker can render them cleanly into `../02_Outputs/`:

- **`*.json` (`vo_job.json`)** — Exported directly from the **AvESLuTion Voice** Web UI (**Studio → Export VO Job** or **Settings → Closed-Loop Drive VO Bridge**), or written manually following [`sample_job.json`](sample_job.json).
- **`*.txt` / `*.md`** — Plain single-narrator scripts or multi-speaker `[VoiceName]: Line` dialogue scripts.
- **Custom Reference Stems (`*.wav` + `*.txt`)** — Drop a clean 6–12 second voice recording + exact transcript to clone any voice 100% offline via `--ref-wav` and `--ref-text`.

## Quick Run Command

```bash
python3 scripts/vo_cli.py \
  --input 01_Inputs/sample_job.json \
  --engine auto \
  --lufs -16 \
  --out-dir 02_Outputs/sample_run/ \
  --pack-zip
```
