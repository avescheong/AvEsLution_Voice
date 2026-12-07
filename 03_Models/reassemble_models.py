#!/usr/bin/env python3
"""
AvESLuTion Voice — Drive-Safe ONNX Model Chunker & Reassembler (Pure Python).

Splits any ONNX weight or voice-embedding file larger than 8 MB into Google Drive
MCP-safe `.part_001`, `.part_002`, ... chunks (well below the hard 10 MB per-file
Drive agent download limit) with SHA-256 verification (`SHA256SUMS.txt`), and
reassembles them deterministically inside air-gapped cloud VMs with zero extra deps.

Usage:
  # Split both Kokoro-82M INT8 weights (~88 MB -> ~11 chunks) and voices (~27 MB -> ~4 chunks):
  python3 03_Models/reassemble_models.py \
    --split 03_Models/kokoro-v1.0.int8.onnx 03_Models/voices-v1.0.bin \
    --chunk-mb 8 --remove-original

  # Reassemble & verify all split models inside an air-gapped VM:
  python3 03_Models/reassemble_models.py --models-dir 03_Models
"""

from __future__ import annotations

import argparse
import hashlib
import re
import sys
from pathlib import Path
from typing import Dict, List, Optional

DEFAULT_CHUNK_MB = 8.0
DRIVE_SAFE_MAX_CHUNK_MB = 9.5
DRIVE_HARD_LIMIT_MB = 10.0


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_checksums(sums_path: Path) -> Dict[str, str]:
    checksums: Dict[str, str] = {}
    if not sums_path.is_file():
        return checksums
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        parts = stripped.split(None, 1)
        if len(parts) == 2:
            checksums[parts[1].strip()] = parts[0].strip().lower()
    return checksums


def write_checksums(sums_path: Path, checksums: Dict[str, str]) -> None:
    lines = [
        "# AvESLuTion Voice — 03_Models SHA-256 Integrity Checksums",
        "# Verify or reassemble automatically via: python3 03_Models/reassemble_models.py",
    ]
    for filename in sorted(checksums.keys()):
        lines.append(f"{checksums[filename]}  {filename}")
    sums_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def warn_if_chunk_exceeds_drive_limit(chunk_mb: float) -> bool:
    """Emits a stderr warning when chunk_mb > 9.5 MB (hard 10 MB Drive download ceiling)."""
    if chunk_mb > DRIVE_SAFE_MAX_CHUNK_MB:
        print(
            f"[warn] --chunk-mb {chunk_mb:g} exceeds {DRIVE_SAFE_MAX_CHUNK_MB:g} MB; "
            f"Google Drive agent tools enforce a hard {DRIVE_HARD_LIMIT_MB:g} MB per-file download limit. "
            f"Use <= {DEFAULT_CHUNK_MB:g} MB for Drive-safe chunks.",
            file=sys.stderr,
        )
        return True
    return False


def split_model_file(
    target_file: Path,
    models_dir: Path,
    chunk_mb: float = DEFAULT_CHUNK_MB,
    remove_original: bool = False,
) -> List[Path]:
    if not target_file.is_file():
        raise FileNotFoundError(f"Model file not found: {target_file}")
    if chunk_mb <= 0:
        raise ValueError("--chunk-mb must be greater than 0")

    warn_if_chunk_exceeds_drive_limit(chunk_mb)

    models_dir.mkdir(parents=True, exist_ok=True)
    chunk_bytes = max(1024, int(chunk_mb * 1024 * 1024))
    sums_path = models_dir / "SHA256SUMS.txt"
    checksums = load_checksums(sums_path)

    # Remove stale chunks/hashes for this target file before re-splitting
    stale_prefix = f"{target_file.name}.part_"
    for stale in sorted(models_dir.glob(f"{target_file.name}.part_*")):
        stale.unlink(missing_ok=True)
    for key in [k for k in checksums if k.startswith(stale_prefix)]:
        checksums.pop(key, None)

    full_hash = sha256_file(target_file)
    checksums[target_file.name] = full_hash

    parts: List[Path] = []
    with open(target_file, "rb") as src:
        idx = 1
        while True:
            data = src.read(chunk_bytes)
            if not data:
                break
            part_path = models_dir / f"{target_file.name}.part_{idx:03d}"
            part_path.write_bytes(data)
            checksums[part_path.name] = sha256_file(part_path)
            parts.append(part_path)
            idx += 1

    write_checksums(sums_path, checksums)

    if remove_original and parts:
        target_file.unlink(missing_ok=True)

    return parts


def reassemble_all_models(models_dir: Path, quiet: bool = False) -> List[Path]:
    part_re = re.compile(r"^(.+)\.part_(\d{3})$")
    grouped: Dict[str, List[tuple[int, Path]]] = {}
    for entry in sorted(models_dir.iterdir()):
        if not entry.is_file():
            continue
        m = part_re.match(entry.name)
        if m:
            grouped.setdefault(m.group(1), []).append((int(m.group(2)), entry))

    sums_path = models_dir / "SHA256SUMS.txt"
    checksums = load_checksums(sums_path)
    assembled: List[Path] = []

    for base_name, part_list in sorted(grouped.items()):
        part_list.sort(key=lambda item: item[0])
        target_path = models_dir / base_name

        # Skip if already present and verified
        if target_path.is_file():
            expected = checksums.get(base_name)
            if not expected or sha256_file(target_path) == expected:
                if not quiet:
                    print(f"[ok] Verified existing {base_name}")
                assembled.append(target_path)
                continue

        # Check contiguous numbering (001..N) and expected checksummed parts
        expected_part_nums = sorted(
            int(m.group(2))
            for name in checksums
            for m in [part_re.match(name)]
            if m and m.group(1) == base_name
        )
        found_part_nums = [num for num, _ in part_list]
        if expected_part_nums:
            missing_nums = [n for n in expected_part_nums if n not in found_part_nums]
            if missing_nums:
                missing_names = ", ".join(f"{base_name}.part_{n:03d}" for n in missing_nums)
                raise RuntimeError(f"Missing required model chunk(s) for {base_name}: {missing_names}")
        else:
            contiguous = list(range(1, found_part_nums[-1] + 1))
            missing_nums = [n for n in contiguous if n not in found_part_nums]
            if missing_nums:
                missing_names = ", ".join(f"{base_name}.part_{n:03d}" for n in missing_nums)
                raise RuntimeError(f"Non-contiguous model chunk(s) missing for {base_name}: {missing_names}")

        # Verify each part before merging
        for _, part_path in part_list:
            expected_part = checksums.get(part_path.name)
            if expected_part and sha256_file(part_path) != expected_part:
                raise RuntimeError(f"SHA-256 mismatch on chunk {part_path.name}")

        with open(target_path, "wb") as out:
            for _, part_path in part_list:
                out.write(part_path.read_bytes())

        expected_full = checksums.get(base_name)
        actual_full = sha256_file(target_path)
        if expected_full and actual_full != expected_full:
            target_path.unlink(missing_ok=True)
            raise RuntimeError(
                f"Reassembled {base_name} failed SHA-256 check (expected {expected_full}, got {actual_full})"
            )

        if not quiet:
            print(f"[ok] Reassembled {base_name} from {len(part_list)} chunks (SHA-256 verified)")
        assembled.append(target_path)

    return assembled


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Split or reassemble ONNX model weights & voice archives into Drive-safe "
            "<=8 MB chunks (below the hard 10 MB per-file Drive download limit)."
        )
    )
    parser.add_argument(
        "--models-dir",
        default=str(Path(__file__).resolve().parent),
        help="Directory containing model chunks and SHA256SUMS.txt",
    )
    parser.add_argument(
        "--split",
        nargs="+",
        default=None,
        help="One or more large model/voice files to split into Drive-safe .part_XXX chunks",
    )
    parser.add_argument(
        "--chunk-mb",
        type=float,
        default=DEFAULT_CHUNK_MB,
        help=f"Chunk size in MB when splitting (default: {DEFAULT_CHUNK_MB:g}; warns if > {DRIVE_SAFE_MAX_CHUNK_MB:g})",
    )
    parser.add_argument(
        "--remove-original",
        action="store_true",
        help="Remove each unsplit original file after chunks and SHA256SUMS.txt are written",
    )
    parser.add_argument("--quiet", action="store_true", help="Suppress informational output")
    args = parser.parse_args(argv)

    models_dir = Path(args.models_dir).resolve()
    models_dir.mkdir(parents=True, exist_ok=True)

    if args.split:
        for raw_target in args.split:
            target_path = Path(raw_target).resolve()
            parts = split_model_file(
                target_path,
                models_dir,
                chunk_mb=args.chunk_mb,
                remove_original=bool(args.remove_original),
            )
            if not args.quiet:
                max_mb = max((p.stat().st_size for p in parts), default=0) / (1024 * 1024)
                removed_note = " (original removed)" if args.remove_original else ""
                print(
                    f"[ok] Split {target_path.name} into {len(parts)} chunks "
                    f"(max {max_mb:.2f} MB) + updated SHA256SUMS.txt{removed_note}"
                )
    else:
        assembled = reassemble_all_models(models_dir, quiet=args.quiet)
        if not args.quiet and not assembled:
            print(f"[info] No .part_XXX chunks found in {models_dir}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
