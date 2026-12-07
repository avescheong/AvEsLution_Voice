# 03_Models — Self-Hosted Air-Gapped CPU ONNX TTS Weights

Place pre-downloaded lightweight CPU ONNX weights here so `scripts/vo_cli.py --engine onnx` runs unlimited custom-script neural synthesis inside air-gapped Linux VMs with **zero GPU**, **zero PyTorch**, **zero `espeak-ng`**, and **zero outbound internet**.

## Supported Layouts

1. **Kokoro-82M v1.0 ONNX (Recommended, Bilingual EN/ZH, 24 kHz)**:
   - `kokoro-v1.0.int8.onnx` (~88 MB -> **~11 Drive-safe chunks of 8 MB**)
   - `voices-v1.0.bin` (~27 MB NumPy `.npz` archive -> **~4 Drive-safe chunks of 8 MB**)
   - Optional `kokoro_vocab.json` (complete Kokoro-82M v1.0 IPA table is built directly into `scripts/vo_onnx_engine.py`)
2. **Piper VITS ONNX (~60 MB per voice)**:
   - `<voice>.onnx` (split into `<= 8 MB` `.part_XXX` chunks)
   - `<voice>.onnx.json`

## 1-Command Model Prep (Recommended — Run on an Internet-Connected PC)

Run this once on any local PC with internet access to download `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from `thewh1teagle/kokoro-onnx` v1.0, automatically split both files into Drive-safe **`<= 8 MB`** `.part_XXX` chunks + `SHA256SUMS.txt`, remove the unsplit `> 8 MB` originals, and verify real `--engine onnx --strict-neural` speech audio:

```bash
bun run setup:onnx-models
# or directly with Python 3:
python3 scripts/prepare_onnx_models.py
```

## Manual Splitting for Google Drive (Hard 10 MB Agent Download Ceiling)

Google Drive agent / MCP tools enforce a **hard 10 MB per-file download limit**. Always split **both** `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` at the default **`--chunk-mb 8`** (passing `> 9.5` emits a warning):

```bash
python3 03_Models/reassemble_models.py \
  --split 03_Models/kokoro-v1.0.int8.onnx 03_Models/voices-v1.0.bin \
  --chunk-mb 8 \
  --remove-original
```

Upload only the `.part_001`, `.part_002`, ... files (`<= 8 MB` each) + `SHA256SUMS.txt` + `reassemble_models.py` to Google Drive `AvEsLuTion_Voice_Studio/03_Models/`. Whenever `scripts/vo_cli.py` runs inside an air-gapped VM, it automatically invokes `reassemble_models.py` to reconstruct and SHA-256-verify both files before ONNX inference.
