"""
AvESLuTion Voice — Python DSP, Expression Tag Parser, Acoustic Aligner & Mastering Module.

Consumes the shared 30-tag specification from `shared/expression_tags.json` so
TypeScript (Web UI / Express) and Python (`scripts/vo_cli.py`) share identical
expression tag behavior, deterministic EN/ZH auto-tagging, multi-speaker dialogue
parsing, prosody shaping, acoustic SRT alignment, and ITU-R BS.1770 LUFS mastering.

Dependencies:
  - Python 3.11+ standard library (`wave`, `array`, `math`, `subprocess`, `json`, `re`)
  - Optional `numpy` & `scipy` (used automatically when installed; pure-Python fallback otherwise)
  - `ffmpeg` on PATH for pitch/speed shaping, mastering EQ/comp, ITU-R BS.1770 `loudnorm`, and MP3 export
"""

from __future__ import annotations

import array
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    import numpy as _np  # type: ignore
except ImportError:  # pragma: no cover - optional in minimal sandboxes
    _np = None

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_TAGS_PATH = REPO_ROOT / "shared" / "expression_tags.json"

TARGET_SAMPLE_RATE = 24000

STYLE_SPEED_MAP: Dict[str, float] = {
    "documentary": 0.98,
    "conversational": 1.00,
    "news": 1.03,
    "storyteller": 0.96,
    "calm": 0.90,
    "commercial": 1.04,
}

# Speaker alias mapping matching src/utils/episodeStitcher.ts
VOICE_ALIASES: Dict[str, str] = {
    "quentin": "OfflineQuentin",
    "offlinequentin": "OfflineQuentin",
    "昆汀": "OfflineQuentin",
    "clara": "OfflineFemale",
    "offlinefemale": "OfflineFemale",
    "克莱拉": "OfflineFemale",
    "miles": "OfflineMale",
    "offlinemale": "OfflineMale",
    "迈尔斯": "OfflineMale",
    "arthur": "ElderMan",
    "elderman": "ElderMan",
    "亚瑟": "ElderMan",
    "kore": "Kore",
    "puck": "Puck",
    "charon": "Charon",
    "fenrir": "Fenrir",
    "zephyr": "Zephyr",
    "eleanor": "ElderWoman",
    "elderwoman": "ElderWoman",
    "lucas": "TeenMale",
    "chloe": "TeenFemale",
    "leo": "ChildBoy",
    "mia": "ChildGirl",
}

_TAG_CACHE: Optional[Dict[str, Dict[str, Any]]] = None


def load_expression_tag_spec(spec_path: Optional[Path] = None) -> Dict[str, Dict[str, Any]]:
    """Loads shared/expression_tags.json and returns a lowercase-keyed dict."""
    global _TAG_CACHE
    if spec_path is None and _TAG_CACHE is not None:
        return _TAG_CACHE

    path = spec_path or SHARED_TAGS_PATH
    with open(path, "r", encoding="utf-8") as fh:
        raw = json.load(fh)

    tags: Dict[str, Dict[str, Any]] = {}
    for item in raw.get("tags", []):
        tag_id = str(item.get("id", "")).strip().lower()
        if tag_id:
            tags[tag_id] = item

    if spec_path is None:
        _TAG_CACHE = tags
    return tags


def lookup_expression_tag(tag_name: str) -> Optional[Dict[str, Any]]:
    return load_expression_tag_spec().get(tag_name.strip().lower())


def tokenize_script_with_tags(text: str) -> List[Dict[str, Any]]:
    """Splits text into alternating text and known [expression tag] tokens."""
    tag_map = load_expression_tag_spec()
    tokens: List[Dict[str, Any]] = []
    pattern = re.compile(r"\[([^\[\]]+)\]")
    last_idx = 0

    for match in pattern.finditer(text):
        inner = match.group(1).strip().lower()
        if inner not in tag_map:
            continue
        if match.start() > last_idx:
            tokens.append({"type": "text", "value": text[last_idx : match.start()]})
        tokens.append(
            {
                "type": "tag",
                "value": match.group(0),
                "tagId": tag_map[inner]["id"],
            }
        )
        last_idx = match.end()

    if last_idx < len(text):
        tokens.append({"type": "text", "value": text[last_idx:]})

    return tokens


def strip_expression_tags(text: str) -> str:
    """Removes known [expression tags] cleanly for subtitles and word counts."""
    tag_map = load_expression_tag_spec()

    def _replace(match: re.Match[str]) -> str:
        inner = match.group(1).strip().lower()
        return "" if inner in tag_map else match.group(0)

    cleaned = re.sub(r"\[([^\[\]]+)\]", _replace, text)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\s+([,.;:!?，。！？；：、])", r"\1", cleaned)
    return cleaned.strip()


def auto_tag_script_offline(
    text: str,
    language: str = "en",
    style_id: str = "documentary",
    intensity: str = "natural",
) -> str:
    """Deterministic EN/ZH semantic Auto-Tagger matching src/utils/expressionTags.ts."""
    clean = strip_expression_tags(text).strip()
    if not clean:
        return clean

    budget = 2 if intensity == "subtle" else (6 if intensity == "expressive" else 4)
    style_opener = {
        "documentary": "[thoughtful]",
        "conversational": "[warm]",
        "news": "[confident]",
        "storyteller": "[thoughtful]",
        "calm": "[deep breath]",
        "commercial": "[smiling]",
    }.get(style_id, "[warm]")

    sentences = [s.strip() for s in re.split(r"(?<=[。！？])\s*|(?<=[!?.])\s+", clean) if s.strip()]
    if not sentences:
        return clean

    tagged: List[str] = []
    inserted = 0

    for idx, sent in enumerate(sentences):
        prefix = ""
        low = sent.lower()
        if idx == 0 and inserted < budget:
            prefix = style_opener
        elif inserted < budget:
            if sent.endswith("?") or sent.endswith("？"):
                prefix = "[curious]"
            elif sent.endswith("!") or sent.endswith("！"):
                prefix = "[excited]" if style_id in ("commercial", "storyteller") else "[confident]"
            elif any(w in low for w in ("but ", "however", "yet ", "suddenly", "然而", "但是", "突然", "不过")):
                prefix = "[dramatic pause]"
            elif any(w in low for w in ("remember", "ago", "century", "memory", "曾经", "当年", "回忆", "世纪")):
                prefix = "[nostalgic]"
            elif any(w in low for w in ("quiet", "soft", "whisper", "breath", "安静", "轻声", "呼吸")):
                prefix = "[tender]"
            elif idx == len(sentences) - 1 and len(sentences) >= 3:
                prefix = "[softly fades]" if style_id in ("calm", "storyteller") else "[confident]"
            elif idx % 2 == 1 and intensity == "expressive":
                prefix = "[short pause]"

        if prefix:
            inserted += 1
            sep = "" if language == "zh" and not sent[0].isascii() else " "
            tagged.append(f"{prefix}{sep}{sent}")
        else:
            tagged.append(sent)

    joiner = "" if language == "zh" else " "
    return joiner.join(tagged).strip()


@dataclass
class DialogueTurn:
    speaker_label: str
    voice_name: str
    text: str
    language: str
    style_id: str
    pause_after_ms: int = 320
    ref_wav: Optional[str] = None
    ref_text: Optional[str] = None
    audio_file: Optional[str] = None


def resolve_voice_alias(name: str, fallback: str = "OfflineQuentin") -> str:
    key = re.sub(r"[^a-z0-9\u4e00-\u9fff]+", "", name.strip().lower())
    return VOICE_ALIASES.get(key, fallback)


def detect_language(text: str, default: str = "en") -> str:
    clean = strip_expression_tags(text)
    cjk_count = len(re.findall(r"[\u4e00-\u9fff]", clean))
    if cjk_count >= 2:
        return "zh"
    return default


def parse_dialogue_script(
    script: str,
    default_voice: str = "OfflineQuentin",
    default_language: str = "en",
    default_style: str = "documentary",
    default_pause_ms: int = 320,
) -> List[DialogueTurn]:
    """Parses `[Speaker]: Line` multi-speaker scripts or returns a single narrator turn."""
    lines = [ln.strip() for ln in script.replace("\r\n", "\n").splitlines() if ln.strip()]
    turn_re = re.compile(r"^\[([^\[\]]{1,40})\]\s*[:：]\s*(.+)$")
    turns: List[DialogueTurn] = []

    for ln in lines:
        m = turn_re.match(ln)
        if m:
            raw_speaker = m.group(1).strip()
            line_text = m.group(2).strip()
            voice = resolve_voice_alias(raw_speaker, default_voice)
            lang = detect_language(line_text, default_language)
            turns.append(
                DialogueTurn(
                    speaker_label=raw_speaker,
                    voice_name=voice,
                    text=line_text,
                    language=lang,
                    style_id=default_style,
                    pause_after_ms=default_pause_ms,
                )
            )

    if turns:
        return turns

    full_text = "\n".join(lines).strip()
    if not full_text:
        return []
    return [
        DialogueTurn(
            speaker_label=default_voice,
            voice_name=resolve_voice_alias(default_voice, default_voice),
            text=full_text,
            language=detect_language(full_text, default_language),
            style_id=default_style,
            pause_after_ms=default_pause_ms,
        )
    ]


@dataclass
class ProsodyChunk:
    text: str
    speed: float
    pitch_semitones: float
    gain: float
    fade_out_ms: int
    pause_after_ms: int


def split_long_text(clean_text: str, language: str = "en") -> List[str]:
    max_len = 75 if language == "zh" else 185
    if len(clean_text) <= max_len:
        return [clean_text]

    sentences = [s.strip() for s in re.split(r"(?<=[。！？!?.])\s*", clean_text) if s.strip()]
    chunks: List[str] = []
    current = ""
    for sent in sentences:
        if not current:
            if len(sent) <= max_len:
                current = sent
            else:
                clauses = [c.strip() for c in re.split(r"(?<=[，,;；、])\s*", sent) if c.strip()]
                for clause in clauses:
                    if len(clause) > max_len:
                        for i in range(0, len(clause), max_len):
                            chunks.append(clause[i : i + max_len])
                    elif not current:
                        current = clause
                    elif len(f"{current} {clause}") <= max_len:
                        current = f"{current} {clause}".strip()
                    else:
                        chunks.append(current)
                        current = clause
        elif len(f"{current} {sent}") <= max_len:
            current = f"{current} {sent}".strip()
        else:
            chunks.append(current)
            current = sent
    if current:
        chunks.append(current)
    return chunks


def build_prosody_chunks(
    raw_text: str,
    language: str = "en",
    style_id: str = "documentary",
    base_speed: Optional[float] = None,
) -> List[ProsodyChunk]:
    """Translates inline expression tags into acoustic prosody chunks matching TS."""
    speed_root = base_speed if base_speed is not None else STYLE_SPEED_MAP.get(style_id, 1.0)
    paragraphs = [p.strip() for p in raw_text.replace("\r\n", "\n").split("\n") if p.strip()]

    chunks: List[ProsodyChunk] = []
    pending_pause_ms = 0
    pending_speed_mult = 1.0
    pending_pitch_delta = 0.0
    pending_gain = 1.0
    pending_fade_out_ms = 12

    for p_idx, para in enumerate(paragraphs):
        tokens = tokenize_script_with_tags(para)

        def push_piece(piece: str) -> None:
            nonlocal pending_pause_ms, pending_speed_mult, pending_pitch_delta
            nonlocal pending_gain, pending_fade_out_ms
            cleaned = re.sub(r"\s{2,}", " ", piece).strip()
            if not cleaned:
                return
            parts = split_long_text(cleaned, language)
            for s_idx, part in enumerate(parts):
                if chunks and pending_pause_ms > 0 and s_idx == 0:
                    chunks[-1].pause_after_ms = max(chunks[-1].pause_after_ms, pending_pause_ms)
                    pending_pause_ms = 0
                pitch_st = round(max(-1.2, min(1.2, pending_pitch_delta * 7.5)), 2)
                chunks.append(
                    ProsodyChunk(
                        text=part,
                        speed=round(max(0.75, min(1.30, speed_root * pending_speed_mult)), 3),
                        pitch_semitones=pitch_st if abs(pitch_st) >= 0.30 else 0.0,
                        gain=round(pending_gain, 3),
                        fade_out_ms=pending_fade_out_ms,
                        pause_after_ms=240,
                    )
                )
                pending_speed_mult = 1.0
                pending_pitch_delta = 0.0
                pending_gain = 1.0
                pending_fade_out_ms = 12

        for tok in tokens:
            if tok["type"] == "text":
                push_piece(tok["value"])
                continue
            tag_def = lookup_expression_tag(tok.get("tagId", ""))
            if not tag_def:
                continue
            if tag_def.get("pauseMs"):
                pending_pause_ms = max(pending_pause_ms, int(tag_def["pauseMs"]))
            elif tag_def.get("kind") == "burst":
                pending_pause_ms = max(pending_pause_ms, 260)
            elif tag_def.get("category") == "tone":
                pending_pause_ms = max(pending_pause_ms, 180)

            if tag_def.get("rateMultiplier"):
                pending_speed_mult = float(tag_def["rateMultiplier"])
            if tag_def.get("pitchDelta") is not None:
                pending_pitch_delta = float(tag_def["pitchDelta"])
            if tag_def.get("volumeMultiplier") is not None:
                pending_gain = max(0.55, min(1.0, float(tag_def["volumeMultiplier"])))
            if tag_def.get("id") == "softly fades":
                pending_fade_out_ms = 120

        if chunks and p_idx < len(paragraphs) - 1:
            chunks[-1].pause_after_ms = max(chunks[-1].pause_after_ms, 380)

    return chunks


def extract_turn_tag_pause_ms(raw_text: str) -> int:
    """Returns the strongest pause duration (ms) requested by any expression tag in a turn."""
    best = 0
    for tok in tokenize_script_with_tags(raw_text):
        if tok.get("type") != "tag":
            continue
        tag_def = lookup_expression_tag(str(tok.get("tagId", "")))
        if tag_def and tag_def.get("pauseMs"):
            best = max(best, int(tag_def["pauseMs"]))
    return best


# --- Pure-Python + Optional NumPy WAV I/O & Acoustic Analysis ---


def read_wav_mono_f32(wav_path: Path) -> Tuple[List[float], int]:
    """Reads a 16-bit PCM WAV into mono float samples [-1.0, 1.0]."""
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sample_rate = wf.getframerate()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    if sampwidth != 2:
        # Normalize non-16-bit WAV via ffmpeg if available
        if shutil.which("ffmpeg"):
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                tmp_path = Path(tmp.name)
            try:
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-v",
                        "error",
                        "-i",
                        str(wav_path),
                        "-ac",
                        "1",
                        "-ar",
                        str(TARGET_SAMPLE_RATE),
                        "-sample_fmt",
                        "s16",
                        str(tmp_path),
                    ],
                    check=True,
                )
                return read_wav_mono_f32(tmp_path)
            finally:
                tmp_path.unlink(missing_ok=True)
        raise ValueError(f"Unsupported WAV sample width: {sampwidth * 8}-bit")

    ints = array.array("h")
    ints.frombytes(raw)
    if channels == 1:
        samples = [s / 32768.0 for s in ints]
    else:
        samples = []
        inv = 1.0 / (32768.0 * channels)
        for i in range(0, len(ints), channels):
            samples.append(sum(ints[i : i + channels]) * inv)
    return samples, sample_rate


def write_wav_mono_16bit(wav_path: Path, samples: Sequence[float], sample_rate: int = TARGET_SAMPLE_RATE) -> None:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    pcm = array.array("h")
    for s in samples:
        clamped = max(-1.0, min(1.0, float(s)))
        pcm.append(int(round(clamped * 32767.0)))
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm.tobytes())


def apply_edge_fade(samples: List[float], sample_rate: int, fade_in_ms: int = 10, fade_out_ms: int = 12) -> List[float]:
    n = len(samples)
    if n == 0:
        return samples
    out = list(samples)
    fi = min(n // 2, int(sample_rate * fade_in_ms / 1000))
    fo = min(n // 2, int(sample_rate * fade_out_ms / 1000))
    for i in range(fi):
        gain = 0.5 * (1.0 - math.cos(math.pi * i / max(1, fi)))
        out[i] *= gain
    for i in range(fo):
        gain = 0.5 * (1.0 - math.cos(math.pi * i / max(1, fo)))
        out[n - 1 - i] *= gain
    return out


def trim_chunk_silence(
    samples: Sequence[float],
    sample_rate: int,
    max_edge_silence_ms: int = 150,
    keep_lead_ms: int = 35,
    keep_tail_ms: int = 45,
    frame_ms: int = 10,
    threshold_db: float = -38.0,
) -> List[float]:
    """
    Trims excessive leading or trailing silence (> max_edge_silence_ms) from a
    synthesized or ingested chunk before explicit pauseAfterMs is inserted, so
    inter-sentence pacing stays tight instead of drifting past 1.2-1.4s.
    """
    total = len(samples)
    if total == 0 or sample_rate <= 0:
        return list(samples)

    frame_len = max(1, int(sample_rate * frame_ms / 1000))
    n_frames = total // frame_len
    if n_frames <= 1:
        return list(samples)

    first_active: Optional[int] = None
    last_active: Optional[int] = None

    if _np is not None:
        arr = _np.asarray(samples, dtype=_np.float32)
        peak = float(_np.max(_np.abs(arr))) if arr.size else 0.0
        if peak < 1e-5:
            return list(samples)
        rms_thresh = max(1e-4, peak * (10.0 ** (threshold_db / 20.0)))
        reshaped = arr[: n_frames * frame_len].reshape(n_frames, frame_len)
        rms = _np.sqrt(_np.mean(reshaped * reshaped, axis=1))
        active = _np.where(rms >= rms_thresh)[0]
        if active.size == 0:
            return list(samples)
        first_active = int(active[0])
        last_active = int(active[-1])
    else:
        peak = max((abs(s) for s in samples), default=0.0)
        if peak < 1e-5:
            return list(samples)
        rms_thresh = max(1e-4, peak * (10.0 ** (threshold_db / 20.0)))
        for idx in range(n_frames):
            start = idx * frame_len
            end = start + frame_len
            sq_sum = 0.0
            for s in samples[start:end]:
                sq_sum += s * s
            if math.sqrt(sq_sum / frame_len) >= rms_thresh:
                if first_active is None:
                    first_active = idx
                last_active = idx
        if first_active is None or last_active is None:
            return list(samples)

    speech_start = first_active * frame_len
    speech_end = min(total, (last_active + 1) * frame_len)

    max_edge_samples = int(round(sample_rate * max_edge_silence_ms / 1000.0))
    keep_lead_samples = int(round(sample_rate * keep_lead_ms / 1000.0))
    keep_tail_samples = int(round(sample_rate * keep_tail_ms / 1000.0))

    start_idx = 0
    if speech_start > max_edge_samples:
        start_idx = max(0, speech_start - keep_lead_samples)

    end_idx = total
    trailing_silence = total - speech_end
    if trailing_silence > max_edge_samples:
        end_idx = min(total, speech_end + keep_tail_samples)

    if end_idx <= start_idx:
        return list(samples)
    return list(samples[start_idx:end_idx])


def decode_audio_to_24k_mono_wav(
    in_audio: Path,
    out_wav: Path,
    sample_rate: int = TARGET_SAMPLE_RATE,
) -> Path:
    """Decodes WAV/MP3/M4A/OGG/FLAC studio takes to 24 kHz 16-bit mono PCM WAV."""
    if not in_audio.is_file():
        raise FileNotFoundError(f"Ingest audio file not found: {in_audio}")
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        same_path = in_audio.resolve() == out_wav.resolve()
        target_wav = out_wav.with_suffix(".tmp_decode.wav") if same_path else out_wav
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-v",
                "error",
                "-i",
                str(in_audio),
                "-ac",
                "1",
                "-ar",
                str(sample_rate),
                "-sample_fmt",
                "s16",
                str(target_wav),
            ],
            check=True,
        )
        if same_path:
            shutil.move(str(target_wav), str(out_wav))
        return out_wav

    if in_audio.suffix.lower() == ".wav":
        samples, sr = read_wav_mono_f32(in_audio)
        write_wav_mono_16bit(out_wav, samples, sr)
        return out_wav
    raise RuntimeError(f"FFmpeg is required to decode non-WAV ingest audio: {in_audio.name}")


def detect_speech_bounds(
    samples: Sequence[float],
    sample_rate: int,
    frame_ms: int = 20,
    threshold_db: float = -36.0,
) -> Tuple[float, float]:
    """
    Acoustic RMS energy speech-onset and speech-offset detector.
    Returns (onset_sec, offset_sec) relative to segment start so SRT & cues.json
    lock tightly to actual spoken energy rather than leading/trailing silence.
    """
    total = len(samples)
    if total == 0 or sample_rate <= 0:
        return (0.0, 0.0)

    duration = total / sample_rate
    frame_len = max(1, int(sample_rate * frame_ms / 1000))

    if _np is not None:
        arr = _np.asarray(samples, dtype=_np.float32)
        peak = float(_np.max(_np.abs(arr))) if arr.size else 0.0
        if peak < 1e-5:
            return (0.0, duration)
        rms_thresh = max(1e-4, peak * (10.0 ** (threshold_db / 20.0)))
        n_frames = max(1, total // frame_len)
        trimmed = arr[: n_frames * frame_len].reshape(n_frames, frame_len)
        rms = _np.sqrt(_np.mean(trimmed * trimmed, axis=1))
        active = _np.where(rms >= rms_thresh)[0]
        if active.size == 0:
            return (0.0, duration)
        onset = max(0.0, float(active[0] * frame_len) / sample_rate - 0.03)
        offset = min(duration, float((active[-1] + 1) * frame_len) / sample_rate + 0.05)
        return (round(onset, 3), round(max(onset + 0.1, offset), 3))

    peak = max((abs(s) for s in samples), default=0.0)
    if peak < 1e-5:
        return (0.0, duration)
    rms_thresh = max(1e-4, peak * (10.0 ** (threshold_db / 20.0)))
    first_active: Optional[int] = None
    last_active: Optional[int] = None
    n_frames = max(1, total // frame_len)
    for idx in range(n_frames):
        start = idx * frame_len
        end = start + frame_len
        sq_sum = 0.0
        for s in samples[start:end]:
            sq_sum += s * s
        rms = math.sqrt(sq_sum / frame_len)
        if rms >= rms_thresh:
            if first_active is None:
                first_active = idx
            last_active = idx

    if first_active is None or last_active is None:
        return (0.0, duration)
    onset = max(0.0, (first_active * frame_len) / sample_rate - 0.03)
    offset = min(duration, ((last_active + 1) * frame_len) / sample_rate + 0.05)
    return (round(onset, 3), round(max(onset + 0.1, offset), 3))


def shape_wav_with_ffmpeg(
    in_wav: Path,
    out_wav: Path,
    speed: float = 1.0,
    pitch_semitones: float = 0.0,
    gain: float = 1.0,
    sample_rate: int = TARGET_SAMPLE_RATE,
) -> Path:
    """Applies prosody speed (atempo), pitch (asetrate+aresample), and gain via FFmpeg."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        shutil.copyfile(in_wav, out_wav)
        return out_wav

    filters: List[str] = []
    if abs(pitch_semitones) >= 0.05:
        pitch_factor = 2.0 ** (pitch_semitones / 12.0)
        shifted_rate = max(8000, int(round(sample_rate * pitch_factor)))
        filters.append(f"asetrate={shifted_rate}")
        filters.append(f"aresample={sample_rate}")
        # Compensate tempo change introduced by asetrate
        comp_tempo = max(0.5, min(2.0, 1.0 / pitch_factor))
        filters.append(f"atempo={comp_tempo:.4f}")

    if abs(speed - 1.0) >= 0.01:
        clamped_speed = max(0.5, min(2.0, speed))
        filters.append(f"atempo={clamped_speed:.4f}")

    if abs(gain - 1.0) >= 0.01:
        filters.append(f"volume={max(0.25, min(2.0, gain)):.4f}")

    cmd = [ffmpeg, "-y", "-v", "error", "-i", str(in_wav)]
    if filters:
        cmd.extend(["-af", ",".join(filters)])
    cmd.extend(["-ac", "1", "-ar", str(sample_rate), "-sample_fmt", "s16", str(out_wav)])
    subprocess.run(cmd, check=True)
    return out_wav


MASTERING_FILTER_CHAINS: Dict[str, str] = {
    "raw": "",
    "studio": (
        "highpass=f=75,"
        "equalizer=f=210:t=q:w=1.0:g=1.6,"
        "equalizer=f=3100:t=q:w=1.2:g=1.8,"
        "equalizer=f=7500:t=q:w=1.6:g=-1.2,"
        "acompressor=threshold=-18dB:ratio=2.4:attack=12:release=110:makeup=1.5"
    ),
    "warm": (
        "highpass=f=65,"
        "equalizer=f=185:t=q:w=0.9:g=3.0,"
        "equalizer=f=2800:t=q:w=1.1:g=1.0,"
        "equalizer=f=7200:t=q:w=1.4:g=-2.0,"
        "acompressor=threshold=-17dB:ratio=2.6:attack=14:release=120:makeup=1.8"
    ),
    "broadcast": (
        "highpass=f=85,"
        "equalizer=f=200:t=q:w=1.0:g=1.2,"
        "equalizer=f=3400:t=q:w=1.1:g=3.0,"
        "equalizer=f=7800:t=q:w=1.8:g=-1.5,"
        "acompressor=threshold=-20dB:ratio=3.2:attack=8:release=90:makeup=2.2"
    ),
}


def master_audio_lufs(
    in_wav: Path,
    out_wav: Path,
    out_mp3: Optional[Path] = None,
    mastering_preset: str = "studio",
    target_lufs: float = -16.0,
    true_peak_db: float = -1.0,
    sample_rate: int = TARGET_SAMPLE_RATE,
) -> Dict[str, Any]:
    """
    Applies broadcast mastering EQ/compression preset + true ITU-R BS.1770 LUFS
    loudness normalization via FFmpeg `loudnorm`, plus optional 192 kbps MP3 export.
    """
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        shutil.copyfile(in_wav, out_wav)
        return {
            "masteringPreset": mastering_preset,
            "targetLufs": target_lufs,
            "loudnormApplied": False,
        }

    chain_parts: List[str] = []
    preset_filter = MASTERING_FILTER_CHAINS.get(mastering_preset, MASTERING_FILTER_CHAINS["studio"])
    if preset_filter:
        chain_parts.append(preset_filter)

    # True ITU-R BS.1770 loudness normalization (-16 LUFS podcast / -14 LUFS video)
    chain_parts.append(f"loudnorm=I={target_lufs:.1f}:TP={true_peak_db:.1f}:LRA=11")
    af_graph = ",".join(chain_parts)

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-i",
            str(in_wav),
            "-af",
            af_graph,
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-sample_fmt",
            "s16",
            str(out_wav),
        ],
        check=True,
    )

    if out_mp3 is not None:
        out_mp3.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-v",
                "error",
                "-i",
                str(out_wav),
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "192k",
                str(out_mp3),
            ],
            check=True,
        )

    return {
        "masteringPreset": mastering_preset,
        "targetLufs": target_lufs,
        "truePeakDb": true_peak_db,
        "loudnormApplied": True,
    }


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000.0)))
    hours = ms_total // 3_600_000
    rem = ms_total % 3_600_000
    minutes = rem // 60_000
    rem %= 60_000
    secs = rem // 1000
    ms = rem % 1000
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def build_srt_from_cues(cues: Sequence[Dict[str, Any]], include_speakers: bool = False) -> str:
    """Formats clean, tag-free SRT subtitles from acoustically aligned cue dicts."""
    blocks: List[str] = []
    for idx, cue in enumerate(cues, start=1):
        clean_text = strip_expression_tags(str(cue.get("text", ""))).strip()
        if not clean_text:
            continue
        speaker = str(cue.get("speaker", "")).strip()
        line = f"[{speaker}] {clean_text}" if (include_speakers and speaker) else clean_text
        start_ts = format_srt_timestamp(float(cue.get("startSec", 0.0)))
        end_ts = format_srt_timestamp(float(cue.get("endSec", 0.5)))
        blocks.append(f"{idx}\n{start_ts} --> {end_ts}\n{line}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")
