import contextlib
import json
import os
import sys


class _NullProgress:
    @staticmethod
    def tqdm(iterable, *args, **kwargs):
        return iterable


def main() -> int:
    if len(sys.argv) < 2:
        sys.stderr.write("Usage: arthur_f5_worker.py <arthur_dir>\n")
        return 1

    arthur_dir = os.path.abspath(sys.argv[1])
    ref_wav = os.path.join(arthur_dir, "arthur_ref.wav")
    ref_txt_path = os.path.join(arthur_dir, "arthur_ref.txt")
    env_hf = os.environ.get("HF_HOME", "").strip()
    engine_hf = os.path.abspath(os.path.join(arthur_dir, "..", "engine", "hf_cache"))
    legacy_hf = os.path.join(arthur_dir, "hf_cache")
    hf_cache = env_hf or (engine_hf if os.path.isdir(engine_hf) else legacy_hf)

    os.environ["HF_HOME"] = hf_cache
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"

    # Keep stdout exclusively for JSON-line IPC responses
    json_out = sys.stdout
    sys.stdout = sys.stderr

    if not os.path.isfile(ref_wav) or not os.path.isfile(ref_txt_path):
        json_out.write(
            json.dumps(
                {
                    "event": "error",
                    "error": f"Missing Arthur reference audio/text in {arthur_dir}",
                }
            )
            + "\n"
        )
        json_out.flush()
        return 1

    with open(ref_txt_path, "r", encoding="utf-8") as f:
        ref_text = f.read().strip()

    try:
        import torch
        from f5_tts.api import F5TTS

        if torch.cuda.is_available():
            device = "cuda"
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            device = "mps"
        else:
            device = "cpu"
        with contextlib.redirect_stdout(sys.stderr):
            model = F5TTS(model="F5TTS_v1_Base", device=device)

        json_out.write(json.dumps({"event": "ready", "device": str(model.device)}) + "\n")
        json_out.flush()
    except Exception as exc:
        json_out.write(json.dumps({"event": "error", "error": str(exc)}) + "\n")
        json_out.flush()
        return 1

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue

        req_id = ""
        try:
            req = json.loads(line)
            req_id = str(req.get("id", ""))
            text = str(req.get("text", "")).strip()
            output_file = str(req.get("outputFile", "")).strip()
            speed = float(req.get("speed", 0.96))
            nfe_step = int(req.get("nfeStep", 32))
            req_ref_wav = str(req.get("refWav", "") or "").strip() or ref_wav
            req_ref_text = str(req.get("refText", "") or "").strip() or ref_text

            if not text:
                raise ValueError("Empty generation text.")
            if not output_file:
                raise ValueError("Missing outputFile path.")
            if not os.path.isfile(req_ref_wav):
                raise FileNotFoundError(f"Reference WAV not found: {req_ref_wav}")

            with contextlib.redirect_stdout(sys.stderr):
                with torch.inference_mode():
                    model.infer(
                        ref_file=req_ref_wav,
                        ref_text=req_ref_text,
                        gen_text=text,
                        show_info=lambda *a, **k: None,
                        progress=_NullProgress,
                        target_rms=0.1,
                        cross_fade_duration=0.15,
                        sway_sampling_coef=-1,
                        cfg_strength=2,
                        nfe_step=nfe_step,
                        speed=speed,
                        remove_silence=False,
                        file_wave=output_file,
                    )

            json_out.write(json.dumps({"id": req_id, "ok": True}) + "\n")
            json_out.flush()
        except Exception as exc:
            json_out.write(json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n")
            json_out.flush()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
