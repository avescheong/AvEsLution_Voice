#!/usr/bin/env python3
"""
AvESLuTion Voice — Headless Agent-Callable Python 3.11 Voiceover CLI (v1.1.2).

Two-Tier Voice Architecture:
  - Tier 1 (Primary — Best Broadcast Quality):
      * `--engine ingest`: Ingests pre-rendered per-turn Studio WAV/MP3 takes
        (from Gemini native Studio TTS or a local F5-TTS workstation) via
        `audioFile` in `vo_job.json` or `--ingest-dir <folder>` and runs the
        full finishing pipeline (silence trim, pauses, multi-speaker stitch,
        acoustic RMS SRT, true ITU-R BS.1770 LUFS `studio` mastering,
        `cues.json`, and Drive-safe `vo_result_pack.zip`).
      * `--engine f5-tts`: Local zero-shot F5-TTS neural workstation.
  - Tier 2 (Fallback — Upgraded Air-Gapped CPU ONNX):
      * `--engine onnx`: Kokoro-82M v1.0 ONNX (FP16/INT8/FP32) with pure-Python
        stressed dictionary G2P (`cmudict_ipa.json.gz` + `zh_pinyin_ipa.json.gz`).

Example:
    python3 scripts/vo_cli.py \\
      --input 01_Inputs/sample_job.json \\
      --engine auto \\
      --lufs -16 \\
      --out-dir 02_Outputs/episode_01/ \\
      --pack-zip
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from vo_dsp import (  # noqa: E402
    TARGET_SAMPLE_RATE,
    DialogueTurn,
    apply_edge_fade,
    auto_tag_script_offline,
    build_prosody_chunks,
    build_srt_from_cues,
    decode_audio_to_24k_mono_wav,
    detect_language,
    detect_speech_bounds,
    extract_turn_tag_pause_ms,
    master_audio_lufs,
    parse_dialogue_script,
    read_wav_mono_f32,
    resolve_voice_alias,
    shape_wav_with_ffmpeg,
    strip_expression_tags,
    trim_chunk_silence,
    write_wav_mono_16bit,
)
from vo_onnx_engine import OnnxTtsBackend  # noqa: E402

APP_VERSION = "1.1.2"
DRIVE_PACK_MAX_BYTES = int(9.5 * 1024 * 1024)
INGEST_AUDIO_EXTS = (".wav", ".mp3", ".m4a", ".ogg", ".flac")

VOICE_STEM_MAP: Dict[str, str] = {
    "OfflineQuentin": "quentin",
    "OfflineFemale": "clara",
    "OfflineMale": "miles",
    "ElderMan": "arthur",
}

GEMINI_PREBUILT_MAP: Dict[str, str] = {
    "OfflineQuentin": "Charon",
    "OfflineFemale": "Kore",
    "OfflineMale": "Puck",
    "ElderMan": "Charon",
    "ElderWoman": "Kore",
    "TeenMale": "Puck",
    "TeenFemale": "Zephyr",
    "ChildBoy": "Puck",
    "ChildGirl": "Zephyr",
    "Kore": "Kore",
    "Puck": "Puck",
    "Charon": "Charon",
    "Fenrir": "Fenrir",
    "Zephyr": "Zephyr",
}


def resolve_local_f5_paths(repo_root: Path = REPO_ROOT) -> Optional[Dict[str, Path]]:
    """Checks for installed F5-TTS venv + hf_cache under offline_voices/engine/."""
    env_dir = os.environ.get("AVESLUTION_OFFLINE_VOICES_DIR", "").strip()
    roots = [Path(env_dir)] if env_dir else []
    roots.append(repo_root / "offline_voices")

    env_python = os.environ.get("AVESLUTION_ARTHUR_PYTHON", "").strip()
    env_hf = os.environ.get("AVESLUTION_HF_CACHE", "").strip()

    for voice_root in roots:
        if not voice_root.is_dir():
            continue
        engine_dir = voice_root / "engine"
        arthur_dir = voice_root / "arthur"
        py_candidates = [
            *([] if not env_python else [Path(env_python)]),
            engine_dir / "venv" / "bin" / "python",
            engine_dir / "venv" / "bin" / "python3",
            engine_dir / "venv" / "Scripts" / "python.exe",
            arthur_dir / "venv" / "bin" / "python",
            arthur_dir / "venv" / "Scripts" / "python.exe",
        ]
        py_exe = next((p for p in py_candidates if p.is_file()), None)
        hf_candidates = [
            *([] if not env_hf else [Path(env_hf)]),
            engine_dir / "hf_cache",
            arthur_dir / "hf_cache",
        ]
        hf_dir = next((d for d in hf_candidates if (d / "hub").is_dir()), None)
        worker = repo_root / "scripts" / "arthur_f5_worker.py"
        if py_exe and hf_dir and worker.is_file() and (arthur_dir / "arthur_ref.wav").is_file():
            return {
                "python": py_exe,
                "hf_cache": hf_dir,
                "arthur_dir": arthur_dir,
                "voice_root": voice_root,
                "worker": worker,
            }
    return None


def resolve_voice_stem(
    voice_name: str,
    language: str,
    repo_root: Path = REPO_ROOT,
) -> Tuple[Optional[Path], str]:
    """Resolves symmetric EN/ZH reference stem + transcript from offline_voices/<voice>/."""
    key = VOICE_STEM_MAP.get(voice_name, "quentin")
    stem_dir = repo_root / "offline_voices" / key
    suffix = "_zh" if language == "zh" else ""
    candidates = [
        (stem_dir / f"{key}_ref{suffix}.wav", stem_dir / f"{key}_ref{suffix}.txt"),
        (stem_dir / f"{key}_ref.wav", stem_dir / f"{key}_ref.txt"),
    ]
    for wav_p, txt_p in candidates:
        if wav_p.is_file():
            ref_text = txt_p.read_text(encoding="utf-8").strip() if txt_p.is_file() else ""
            return wav_p, ref_text
    return None, ""


def resolve_bundled_clip(
    voice_name: str,
    language: str,
    style_id: str,
    repo_root: Path = REPO_ROOT,
) -> Optional[Path]:
    """Finds the matching pre-mastered studio clip under public/offline-voices/."""
    key = VOICE_STEM_MAP.get(voice_name, "quentin")
    clips_dir = repo_root / "public" / "offline-voices"
    candidates = [
        clips_dir / f"{key}-{language}-{style_id}.wav",
        clips_dir / f"{key}-{language}-documentary.wav",
        clips_dir / f"{key}-en-documentary.wav",
    ]
    for cand in candidates:
        if cand.is_file():
            return cand
    stem_wav, _ = resolve_voice_stem(voice_name, language, repo_root)
    return stem_wav


class F5WorkerClient:
    """Thin persistent JSON-line client around scripts/arthur_f5_worker.py."""

    def __init__(self, paths: Dict[str, Path]) -> None:
        self.paths = paths
        self._proc: Optional[subprocess.Popen[str]] = None
        self._stderr_tail: Deque[str] = deque(maxlen=40)
        self._stderr_thread: Optional[threading.Thread] = None

    def _drain_stderr(self, pipe: Any) -> None:
        try:
            for line in pipe:
                text = line.strip()
                if text:
                    self._stderr_tail.append(text)
        except Exception:
            pass

    def _stderr_summary(self) -> str:
        if not self._stderr_tail:
            return ""
        return " | stderr: " + " ; ".join(list(self._stderr_tail)[-4:])

    def start(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            return
        self._stderr_tail.clear()
        env = dict(os.environ)
        env["HF_HOME"] = str(self.paths["hf_cache"])
        env["HF_HUB_OFFLINE"] = "1"
        env["TRANSFORMERS_OFFLINE"] = "1"
        env["PYTHONIOENCODING"] = "utf-8"
        self._proc = subprocess.Popen(
            [str(self.paths["python"]), "-u", str(self.paths["worker"]), str(self.paths["arthur_dir"])],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            env=env,
        )
        if self._proc.stderr is not None:
            self._stderr_thread = threading.Thread(
                target=self._drain_stderr,
                args=(self._proc.stderr,),
                daemon=True,
            )
            self._stderr_thread.start()
        assert self._proc.stdout is not None
        ready_line = self._proc.stdout.readline().strip()
        if not ready_line:
            raise RuntimeError(f"F5-TTS worker exited before ready.{self._stderr_summary()}")
        msg = json.loads(ready_line)
        if msg.get("event") != "ready":
            raise RuntimeError(msg.get("error") or f"F5-TTS worker failed to start.{self._stderr_summary()}")

    def infer(
        self,
        text: str,
        output_wav: Path,
        speed: float,
        ref_wav: Optional[Path] = None,
        ref_text: str = "",
    ) -> None:
        self.start()
        assert self._proc is not None and self._proc.stdin is not None and self._proc.stdout is not None
        req_id = f"cli-{int(time.time() * 1000)}"
        payload = {
            "id": req_id,
            "text": text,
            "outputFile": str(output_wav),
            "speed": speed,
            "nfeStep": 32,
            "refWav": str(ref_wav) if ref_wav else "",
            "refText": ref_text,
        }
        self._proc.stdin.write(json.dumps(payload, ensure_ascii=False) + "\n")
        self._proc.stdin.flush()
        resp_line = self._proc.stdout.readline().strip()
        if not resp_line:
            raise RuntimeError(f"F5-TTS worker closed unexpectedly.{self._stderr_summary()}")
        resp = json.loads(resp_line)
        if not resp.get("ok"):
            raise RuntimeError(resp.get("error") or f"F5-TTS inference failed.{self._stderr_summary()}")

    def close(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._proc.kill()
        self._proc = None


def synthesize_gemini_rest(
    text: str,
    voice_name: str,
    language: str,
    style_id: str,
    api_key: str,
    out_wav: Path,
) -> None:
    """Zero-dependency Gemini TTS REST fallback (used only when --engine gemini/auto + key + internet)."""
    prebuilt = GEMINI_PREBUILT_MAP.get(voice_name, "Charon")
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-3.8-flash-lite-tts:generateContent?key={api_key}"
    )
    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": text,
                        "speechMetadata": {
                            "style": f"Natural {style_id} narration in {'Mandarin Chinese' if language == 'zh' else 'English'}.",
                        },
                    }
                ],
            }
        ],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": prebuilt},
                }
            },
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    parts = payload["candidates"][0]["content"]["parts"]
    b64 = parts[0]["inlineData"]["data"]
    raw = base64.b64decode(b64)
    if raw[:4] == b"RIFF":
        out_wav.write_bytes(raw)
    else:
        # Raw 16-bit 24 kHz mono PCM -> wrap in WAV
        import array as _arr

        pcm = _arr.array("h")
        pcm.frombytes(raw[: len(raw) - (len(raw) % 2)])
        write_wav_mono_16bit(out_wav, [s / 32768.0 for s in pcm], TARGET_SAMPLE_RATE)


def _natural_sort_key(path: Path) -> List[Any]:
    parts = re.split(r"(\d+)", path.name.lower())
    return [int(p) if p.isdigit() else p for p in parts]


def _resolve_ingest_audio_path(
    raw_path: Optional[str],
    input_dir: Optional[Path],
    ingest_dir: Optional[Path],
    repo_root: Path,
) -> Optional[str]:
    if not raw_path:
        return None
    p = Path(raw_path)
    if p.is_absolute():
        return str(p)
    for base in (input_dir, ingest_dir, repo_root):
        if base is not None:
            cand = (base / p).resolve()
            if cand.is_file():
                return str(cand)
    return str(((input_dir or repo_root) / p).resolve())


def _discover_ingest_files(ingest_dir: Path) -> List[Path]:
    if not ingest_dir.is_dir():
        raise FileNotFoundError(f"Ingest directory not found: {ingest_dir}")
    files = [
        p
        for p in ingest_dir.iterdir()
        if p.is_file() and p.suffix.lower() in INGEST_AUDIO_EXTS
    ]
    files.sort(key=_natural_sort_key)
    return files


def load_job_input(
    input_path: Optional[Path],
    cli_voice: Optional[str],
    cli_lang: Optional[str],
    cli_style: Optional[str],
    cli_lufs: Optional[float],
    cli_mastering: Optional[str],
    cli_auto_tag: Optional[str],
    cli_ref_wav: Optional[Path],
    cli_ref_text: Optional[str],
    cli_ingest_dir: Optional[Path] = None,
    repo_root: Path = REPO_ROOT,
) -> Dict[str, Any]:
    """Loads either a structured vo_job.json, plain-text script (.txt/.md), or --ingest-dir takes."""
    job: Dict[str, Any]
    input_dir: Optional[Path] = None

    if input_path is not None:
        if not input_path.is_file():
            raise FileNotFoundError(f"Input file not found: {input_path}")
        input_dir = input_path.parent
        if input_path.suffix.lower() == ".json":
            job = json.loads(input_path.read_text(encoding="utf-8"))
        else:
            raw_text = input_path.read_text(encoding="utf-8").strip()
            job = {
                "title": input_path.stem.replace("_", " ").replace("-", " ").title(),
                "script": raw_text,
            }
    elif cli_ingest_dir is not None:
        job = {
            "title": cli_ingest_dir.name.replace("_", " ").replace("-", " ").title(),
        }
    else:
        raise ValueError("Provide --input <vo_job.json|script.txt> and/or --ingest-dir <folder>.")

    voice = resolve_voice_alias(cli_voice or str(job.get("voiceName", "OfflineQuentin")))
    style = str(cli_style or job.get("styleId") or "documentary").lower()
    language = str(cli_lang or job.get("language") or detect_language(str(job.get("script", "")), "en")).lower()
    target_lufs = float(cli_lufs if cli_lufs is not None else job.get("targetLufs", -16.0))
    mastering = str(cli_mastering or job.get("masteringPreset") or "studio").lower()
    auto_tag = str(cli_auto_tag or job.get("autoTagIntensity") or "none").lower()
    base_speed = float(job.get("speed", 1.0))
    base_pitch = float(job.get("pitchSemitones", 0.0))

    custom_ref = job.get("customVoiceRef") if isinstance(job.get("customVoiceRef"), dict) else None
    ref_wav_path = str(cli_ref_wav) if cli_ref_wav else (custom_ref.get("wavPath") if custom_ref else None)
    ref_wav_b64 = custom_ref.get("wavBase64") if custom_ref else None
    ref_text = cli_ref_text if cli_ref_text is not None else (custom_ref.get("transcript", "") if custom_ref else "")

    job_ingest_dir_raw = job.get("ingestDir")
    effective_ingest_dir = cli_ingest_dir
    if effective_ingest_dir is None and isinstance(job_ingest_dir_raw, str) and job_ingest_dir_raw.strip():
        cand = Path(job_ingest_dir_raw.strip())
        if not cand.is_absolute() and input_dir is not None:
            cand = (input_dir / cand).resolve()
        effective_ingest_dir = cand

    turns: List[DialogueTurn] = []
    if isinstance(job.get("turns"), list) and job["turns"]:
        for t in job["turns"]:
            t_text = str(t.get("text", "")).strip()
            raw_audio = t.get("audioFile") or t.get("audioPath")
            if not t_text and not raw_audio:
                continue
            t_speaker = str(t.get("speaker") or t.get("voiceName") or voice)
            t_voice = resolve_voice_alias(str(t.get("voiceName") or t_speaker), voice)
            t_lang = str(t.get("language") or detect_language(t_text, language)).lower()
            t_style = str(t.get("styleId") or style).lower()
            t_pause = int(t.get("pauseAfterMs", 320))
            resolved_audio = _resolve_ingest_audio_path(
                str(raw_audio) if raw_audio else None,
                input_dir=input_dir,
                ingest_dir=effective_ingest_dir,
                repo_root=repo_root,
            )
            turns.append(
                DialogueTurn(
                    speaker_label=t_speaker,
                    voice_name=t_voice,
                    text=t_text or Path(str(raw_audio)).stem.replace("_", " "),
                    language=t_lang,
                    style_id=t_style,
                    pause_after_ms=t_pause,
                    ref_wav=t.get("refWav") or ref_wav_path,
                    ref_text=t.get("refText") or ref_text,
                    audio_file=resolved_audio,
                )
            )
    elif str(job.get("script", "")).strip():
        script_text = str(job.get("script", "")).strip()
        turns = parse_dialogue_script(
            script_text,
            default_voice=voice,
            default_language=language,
            default_style=style,
        )
        for t in turns:
            if ref_wav_path:
                t.ref_wav = ref_wav_path
            if ref_text:
                t.ref_text = ref_text

    # Bind audio files from --ingest-dir (e.g. turn_01.wav, turn_02.mp3, ...)
    if effective_ingest_dir is not None:
        ingest_files = _discover_ingest_files(effective_ingest_dir)
        if not turns:
            for idx, audio_p in enumerate(ingest_files, start=1):
                turns.append(
                    DialogueTurn(
                        speaker_label=voice,
                        voice_name=voice,
                        text=f"Turn {idx:02d}",
                        language=language,
                        style_id=style,
                        pause_after_ms=320,
                        audio_file=str(audio_p.resolve()),
                    )
                )
        else:
            stem_lookup = {p.stem.lower(): p for p in ingest_files}
            for idx, turn in enumerate(turns, start=1):
                if turn.audio_file:
                    continue
                matched: Optional[Path] = None
                for key in (f"turn_{idx:02d}", f"turn_{idx}", f"seg_{idx:02d}", f"{idx:02d}", f"{idx}"):
                    if key in stem_lookup:
                        matched = stem_lookup[key]
                        break
                if matched is None and idx - 1 < len(ingest_files):
                    matched = ingest_files[idx - 1]
                if matched is not None:
                    turn.audio_file = str(matched.resolve())

    if not turns:
        raise ValueError("Input job contains no script, turns, or ingest audio files.")

    return {
        "jobId": str(job.get("jobId") or f"vo-{int(time.time())}"),
        "title": str(job.get("title") or (input_path.stem if input_path else "AvESLuTion Voice Episode")),
        "voiceName": voice,
        "language": language,
        "styleId": style,
        "targetLufs": target_lufs,
        "masteringPreset": mastering,
        "autoTagIntensity": auto_tag,
        "baseSpeed": base_speed,
        "basePitchSemitones": base_pitch,
        "customRefWavBase64": ref_wav_b64,
        "customRefText": ref_text,
        "ingestDir": str(effective_ingest_dir) if effective_ingest_dir else None,
        "turns": turns,
    }


def write_windows_safe_zip(zip_path: Path, files: List[Tuple[str, Path]]) -> None:
    """Packages output artifacts into a Windows-safe ZIP (external_attr = 0x20)."""
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for arcname, disk_path in files:
            if not disk_path.is_file():
                continue
            info = zipfile.ZipInfo(arcname)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0x20  # Windows FILE_ATTRIBUTE_ARCHIVE
            zf.writestr(info, disk_path.read_bytes())


def run_vo_pipeline(
    input_path: Optional[Path],
    out_dir: Path,
    engine: str = "auto",
    voice: Optional[str] = None,
    language: Optional[str] = None,
    style: Optional[str] = None,
    lufs: Optional[float] = None,
    mastering: Optional[str] = None,
    auto_tag: Optional[str] = None,
    ref_wav: Optional[Path] = None,
    ref_text: Optional[str] = None,
    models_dir: Optional[Path] = None,
    ingest_dir: Optional[Path] = None,
    pack_zip: bool = False,
    pack_mp3_only: bool = False,
    strict_neural: bool = False,
    repo_root: Path = REPO_ROOT,
) -> Dict[str, Any]:
    job = load_job_input(
        input_path=input_path,
        cli_voice=voice,
        cli_lang=language,
        cli_style=style,
        cli_lufs=lufs,
        cli_mastering=mastering,
        cli_auto_tag=auto_tag,
        cli_ref_wav=ref_wav,
        cli_ref_text=ref_text,
        cli_ingest_dir=ingest_dir,
        repo_root=repo_root,
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    models_root = models_dir or (repo_root / "03_Models")

    has_ingest_audio = all(bool(t.audio_file) for t in job["turns"]) and len(job["turns"]) > 0
    f5_paths = resolve_local_f5_paths(repo_root)
    onnx_backend = OnnxTtsBackend(models_root)
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()

    selected_engine = engine.lower()
    if selected_engine == "auto":
        if has_ingest_audio:
            selected_engine = "ingest"
        elif f5_paths is not None:
            selected_engine = "f5-tts"
        elif onnx_backend.is_ready:
            selected_engine = "onnx"
        elif gemini_key and gemini_key != "MY_GEMINI_API_KEY":
            selected_engine = "gemini"
        else:
            if strict_neural:
                raise RuntimeError(
                    "No neural TTS engine available (no ingest audio files, no offline_voices/engine F5-TTS, "
                    "no 03_Models/*.onnx weights + onnxruntime, and no GEMINI_API_KEY)."
                )
            selected_engine = "bundled"
    elif selected_engine == "ingest":
        missing = [idx for idx, t in enumerate(job["turns"], start=1) if not t.audio_file or not Path(t.audio_file).is_file()]
        if missing:
            raise FileNotFoundError(
                f"Requested --engine ingest, but audioFile is missing or unreadable for turn(s): {missing}"
            )
    elif selected_engine == "f5-tts" and f5_paths is None:
        raise RuntimeError("Requested --engine f5-tts, but offline_voices/engine/ is not installed.")
    elif selected_engine == "onnx" and not onnx_backend.is_ready:
        if strict_neural:
            raise RuntimeError(f"Requested --engine onnx, but not ready: {onnx_backend.info.get('reason')}")
        # Graceful fallback when running smoke test without uploaded 03_Models weights
        selected_engine = "bundled"
    elif selected_engine == "gemini" and (not gemini_key or gemini_key == "MY_GEMINI_API_KEY"):
        raise RuntimeError("Requested --engine gemini, but GEMINI_API_KEY is not set.")

    f5_client = F5WorkerClient(f5_paths) if (selected_engine == "f5-tts" and f5_paths) else None
    temp_dir = Path(tempfile.mkdtemp(prefix="aveslution_vo_"))
    embedded_ref_wav: Optional[Path] = None

    try:
        if job.get("customRefWavBase64"):
            raw_ref = base64.b64decode(job["customRefWavBase64"])
            embedded_ref_wav = temp_dir / "custom_clone_ref.wav"
            embedded_ref_wav.write_bytes(raw_ref)

        merged_samples: List[float] = []
        cues: List[Dict[str, Any]] = []
        seg_files: List[Path] = []
        seg_index = 0
        cursor_sec = 0.0
        multi_speaker = len({t.speaker_label for t in job["turns"]}) > 1

        total_turns = len(job["turns"])
        for turn_idx, turn in enumerate(job["turns"]):
            is_last_turn = turn_idx == total_turns - 1
            if selected_engine == "ingest":
                seg_index += 1
                assert turn.audio_file is not None
                src_audio = Path(turn.audio_file)
                raw_wav = temp_dir / f"raw_{seg_index:02d}.wav"
                shaped_wav = out_dir / f"seg_{seg_index:02d}.wav"

                decode_audio_to_24k_mono_wav(src_audio, raw_wav, sample_rate=TARGET_SAMPLE_RATE)
                shape_wav_with_ffmpeg(
                    raw_wav,
                    shaped_wav,
                    speed=job["baseSpeed"],
                    pitch_semitones=job["basePitchSemitones"],
                    gain=1.0,
                    sample_rate=TARGET_SAMPLE_RATE,
                )

                seg_samples, seg_sr = read_wav_mono_f32(shaped_wav)
                if seg_sr != TARGET_SAMPLE_RATE and shutil.which("ffmpeg"):
                    resampled = temp_dir / f"rs_{seg_index:02d}.wav"
                    shape_wav_with_ffmpeg(shaped_wav, resampled, sample_rate=TARGET_SAMPLE_RATE)
                    shutil.move(str(resampled), str(shaped_wav))
                    seg_samples, seg_sr = read_wav_mono_f32(shaped_wav)

                # Trim excessive leading/trailing silence (>150 ms) before explicit pause insertion
                seg_samples = trim_chunk_silence(seg_samples, seg_sr, max_edge_silence_ms=150)
                seg_samples = apply_edge_fade(seg_samples, seg_sr, fade_in_ms=10, fade_out_ms=14)
                write_wav_mono_16bit(shaped_wav, seg_samples, seg_sr)
                seg_files.append(shaped_wav)

                onset_sec, offset_sec = detect_speech_bounds(seg_samples, seg_sr)
                seg_dur = len(seg_samples) / float(seg_sr)
                cues.append(
                    {
                        "index": seg_index,
                        "segmentFile": shaped_wav.name,
                        "sourceAudio": src_audio.name,
                        "speaker": turn.speaker_label,
                        "voiceName": turn.voice_name,
                        "language": turn.language,
                        "styleId": turn.style_id,
                        "text": strip_expression_tags(turn.text),
                        "rawStartSec": round(cursor_sec, 3),
                        "rawEndSec": round(cursor_sec + seg_dur, 3),
                        "startSec": round(cursor_sec + onset_sec, 3),
                        "endSec": round(cursor_sec + offset_sec, 3),
                        "durationSec": round(seg_dur, 3),
                    }
                )

                merged_samples.extend(seg_samples)
                cursor_sec += seg_dur

                if not is_last_turn:
                    tag_pause_ms = extract_turn_tag_pause_ms(turn.text)
                    pause_ms = max(turn.pause_after_ms, tag_pause_ms)
                    if pause_ms > 0:
                        gap_len = int(round(TARGET_SAMPLE_RATE * pause_ms / 1000.0))
                        merged_samples.extend([0.0] * gap_len)
                        cursor_sec += gap_len / float(TARGET_SAMPLE_RATE)
                continue

            turn_text = turn.text
            if job["autoTagIntensity"] in ("subtle", "natural", "expressive"):
                turn_text = auto_tag_script_offline(
                    turn_text,
                    language=turn.language,
                    style_id=turn.style_id,
                    intensity=job["autoTagIntensity"],
                )

            chunks = build_prosody_chunks(
                turn_text,
                language=turn.language,
                style_id=turn.style_id,
                base_speed=job["baseSpeed"],
            )

            for c_idx, chunk in enumerate(chunks):
                seg_index += 1
                raw_wav = temp_dir / f"raw_{seg_index:02d}.wav"
                shaped_wav = out_dir / f"seg_{seg_index:02d}.wav"

                if selected_engine == "f5-tts" and f5_client is not None:
                    use_ref_wav: Optional[Path] = None
                    use_ref_text = ""
                    if turn.ref_wav and Path(turn.ref_wav).is_file():
                        use_ref_wav = Path(turn.ref_wav)
                        use_ref_text = turn.ref_text or ""
                    elif embedded_ref_wav is not None:
                        use_ref_wav = embedded_ref_wav
                        use_ref_text = job.get("customRefText", "")
                    else:
                        use_ref_wav, use_ref_text = resolve_voice_stem(turn.voice_name, turn.language, repo_root)
                    f5_client.infer(
                        text=chunk.text,
                        output_wav=raw_wav,
                        speed=chunk.speed,
                        ref_wav=use_ref_wav,
                        ref_text=use_ref_text,
                    )
                elif selected_engine == "onnx":
                    samples_onnx, sr_onnx = onnx_backend.synthesize(
                        text=chunk.text,
                        voice_name=turn.voice_name,
                        language=turn.language,
                        speed=chunk.speed,
                    )
                    write_wav_mono_16bit(raw_wav, samples_onnx, sr_onnx)
                elif selected_engine == "gemini":
                    synthesize_gemini_rest(
                        text=chunk.text,
                        voice_name=turn.voice_name,
                        language=turn.language,
                        style_id=turn.style_id,
                        api_key=gemini_key,
                        out_wav=raw_wav,
                    )
                else:
                    # Bundled offline clip / reference stem fallback
                    bundled = resolve_bundled_clip(turn.voice_name, turn.language, turn.style_id, repo_root)
                    if bundled is None or not bundled.is_file():
                        raise FileNotFoundError(
                            f"No bundled offline clip found for voice={turn.voice_name}, lang={turn.language}"
                        )
                    shutil.copyfile(bundled, raw_wav)

                total_pitch = round(job["basePitchSemitones"] + chunk.pitch_semitones, 2)
                speed_for_dsp = 1.0 if selected_engine in ("f5-tts", "onnx") else chunk.speed
                shape_wav_with_ffmpeg(
                    raw_wav,
                    shaped_wav,
                    speed=speed_for_dsp,
                    pitch_semitones=total_pitch,
                    gain=chunk.gain,
                    sample_rate=TARGET_SAMPLE_RATE,
                )

                seg_samples, seg_sr = read_wav_mono_f32(shaped_wav)
                if seg_sr != TARGET_SAMPLE_RATE and shutil.which("ffmpeg"):
                    resampled = temp_dir / f"rs_{seg_index:02d}.wav"
                    shape_wav_with_ffmpeg(shaped_wav, resampled, sample_rate=TARGET_SAMPLE_RATE)
                    shutil.move(str(resampled), str(shaped_wav))
                    seg_samples, seg_sr = read_wav_mono_f32(shaped_wav)

                # Trim excessive leading/trailing silence (>150 ms) to keep pacing tight
                seg_samples = trim_chunk_silence(seg_samples, seg_sr, max_edge_silence_ms=150)
                seg_samples = apply_edge_fade(
                    seg_samples,
                    seg_sr,
                    fade_in_ms=10,
                    fade_out_ms=max(12, chunk.fade_out_ms),
                )
                write_wav_mono_16bit(shaped_wav, seg_samples, seg_sr)
                seg_files.append(shaped_wav)

                onset_sec, offset_sec = detect_speech_bounds(seg_samples, seg_sr)
                seg_dur = len(seg_samples) / float(seg_sr)
                cues.append(
                    {
                        "index": seg_index,
                        "segmentFile": shaped_wav.name,
                        "speaker": turn.speaker_label,
                        "voiceName": turn.voice_name,
                        "language": turn.language,
                        "styleId": turn.style_id,
                        "text": strip_expression_tags(chunk.text),
                        "rawStartSec": round(cursor_sec, 3),
                        "rawEndSec": round(cursor_sec + seg_dur, 3),
                        "startSec": round(cursor_sec + onset_sec, 3),
                        "endSec": round(cursor_sec + offset_sec, 3),
                        "durationSec": round(seg_dur, 3),
                    }
                )

                merged_samples.extend(seg_samples)
                cursor_sec += seg_dur

                # Pause between chunks / speaker turns (skip dead silence after very last turn)
                is_last_chunk_of_turn = c_idx == len(chunks) - 1
                pause_ms = (
                    0
                    if (is_last_chunk_of_turn and is_last_turn)
                    else (turn.pause_after_ms if is_last_chunk_of_turn else chunk.pause_after_ms)
                )
                if pause_ms > 0:
                    gap_len = int(round(TARGET_SAMPLE_RATE * pause_ms / 1000.0))
                    merged_samples.extend([0.0] * gap_len)
                    cursor_sec += gap_len / float(TARGET_SAMPLE_RATE)

        raw_master_wav = temp_dir / "master_raw.wav"
        write_wav_mono_16bit(raw_master_wav, merged_samples, TARGET_SAMPLE_RATE)

        master_wav = out_dir / "master_vo.wav"
        master_mp3 = out_dir / "master_vo.mp3"
        mastering_info = master_audio_lufs(
            in_wav=raw_master_wav,
            out_wav=master_wav,
            out_mp3=master_mp3,
            mastering_preset=job["masteringPreset"],
            target_lufs=job["targetLufs"],
            true_peak_db=-1.0,
            sample_rate=TARGET_SAMPLE_RATE,
        )

        srt_text = build_srt_from_cues(cues, include_speakers=multi_speaker)
        master_srt = out_dir / "master_vo.srt"
        master_srt.write_text(srt_text, encoding="utf-8")

        final_samples, final_sr = read_wav_mono_f32(master_wav)
        final_dur = round(len(final_samples) / float(final_sr), 3)

        engine_tier = (
            "tier1-primary"
            if selected_engine in ("ingest", "f5-tts")
            else ("tier2-fallback" if selected_engine == "onnx" else "fallback")
        )

        manifest: Dict[str, Any] = {
            "brand": "AvESLuTion Voice",
            "version": APP_VERSION,
            "schemaVersion": 2,
            "jobId": job["jobId"],
            "title": job["title"],
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "engineRequested": engine,
            "engineUsed": selected_engine,
            "engineTier": engine_tier,
            "voiceName": job["voiceName"],
            "language": job["language"],
            "styleId": job["styleId"],
            "sampleRate": final_sr,
            "durationSec": final_dur,
            "mastering": mastering_info,
            "files": {
                "masterWav": master_wav.name,
                "masterMp3": master_mp3.name if master_mp3.is_file() else None,
                "masterSrt": master_srt.name,
                "segments": [p.name for p in seg_files],
            },
            "cues": cues,
        }

        cues_path = out_dir / "cues.json"
        cues_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        if pack_zip:
            zip_path = out_dir / "vo_result_pack.zip"
            use_mp3_only = bool(pack_mp3_only and master_mp3.is_file())
            pack_mode = "mp3-only" if use_mp3_only else ("wav+mp3" if master_mp3.is_file() else "wav-only")

            def _build_pack(mp3_only_flag: bool) -> int:
                entries: List[Tuple[str, Path]] = []
                if mp3_only_flag and master_mp3.is_file():
                    entries.append(("master_vo.mp3", master_mp3))
                else:
                    entries.append(("master_vo.wav", master_wav))
                    if master_mp3.is_file():
                        entries.append(("master_vo.mp3", master_mp3))
                entries.extend([("master_vo.srt", master_srt), ("cues.json", cues_path)])
                write_windows_safe_zip(zip_path, entries)
                return zip_path.stat().st_size

            manifest["files"]["resultPackZip"] = zip_path.name
            manifest["files"]["resultPackMode"] = pack_mode
            cues_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

            zip_bytes = _build_pack(use_mp3_only)
            # Auto-switch to mp3-only if full WAV+MP3 pack breaches 9.5 MB Drive ceiling
            if not use_mp3_only and zip_bytes > DRIVE_PACK_MAX_BYTES and master_mp3.is_file():
                use_mp3_only = True
                pack_mode = "mp3-only"
                manifest["files"]["resultPackMode"] = pack_mode
                manifest["files"]["resultPackAutoCompacted"] = True
                cues_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                zip_bytes = _build_pack(True)

            manifest["files"]["resultPackBytes"] = zip_bytes
            cues_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            # Rewrite ZIP once with final resultPackBytes metadata synced
            _build_pack(use_mp3_only)

        return manifest
    finally:
        if f5_client is not None:
            f5_client.close()
        shutil.rmtree(temp_dir, ignore_errors=True)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="vo_cli.py",
        description=f"AvESLuTion Voice v{APP_VERSION} — Headless Python 3.11 Two-Tier Closed-Loop Voiceover CLI",
    )
    parser.add_argument(
        "--input",
        default=None,
        help="Path to vo_job.json or plain-text script (.txt/.md) (optional if --ingest-dir is supplied)",
    )
    parser.add_argument("--out-dir", required=True, help="Output directory (e.g. 02_Outputs/episode_01/)")
    parser.add_argument(
        "--engine",
        default="auto",
        choices=["auto", "ingest", "f5-tts", "onnx", "gemini", "bundled"],
        help="Synthesis backend (default: auto: ingest -> f5-tts -> onnx -> gemini -> bundled)",
    )
    parser.add_argument(
        "--ingest-dir",
        default=None,
        help="Tier 1 Primary ingest directory containing per-turn studio WAV/MP3 takes (turn_01.wav, ...)",
    )
    parser.add_argument("--voice", default=None, help="Override voice ID or alias (Quentin, Clara, Miles, Arthur)")
    parser.add_argument("--language", default=None, choices=["en", "zh"], help="Override language (en/zh)")
    parser.add_argument(
        "--style",
        default=None,
        choices=["documentary", "conversational", "news", "storyteller", "calm", "commercial"],
        help="Override narrator style",
    )
    parser.add_argument("--lufs", type=float, default=None, help="Target ITU-R BS.1770 loudness (-16 podcast / -14 video)")
    parser.add_argument(
        "--mastering",
        default=None,
        choices=["raw", "studio", "warm", "broadcast"],
        help="Broadcast vocal mastering preset (default: studio)",
    )
    parser.add_argument(
        "--auto-tag",
        default=None,
        choices=["none", "subtle", "natural", "expressive"],
        help="Run deterministic offline 30-tag Auto-Tagger before synthesis",
    )
    parser.add_argument("--ref-wav", default=None, help="Custom voice reference WAV for zero-shot offline cloning")
    parser.add_argument("--ref-text", default=None, help="Exact transcript for --ref-wav")
    parser.add_argument("--models-dir", default=None, help="Override 03_Models/ directory for ONNX weights")
    parser.add_argument("--pack-zip", action="store_true", help="Bundle vo_result_pack.zip for Web UI import")
    parser.add_argument(
        "--pack-mp3-only",
        action="store_true",
        help="Omit master_vo.wav from vo_result_pack.zip (keeps 3+ min packs ~4 MB, safely under Drive's 10 MB cap)",
    )
    parser.add_argument(
        "--strict-neural",
        action="store_true",
        help="Fail instead of falling back to bundled clips when no neural engine is installed",
    )

    args = parser.parse_args(argv)
    if not args.input and not args.ingest_dir:
        parser.error("Provide --input <vo_job.json|script.txt> and/or --ingest-dir <folder>.")

    manifest = run_vo_pipeline(
        input_path=Path(args.input) if args.input else None,
        out_dir=Path(args.out_dir),
        engine=args.engine,
        voice=args.voice,
        language=args.language,
        style=args.style,
        lufs=args.lufs,
        mastering=args.mastering,
        auto_tag=args.auto_tag,
        ref_wav=Path(args.ref_wav) if args.ref_wav else None,
        ref_text=args.ref_text,
        models_dir=Path(args.models_dir) if args.models_dir else None,
        ingest_dir=Path(args.ingest_dir) if args.ingest_dir else None,
        pack_zip=bool(args.pack_zip),
        pack_mp3_only=bool(args.pack_mp3_only),
        strict_neural=bool(args.strict_neural),
    )
    pack_note = ""
    if manifest["files"].get("resultPackZip"):
        pack_mb = (manifest["files"].get("resultPackBytes") or 0) / (1024 * 1024)
        pack_note = f" pack={manifest['files'].get('resultPackMode')}({pack_mb:.2f}MB)"
    print(
        f"[ok] AvESLuTion Voice v{APP_VERSION} CLI complete: engine={manifest['engineUsed']} "
        f"({manifest['engineTier']}) duration={manifest['durationSec']}s "
        f"lufs={manifest['mastering']['targetLufs']} cues={len(manifest['cues'])}{pack_note} out={args.out_dir}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
