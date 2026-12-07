# 03_Models — Self-Hosted Air-Gapped CPU ONNX TTS Weights

Place pre-downloaded lightweight CPU ONNX weights here so `scripts/vo_cli.py --engine onnx` runs unlimited custom-script neural synthesis inside air-gapped Linux VMs with **zero GPU**, **zero PyTorch**, and **zero outbound internet**:

## Supported Layouts

1. **Kokoro-82M ONNX (Recommended, Bilingual EN/ZH, ~88 MB INT8)**:
   - `kokoro-v1.0.int8.onnx` (or `kokoro-v1.0.onnx`)
   - `voices-v1.0.bin` or `voices-v1.0.npz`
   - Optional `kokoro_vocab.json` (built-in default IPA table included in `scripts/vo_onnx_engine.py`)
2. **Piper VITS ONNX (~60 MB per voice)**:
   - `<voice>.onnx`
   - `<voice>.onnx.json`

## Splitting Large Files for Google Drive (>25 MB)

Google Drive transfers are most reliable under 25 MB per file. Before uploading a large `.onnx` checkpoint, split it into SHA-256-verified chunks:

```bash
python3 03_Models/reassemble_models.py --split 03_Models/kokoro-v1.0.int8.onnx --chunk-mb 24
```

Then delete the unsplit local `.onnx` before uploading the `.part_001`, `.part_002`, ... files + `SHA256SUMS.txt` to Drive. Whenever `scripts/vo_cli.py` runs inside an air-gapped VM, it automatically calls `reassemble_models.py` to reconstruct and SHA-256-verify the model before inference.
