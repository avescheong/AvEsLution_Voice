#!/usr/bin/env python3
"""
AvESLuTion Voice — 1-Command Kokoro-82M v1.0 ONNX Model Prep for Google Drive.

Run on any internet-connected PC to:
  1. Download `kokoro-v1.0.int8.onnx` (~88 MB) and `voices-v1.0.bin` (~27 MB)
     from the official `thewh1teagle/kokoro-onnx` `model-files-v1.0` release.
  2. Split every file larger than `--chunk-mb` (default: 8.0 MB, safely below
     the hard 10 MB per-file Google Drive agent download limit) into
     SHA-256-verified `.part_XXX` chunks in `03_Models/` + `SHA256SUMS.txt`.
  3. Delete the unsplit >8 MB originals from `03_Models/` so the folder can be
     synced straight to Google Drive `AvEsLuTion_Voice_Studio/03_Models/`.
  4. Reassemble a temporary staging copy of the chunks and run a real
     `scripts/vo_cli.py --engine onnx --strict-neural` smoke test to confirm
     valid non-silent 24 kHz speech audio.

Usage:
  python3 scripts/prepare_onnx_models.py
  # or via package.json:
  bun run setup:onnx-models
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_MODELS_DIR = REPO_ROOT / "03_Models"
REASSEMBLE_SCRIPT = DEFAULT_MODELS_DIR / "reassemble_models.py"

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from vo_dsp import read_wav_mono_f32  # noqa: E402

KOKORO_RELEASE_BASE = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
)

KOKORO_ASSETS: Dict[str, List[Tuple[str, str]]] = {
    "int8": [
        ("kokoro-v1.0.int8.onnx", f"{KOKORO_RELEASE_BASE}/kokoro-v1.0.int8.onnx"),
        ("voices-v1.0.bin", f"{KOKORO_RELEASE_BASE}/voices-v1.0.bin"),
    ],
    "fp32": [
        ("kokoro-v1.0.onnx", f"{KOKORO_RELEASE_BASE}/kokoro-v1.0.onnx"),
        ("voices-v1.0.bin", f"{KOKORO_RELEASE_BASE}/voices-v1.0.bin"),
    ],
}

DEFAULT_CHUNK_MB = 8.0
DRIVE_SAFE_MAX_CHUNK_MB = 9.5


def _load_reassemble_module():
    spec = importlib.util.spec_from_file_location("aveslution_reassemble_models", REASSEMBLE_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load {REASSEMBLE_SCRIPT}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def download_file_with_progress(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_suffix(dest.suffix + ".downloading")
    print(f"[download] {dest.name} <- {url}")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "AvESLuTion-Voice/1.1.1 (Kokoro ONNX Model Prep)"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp, open(tmp_path, "wb") as out:
        total = int(resp.headers.get("Content-Length") or 0)
        written = 0
        last_pct = -10
        while True:
            chunk = resp.read(1024 * 512)
            if not chunk:
                break
            out.write(chunk)
            written += len(chunk)
            if total > 0:
                pct = int((written * 100) / total)
                if pct >= last_pct + 10 or pct == 100:
                    print(
                        f"  ... {dest.name}: {pct}% "
                        f"({written / (1024 * 1024):.1f} / {total / (1024 * 1024):.1f} MB)"
                    )
                    last_pct = pct
    tmp_path.replace(dest)
    print(f"[ok] Downloaded {dest.name} ({dest.stat().st_size / (1024 * 1024):.2f} MB)")


def prepare_onnx_models(
    models_dir: Path = DEFAULT_MODELS_DIR,
    variant: str = "int8",
    chunk_mb: float = DEFAULT_CHUNK_MB,
    keep_unsplit: bool = False,
    skip_smoke_test: bool = False,
    local_source_dir: Optional[Path] = None,
) -> Dict[str, object]:
    """Downloads (or stages locally), chunks <=8 MB into 03_Models/, and verifies ONNX speech."""
    reassemble_mod = _load_reassemble_module()
    reassemble_mod.warn_if_chunk_exceeds_drive_limit(chunk_mb)

    models_dir = models_dir.resolve()
    models_dir.mkdir(parents=True, exist_ok=True)

    # Ensure reassemble_models.py exists in custom models_dir if different from repo 03_Models
    target_reassembler = models_dir / "reassemble_models.py"
    if not target_reassembler.is_file() and REASSEMBLE_SCRIPT.is_file():
        shutil.copy2(REASSEMBLE_SCRIPT, target_reassembler)

    assets = KOKORO_ASSETS[variant]
    chunk_threshold_bytes = int(chunk_mb * 1024 * 1024)
    split_summary: Dict[str, int] = {}

    for filename, url in assets:
        dest = models_dir / filename
        if local_source_dir is not None:
            src = local_source_dir / filename
            if not src.is_file():
                raise FileNotFoundError(f"Missing local source asset: {src}")
            if src.resolve() != dest.resolve():
                shutil.copy2(src, dest)
            print(f"[stage] Copied {filename} from {local_source_dir}")
        elif not dest.is_file():
            # If chunks already exist and verify, reassemble first instead of re-downloading
            existing_parts = sorted(models_dir.glob(f"{filename}.part_*"))
            if existing_parts:
                print(f"[info] Found {len(existing_parts)} existing chunk(s) for {filename}; reassembling...")
                reassemble_mod.reassemble_all_models(models_dir)
            if not dest.is_file():
                download_file_with_progress(url, dest)
        else:
            print(f"[info] Using existing {dest} ({dest.stat().st_size / (1024 * 1024):.2f} MB)")

        size_bytes = dest.stat().st_size
        if size_bytes > chunk_threshold_bytes:
            parts = reassemble_mod.split_model_file(
                dest,
                models_dir,
                chunk_mb=chunk_mb,
                remove_original=not keep_unsplit,
            )
            max_part_bytes = max(p.stat().st_size for p in parts)
            if max_part_bytes > int(DRIVE_SAFE_MAX_CHUNK_MB * 1024 * 1024):
                raise RuntimeError(
                    f"Chunk exceeds Drive-safe ceiling ({DRIVE_SAFE_MAX_CHUNK_MB} MB): "
                    f"{max_part_bytes / (1024 * 1024):.2f} MB"
                )
            split_summary[filename] = len(parts)
            print(
                f"[ok] Split {filename} -> {len(parts)} Drive-safe chunk(s) "
                f"(max {max_part_bytes / (1024 * 1024):.2f} MB each)"
                + ("" if keep_unsplit else " and removed unsplit original")
            )
        else:
            # Record SHA-256 even for small files so SHA256SUMS.txt stays authoritative
            sums_path = models_dir / "SHA256SUMS.txt"
            checksums = reassemble_mod.load_checksums(sums_path)
            checksums[filename] = reassemble_mod.sha256_file(dest)
            reassemble_mod.write_checksums(sums_path, checksums)
            split_summary[filename] = 0
            print(f"[ok] {filename} is <= {chunk_mb:g} MB; kept intact and recorded in SHA256SUMS.txt")

    smoke_result: Optional[Dict[str, object]] = None
    if not skip_smoke_test:
        smoke_result = run_onnx_smoke_test(models_dir)

    return {
        "modelsDir": str(models_dir),
        "variant": variant,
        "chunkMb": chunk_mb,
        "keepUnsplit": keep_unsplit,
        "chunksPerFile": split_summary,
        "smokeTest": smoke_result,
    }


def run_onnx_smoke_test(models_dir: Path) -> Dict[str, object]:
    """Reassembles Drive chunks into a temp staging dir and runs --engine onnx --strict-neural."""
    tmp_root = Path(tempfile.mkdtemp(prefix="aveslution_onnx_smoke_"))
    try:
        staging_models = tmp_root / "models"
        staging_models.mkdir(parents=True, exist_ok=True)
        for item in sorted(models_dir.iterdir()):
            if item.is_file() and (
                item.name == "reassemble_models.py"
                or item.name == "SHA256SUMS.txt"
                or ".part_" in item.name
                or item.suffix in (".onnx", ".bin", ".npz", ".json")
            ):
                shutil.copy2(item, staging_models / item.name)

        job_path = tmp_root / "smoke_job.json"
        job_path.write_text(
            json.dumps(
                {
                    "jobId": "onnx-smoke-v110",
                    "title": "AvESLuTion Voice ONNX Smoke Test",
                    "language": "en",
                    "voiceName": "OfflineQuentin",
                    "styleId": "documentary",
                    "targetLufs": -16,
                    "masteringPreset": "studio",
                    "turns": [
                        {
                            "speaker": "Quentin",
                            "voiceName": "OfflineQuentin",
                            "language": "en",
                            "styleId": "documentary",
                            "text": "Welcome to AvESLuTion Voice offline neural studio.",
                            "pauseAfterMs": 200,
                        }
                    ],
                },
                indent=2,
            ),
            encoding="utf-8",
        )

        out_dir = tmp_root / "out"
        cmd = [
            sys.executable,
            str(SCRIPT_DIR / "vo_cli.py"),
            "--input",
            str(job_path),
            "--engine",
            "onnx",
            "--strict-neural",
            "--models-dir",
            str(staging_models),
            "--out-dir",
            str(out_dir),
            "--lufs",
            "-16",
        ]
        print("[smoke] Verifying chunk reassembly + Kokoro-82M ONNX inference (--strict-neural)...")
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(
                "ONNX --strict-neural smoke test failed.\n"
                "Ensure `pip install -r requirements.txt` (onnxruntime + numpy + scipy) is installed.\n"
                f"stdout:\n{proc.stdout}\nstderr:\n{proc.stderr}"
            )

        master_wav = out_dir / "master_vo.wav"
        cues_json = out_dir / "cues.json"
        if not master_wav.is_file() or not cues_json.is_file():
            raise RuntimeError("ONNX smoke test did not emit master_vo.wav and cues.json")

        cues_data = json.loads(cues_json.read_text(encoding="utf-8"))
        engine_used = cues_data.get("engineUsed")
        if engine_used != "onnx":
            raise RuntimeError(f"Expected engineUsed='onnx', got {engine_used!r}")

        samples, sr = read_wav_mono_f32(master_wav)
        duration_sec = len(samples) / float(sr) if sr > 0 else 0.0
        rms = math.sqrt(sum(s * s for s in samples) / max(1, len(samples)))
        if sr != 24000 or duration_sec < 0.3 or rms < 1e-4:
            raise RuntimeError(
                f"Invalid ONNX speech output (sr={sr}, duration={duration_sec:.2f}s, rms={rms:.6f})"
            )

        print(
            f"[ok] ONNX --strict-neural smoke test PASSED: "
            f"engine=onnx sr={sr}Hz duration={duration_sec:.2f}s rms={rms:.4f}"
        )
        return {
            "passed": True,
            "engineUsed": engine_used,
            "sampleRate": sr,
            "durationSec": round(duration_sec, 3),
            "rms": round(rms, 5),
        }
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="prepare_onnx_models.py",
        description=(
            "Download Kokoro-82M v1.0 ONNX weights + voices-v1.0.bin, split into Drive-safe "
            "<=8 MB chunks with SHA256SUMS.txt, and verify with --engine onnx --strict-neural."
        ),
    )
    parser.add_argument(
        "--models-dir",
        default=str(DEFAULT_MODELS_DIR),
        help="Target models directory (default: 03_Models)",
    )
    parser.add_argument(
        "--variant",
        default="int8",
        choices=["int8", "fp32"],
        help="Kokoro-82M checkpoint variant (default: int8 ~88 MB; fp32 ~310 MB)",
    )
    parser.add_argument(
        "--chunk-mb",
        type=float,
        default=DEFAULT_CHUNK_MB,
        help=f"Maximum chunk size in MB (default: {DEFAULT_CHUNK_MB:g}; Drive hard cap is 10 MB)",
    )
    parser.add_argument(
        "--keep-unsplit",
        action="store_true",
        help="Keep unsplit >8 MB originals in 03_Models/ alongside .part_XXX chunks",
    )
    parser.add_argument(
        "--skip-smoke-test",
        action="store_true",
        help="Skip the final --engine onnx --strict-neural inference verification",
    )
    parser.add_argument(
        "--local-source-dir",
        default=None,
        help="Optional local folder containing pre-downloaded kokoro-v1.0*.onnx and voices-v1.0.bin",
    )
    args = parser.parse_args(argv)

    summary = prepare_onnx_models(
        models_dir=Path(args.models_dir),
        variant=args.variant,
        chunk_mb=args.chunk_mb,
        keep_unsplit=bool(args.keep_unsplit),
        skip_smoke_test=bool(args.skip_smoke_test),
        local_source_dir=Path(args.local_source_dir) if args.local_source_dir else None,
    )
    print(
        "[done] 03_Models/ is ready for Google Drive upload (all chunks <= "
        f"{args.chunk_mb:g} MB): {json.dumps(summary['chunksPerFile'])}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
