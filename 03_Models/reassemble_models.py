#!/usr/bin/env python3
"""
AvESLuTion Voice — Drive-Safe ONNX Model Chunker & Reassembler (Pure Python).

Splits any ONNX weight file larger than 25 MB into Drive-friendly `.part_001`,
`.part_002`, ... chunks with SHA-256 verification (`SHA256SUMS.txt`), and
reassembles them deterministically inside air-gapped cloud VMs with zero extra deps.

Usage:
  # Split a large model before uploading to Google Drive:
  python3 03_Models/reassemble_models.py --split 03_Models/kokoro-v1.0.onnx --chunk-mb 24

  # Reassemble & verify all split models inside an air-gapped VM:
  python3 03_Models/reassemble_models.py --models-dir 03_Models
"""

from __future__ import annotations

import argparse
import hashlib
import re
from pathlib import Path
from typing import Dict, List, Optional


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


def split_model_file(target_file: Path, models_dir: Path, chunk_mb: float = 24.0) -> List[Path]:
    if not target_file.is_file():
        raise FileNotFoundError(f"Model file not found: {target_file}")

    chunk_bytes = max(1024, int(chunk_mb * 1024 * 1024))
    sums_path = models_dir / "SHA256SUMS.txt"
    checksums = load_checksums(sums_path)
    checksums[target_file.name] = sha256_file(target_file)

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

    for base_name, part_list in grouped.items():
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
    parser = argparse.ArgumentParser(description="Split or reassemble >25 MB ONNX model weights for Google Drive.")
    parser.add_argument("--models-dir", default=str(Path(__file__).resolve().parent), help="Directory containing model chunks")
    parser.add_argument("--split", default=None, help="Split a large model file into Drive-safe .part_XXX chunks")
    parser.add_argument("--chunk-mb", type=float, default=24.0, help="Chunk size in MB when splitting (default: 24)")
    parser.add_argument("--quiet", action="store_true", help="Suppress informational output")
    args = parser.parse_args(argv)

    models_dir = Path(args.models_dir).resolve()
    models_dir.mkdir(parents=True, exist_ok=True)

    if args.split:
        parts = split_model_file(Path(args.split).resolve(), models_dir, chunk_mb=args.chunk_mb)
        if not args.quiet:
            print(f"[ok] Split {args.split} into {len(parts)} chunks + updated SHA256SUMS.txt")
    else:
        assembled = reassemble_all_models(models_dir, quiet=args.quiet)
        if not args.quiet and not assembled:
            print(f"[info] No .part_XXX chunks found in {models_dir}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
