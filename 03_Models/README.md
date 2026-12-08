# 03_Models — Self-Hosted Air-Gapped CPU ONNX TTS Weights

Place pre-downloaded lightweight CPU ONNX weights here so `scripts/vo_cli.py --engine onnx` runs unlimited custom-script neural synthesis inside air-gapped Linux VMs with **zero GPU**, **zero PyTorch**, **zero `espeak-ng`**, and **zero outbound internet**.

## Supported Layouts

1. **Kokoro-82M v1.0 ONNX (Tier 2 Air-Gapped Fallback, Bilingual EN/ZH, 24 kHz)**:
   - `kokoro-v1.0.fp16.onnx` (~169 MB -> **~22 Drive-safe chunks of 8 MB**, cleaner audio without INT8 grain — prioritized automatically when present) **OR** `kokoro-v1.0.int8.onnx` (~88 MB -> **~11 Drive-safe chunks of 8 MB**)
   - `voices-v1.0.bin` (~27 MB NumPy `.npz` archive -> **~4 Drive-safe chunks of 8 MB**)
   - **`cmudict_ipa.json.gz`** (~1.4 MB, ~125k English words with `ˈ`/`ˌ` stress marks) & **`zh_pinyin_ipa.json.gz`** (~0.35 MB, CJK Mandarin IPA) — built automatically by `prepare_onnx_models.py` (`< 3 MB` combined, no splitting required)
2. **Piper VITS ONNX (~60 MB per voice)**:
   - `<voice>.onnx` (split into `<= 8 MB` `.part_XXX` chunks)
   - `<voice>.onnx.json`

## 1-Command Model & Dictionary Prep (Run on an Internet-Connected PC)

Run this once on any local PC with internet access to download Kokoro-82M (`int8` default or `--variant fp16` for cleaner audio) + `voices-v1.0.bin`, build `cmudict_ipa.json.gz` & `zh_pinyin_ipa.json.gz`, split every `> 8 MB` file into Drive-safe **`<= 8 MB`** `.part_XXX` chunks + `SHA256SUMS.txt`, remove the unsplit `> 8 MB` originals, and verify real `--engine onnx --strict-neural` speech audio:

```bash
# Default INT8 (~15 chunks + 2 compact G2P dicts)
bun run setup:onnx-models

# Cleaner FP16 variant (~26 chunks + 2 compact G2P dicts)
python3 scripts/prepare_onnx_models.py --variant fp16
```

## Manual Splitting for Google Drive (Hard 10 MB Agent Download Ceiling)

Google Drive agent / MCP tools enforce a **hard 10 MB per-file download limit**. Always split **both** the Kokoro `.onnx` checkpoint and `voices-v1.0.bin` at the default **`--chunk-mb 8`** (passing `> 9.5` emits a warning):

```bash
python3 03_Models/reassemble_models.py \
  --split 03_Models/kokoro-v1.0.fp16.onnx 03_Models/voices-v1.0.bin \
  --chunk-mb 8 \
  --remove-original
```

Upload the `.part_001`, `.part_002`, ... files (`<= 8 MB` each) + `cmudict_ipa.json.gz` + `zh_pinyin_ipa.json.gz` + `SHA256SUMS.txt` + `reassemble_models.py` to Google Drive `AvEsLuTion_Voice_Studio/03_Models/`. Whenever `scripts/vo_cli.py` runs inside an air-gapped VM, it automatically invokes `reassemble_models.py` to reconstruct and SHA-256-verify the weights before ONNX inference.
