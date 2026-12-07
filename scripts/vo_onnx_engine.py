"""
AvESLuTion Voice — Lightweight Air-Gapped CPU ONNX TTS Engine + Pure-Python EN/ZH G2P.

Runs strictly on `onnxruntime` + `numpy` (zero PyTorch, zero GPU, zero `espeak-ng`,
zero outbound internet). Supports self-hosted weights placed in `03_Models/`:
  - Kokoro-82M v1.0 ONNX (`kokoro-v1.0.int8.onnx` or `kokoro-v1.0.onnx` +
    `voices-v1.0.bin` `.npz` archive or `voices-v1.0.npz`)
  - Piper VITS ONNX (`*.onnx` + matching `*.onnx.json` config)

Verified Kokoro-82M v1.0 ONNX tensor contract:
  - `tokens` (thewh1teagle/kokoro-onnx) or `input_ids` (HF ONNX): `int64` `[1, N]`
    where `N = len(phonemes) + 2` (`[0, *phonemes, 0]`, max `len(phonemes) <= 510`)
  - `style`: `float32` `[1, 256]` indexed by unpadded phoneme token count `len(phonemes)`
    from the `voices-v1.0.bin` (NumPy `.npz`) archive
  - `speed`: `float32` `[1]`
  - Output: 24 kHz `float32` mono waveform

Automatically invokes `03_Models/reassemble_models.py` if Drive `<= 8 MB`
`.part_XXX` chunks are present and need reassembly before loading.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

try:
    import numpy as np  # type: ignore
except ImportError:  # pragma: no cover
    np = None

try:
    import onnxruntime as ort  # type: ignore
except ImportError:  # pragma: no cover
    ort = None


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODELS_DIR = REPO_ROOT / "03_Models"
KOKORO_MAX_PHONEME_TOKENS = 510
KOKORO_SAMPLE_RATE = 24000

# Complete official Kokoro-82M v1.0 IPA vocabulary (matches hexgrad/Kokoro-82M & kokoro-onnx)
KOKORO_DEFAULT_VOCAB: Dict[str, int] = {
    ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10,
    '"': 11, "(": 12, ")": 13, "“": 14, "”": 15, " ": 16, "\u0303": 17,
    "ʣ": 18, "ʥ": 19, "ʦ": 20, "ʨ": 21, "ᵝ": 22, "\uab67": 23,
    "A": 24, "I": 25, "O": 31, "Q": 33, "S": 35, "T": 36, "W": 39, "Y": 41, "ᵊ": 42,
    "a": 43, "b": 44, "c": 45, "d": 46, "e": 47, "f": 48, "h": 50, "i": 51,
    "j": 52, "k": 53, "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "q": 59,
    "r": 60, "s": 61, "t": 62, "u": 63, "v": 64, "w": 65, "x": 66, "y": 67,
    "z": 68, "ɑ": 69, "ɐ": 70, "ɒ": 71, "æ": 72, "β": 75, "ɔ": 76, "ɕ": 77,
    "ç": 78, "ɖ": 80, "ð": 81, "ʤ": 82, "ə": 83, "ɚ": 85, "ɛ": 86, "ɜ": 87,
    "ɟ": 90, "ɡ": 92, "ɥ": 99, "ɨ": 101, "ɪ": 102, "ʝ": 103, "ɯ": 110, "ɰ": 111,
    "ŋ": 112, "ɳ": 113, "ɲ": 114, "ɴ": 115, "ø": 116, "ɸ": 118, "θ": 119, "œ": 120,
    "ɹ": 123, "ɾ": 125, "ɻ": 126, "ʁ": 128, "ɽ": 129, "ʂ": 130, "ʃ": 131, "ʈ": 132,
    "ʧ": 133, "ʊ": 135, "ʋ": 136, "ʌ": 138, "ɣ": 139, "ɤ": 140, "χ": 142, "ʎ": 143,
    "ʒ": 147, "ʔ": 148,
    "ˈ": 156, "ˌ": 157, "ː": 158, "ʰ": 162, "ʲ": 164,
    "↓": 169, "→": 171, "↗": 172, "↘": 173, "ᵻ": 177,
}

# Normalize multi-character IPA affricates to Kokoro v1.0 single-char ligatures
KOKORO_IPA_LIGATURES: List[Tuple[str, str]] = [
    ("tʃ", "ʧ"),
    ("dʒ", "ʤ"),
    ("tɕ", "ʨ"),
    ("dʑ", "ʥ"),
    ("ts", "ʦ"),
    ("dz", "ʣ"),
    ("ʐ", "ɻ"),
]

# Mapping AvESLuTion Voice IDs to Kokoro-82M v1.0 voice embedding keys in voices-v1.0.bin
KOKORO_VOICE_MAP: Dict[Tuple[str, str], str] = {
    ("OfflineQuentin", "en"): "bm_george",
    ("OfflineQuentin", "zh"): "zm_yunxi",
    ("OfflineFemale", "en"): "af_bella",
    ("OfflineFemale", "zh"): "zf_xiaoxiao",
    ("OfflineMale", "en"): "am_michael",
    ("OfflineMale", "zh"): "zm_yunjian",
    ("ElderMan", "en"): "bm_lewis",
    ("ElderMan", "zh"): "zm_yunyang",
    ("Kore", "en"): "af_heart",
    ("Kore", "zh"): "zf_xiaobei",
    ("Puck", "en"): "am_michael",
    ("Puck", "zh"): "zm_yunjian",
    ("Charon", "en"): "am_adam",
    ("Charon", "zh"): "zm_yunxi",
    ("Fenrir", "en"): "am_fenrir",
    ("Fenrir", "zh"): "zm_yunyang",
    ("Zephyr", "en"): "af_sky",
    ("Zephyr", "zh"): "zf_xiaoni",
}

# --- Pure-Python Zero-Dependency EN/ZH Grapheme-to-Phoneme (No espeak-ng needed!) ---

EN_COMMON_LEXICON: Dict[str, str] = {
    "the": "ðə", "a": "ə", "an": "æn", "and": "ænd", "to": "tuː", "of": "ʌv",
    "in": "ɪn", "is": "ɪz", "it": "ɪt", "you": "juː", "that": "ðæt", "for": "fɔːɹ",
    "on": "ɑn", "with": "wɪð", "as": "æz", "this": "ðɪs", "are": "ɑːɹ", "we": "wiː",
    "be": "biː", "at": "æt", "by": "baɪ", "from": "fɹʌm", "or": "ɔːɹ", "one": "wʌn",
    "have": "hæv", "not": "nɑt", "but": "bʌt", "what": "wʌt", "all": "ɔːl",
    "your": "jʊɹ", "can": "kæn", "into": "ɪntuː", "welcome": "wɛlkəm",
    "voice": "vɔɪs", "audio": "ɔːdioʊ", "studio": "stuːdioʊ", "offline": "ɔːflaɪn",
    "speech": "spiːʧ", "story": "stɔːɹi", "world": "wɜːɹld", "future": "fjuːʧəɹ",
    "aveslution": "eɪvɪsluːʃən", "quentin": "kwɛntɪn", "clara": "klɑːɹə",
    "miles": "maɪlz", "arthur": "ɑːɹθəɹ", "python": "paɪθɑn", "hello": "həloʊ",
    "good": "ɡʊd", "evening": "iːvnɪŋ", "morning": "mɔːɹnɪŋ", "today": "tədeɪ",
    "chinese": "ʧaɪniːz", "english": "ɪŋɡlɪʃ", "broadcast": "bɹɔːdkæst",
    "neural": "njʊɹəl", "engine": "ɛnʤɪn", "google": "ɡuːɡəl", "drive": "dɹaɪv",
}

EN_DIGRAPH_RULES: List[Tuple[str, str]] = [
    ("tion", "ʃən"), ("sion", "ʒən"), ("igh", "aɪ"), ("tch", "ʧ"),
    ("ough", "oʊ"), ("th", "θ"), ("sh", "ʃ"), ("ch", "ʧ"), ("ph", "f"),
    ("ng", "ŋ"), ("qu", "kw"), ("ck", "k"), ("ee", "iː"), ("oo", "uː"),
    ("ea", "iː"), ("ai", "eɪ"), ("ay", "eɪ"), ("oa", "oʊ"), ("oi", "ɔɪ"),
    ("oy", "ɔɪ"), ("ou", "aʊ"), ("ow", "oʊ"), ("ar", "ɑːɹ"), ("er", "əɹ"),
    ("ir", "ɜːɹ"), ("or", "ɔːɹ"), ("ur", "ɜːɹ"),
]

EN_CHAR_MAP: Dict[str, str] = {
    "a": "æ", "b": "b", "c": "k", "d": "d", "e": "ɛ", "f": "f", "g": "ɡ",
    "h": "h", "i": "ɪ", "j": "ʤ", "k": "k", "l": "l", "m": "m", "n": "n",
    "o": "ɑ", "p": "p", "q": "k", "r": "ɹ", "s": "s", "t": "t", "u": "ʌ",
    "v": "v", "w": "w", "x": "ks", "y": "j", "z": "z",
}

# Compact Mandarin CJK -> Kokoro-compatible IPA approximation for pure-Python offline G2P
ZH_COMMON_PHONEMES: Dict[str, str] = {
    "你": "ni", "好": "xao", "欢": "xuan", "迎": "iŋ", "来": "lai", "到": "tao",
    "语": "y", "音": "in", "工": "kʊŋ", "作": "ʦuo", "室": "ʂɻ", "离": "li",
    "线": "ɕiɛn", "中": "ʈʂʊŋ", "文": "wən", "英": "iŋ", "故": "ku", "事": "ʂɻ",
    "声": "ʂəŋ", "听": "tʰiŋ", "众": "ʈʂʊŋ", "晚": "wan", "上": "ʂaŋ", "今": "ʨin",
    "天": "tʰiɛn", "我": "wo", "们": "mən", "的": "tə", "是": "ʂɻ", "在": "ʦai",
    "一": "i", "不": "pu", "了": "lə", "人": "ɻən", "这": "ʈʂə", "有": "iou",
    "大": "ta", "和": "xə", "为": "wei", "让": "ɻaŋ", "更": "kəŋ", "清": "ʨʰiŋ",
    "晰": "ɕi", "自": "ʦɻ", "然": "ɻan", "温": "wən", "暖": "nuan", "全": "ʨʰyɛn",
    "新": "ɕin", "双": "ʂuaŋ", "播": "po", "报": "pao", "旁": "pʰaŋ", "白": "pai",
}


def phonemize_word_en(word: str) -> str:
    low = word.lower()
    if low in EN_COMMON_LEXICON:
        return EN_COMMON_LEXICON[low]

    out: List[str] = []
    i = 0
    n = len(low)
    while i < n:
        matched = False
        for pat, ipa in EN_DIGRAPH_RULES:
            if low.startswith(pat, i):
                out.append(ipa)
                i += len(pat)
                matched = True
                break
        if matched:
            continue
        ch = low[i]
        # Silent trailing 'e' on multi-letter words
        if ch == "e" and i == n - 1 and n > 2:
            i += 1
            continue
        out.append(EN_CHAR_MAP.get(ch, ch))
        i += 1
    return "".join(out)


def text_to_ipa(text: str, language: str = "en") -> str:
    """Pure-Python bilingual EN/ZH G2P converter with zero system dependencies."""
    tokens = re.findall(r"[A-Za-z']+|\d+|[\u4e00-\u9fff]|[.,!?;:，。！？；：—…]", text)
    out: List[str] = []
    punct_map = {"，": ",", "。": ".", "！": "!", "？": "?", "；": ";", "：": ":"}

    for tok in tokens:
        if tok in punct_map:
            out.append(punct_map[tok])
        elif tok in ".,!?;:—…":
            out.append(tok)
        elif re.match(r"^[\u4e00-\u9fff]$", tok):
            out.append(ZH_COMMON_PHONEMES.get(tok, "a"))
        elif re.match(r"^[A-Za-z']+$", tok):
            out.append(phonemize_word_en(tok.replace("'", "")))
        else:
            out.append(tok)
    return " ".join(out).strip()


def normalize_ipa_for_kokoro(ipa_text: str) -> str:
    normalized = ipa_text
    for src, dst in KOKORO_IPA_LIGATURES:
        normalized = normalized.replace(src, dst)
    return normalized


def encode_phonemes_to_ids(
    ipa_text: str,
    vocab: Dict[str, int],
    max_phonemes: int = KOKORO_MAX_PHONEME_TOKENS,
) -> List[int]:
    """Encodes IPA text to Kokoro padded token IDs: `[0, *phonemes[:max_phonemes], 0]`."""
    normalized = normalize_ipa_for_kokoro(ipa_text)
    phoneme_ids: List[int] = []
    for ch in normalized:
        if ch in vocab:
            phoneme_ids.append(int(vocab[ch]))
    if len(phoneme_ids) > max_phonemes:
        phoneme_ids = phoneme_ids[:max_phonemes]
    return [0, *phoneme_ids, 0]


def chunk_phoneme_id_sequences(
    ipa_text: str,
    vocab: Dict[str, int],
    max_phonemes: int = KOKORO_MAX_PHONEME_TOKENS,
) -> List[List[int]]:
    """Splits long IPA strings cleanly into <=510-phoneme Kokoro chunks (never silently truncates)."""
    normalized = normalize_ipa_for_kokoro(ipa_text)
    raw_ids = [int(vocab[ch]) for ch in normalized if ch in vocab]
    if not raw_ids:
        return [[0, 16, 0]]
    if len(raw_ids) <= max_phonemes:
        return [[0, *raw_ids, 0]]

    space_id = vocab.get(" ", 16)
    break_ids = {vocab.get(p, -1) for p in (".", "!", "?", ";", ":", ",")}
    chunks: List[List[int]] = []
    start = 0
    total = len(raw_ids)
    while start < total:
        end = min(total, start + max_phonemes)
        if end < total:
            # Prefer splitting on punctuation or whitespace in the trailing 30% window
            floor = start + int(max_phonemes * 0.65)
            split_at = -1
            for idx in range(end - 1, floor - 1, -1):
                if raw_ids[idx] in break_ids:
                    split_at = idx + 1
                    break
            if split_at == -1:
                for idx in range(end - 1, floor - 1, -1):
                    if raw_ids[idx] == space_id:
                        split_at = idx + 1
                        break
            if split_at > start:
                end = split_at
        piece = raw_ids[start:end]
        if piece:
            chunks.append([0, *piece, 0])
        start = end
    return chunks


def resolve_kokoro_voice_key(
    voice_name: str,
    language: str,
    available_keys: Sequence[str],
) -> Optional[str]:
    """Resolves AvESLuTion Voice ID -> Kokoro-82M voice key present in voices-v1.0.bin."""
    if not available_keys:
        return None
    avail_set = set(available_keys)
    preferred = KOKORO_VOICE_MAP.get((voice_name, language), "bm_george" if language == "en" else "zm_yunxi")
    if preferred in avail_set:
        return preferred
    # Direct key pass-through if user supplied a raw Kokoro ID (e.g. "af_heart")
    if voice_name in avail_set:
        return voice_name
    # Fallback by language prefix (e.g. "zm_" / "zf_" for zh, "bm_" / "am_" / "af_" for en)
    prefixes = ("zm_", "zf_") if language == "zh" else ("bm_", "am_", "af_", "bf_")
    for pref in prefixes:
        for key in available_keys:
            if key.startswith(pref):
                return key
    return available_keys[0]


def compute_kokoro_style_index(token_ids: Sequence[int], table_len: int) -> int:
    """
    Matches `thewh1teagle/kokoro-onnx` v1.0 style indexing:
    `token_ids` is `[0, *phonemes, 0]`, so unpadded phoneme length is `len(token_ids) - 2`.
    """
    if table_len <= 1:
        return 0
    phoneme_len = max(0, len(token_ids) - 2)
    return min(phoneme_len, table_len - 1)


def is_npz_archive_file(path: Path) -> bool:
    """Detects NumPy `.npz` ZIP archives regardless of `.bin` vs `.npz` file extension."""
    try:
        return zipfile.is_zipfile(path)
    except OSError:
        return False


def load_kokoro_voices_file(voices_path: str) -> Any:
    """
    Loads `voices-v1.0.bin` (which in `kokoro-onnx` v1.0 is a NumPy `.npz` archive)
    or a `.npz` archive, with safe fallback to raw flat float32 `.bin` embeddings.
    """
    assert np is not None
    p = Path(voices_path)
    if is_npz_archive_file(p) or p.suffix.lower() == ".npz":
        with np.load(voices_path, allow_pickle=False) as archive:
            return {k: np.asarray(archive[k], dtype=np.float32) for k in archive.files}
    raw = np.fromfile(voices_path, dtype=np.float32)
    usable = (raw.size // 256) * 256
    if usable < 256:
        raise ValueError(f"Kokoro voices file is too small or corrupt: {voices_path}")
    return raw[:usable].reshape(-1, 1, 256)


def select_kokoro_style_vector(
    voices: Any,
    token_ids: Sequence[int],
    voice_name: str,
    language: str,
) -> Any:
    """Extracts exact `float32 [1, 256]` Kokoro style vector indexed by phoneme token length."""
    assert np is not None
    if voices is None:
        return np.zeros((1, 256), dtype=np.float32)

    emb = None
    if isinstance(voices, Mapping):
        key = resolve_kokoro_voice_key(voice_name, language, list(voices.keys()))
        if key is not None:
            emb = np.asarray(voices[key], dtype=np.float32)
    elif hasattr(voices, "files"):
        key = resolve_kokoro_voice_key(voice_name, language, list(voices.files))
        if key is not None:
            emb = np.asarray(voices[key], dtype=np.float32)
    elif isinstance(voices, np.ndarray) and voices.size >= 256:
        emb = np.asarray(voices, dtype=np.float32)

    if emb is None or emb.size < 256:
        return np.zeros((1, 256), dtype=np.float32)

    if emb.ndim == 1:
        return emb[:256].reshape(1, 256).astype(np.float32)
    idx = compute_kokoro_style_index(token_ids, int(emb.shape[0]))
    return emb[idx].reshape(1, 256).astype(np.float32)


def build_kokoro_feed(
    token_ids: Sequence[int],
    voices: Any,
    voice_name: str,
    language: str,
    speed: float,
    input_names: Sequence[str],
) -> Dict[str, Any]:
    """
    Constructs exact Kokoro-82M v1.0 ONNX Runtime input feed dictionary:
      - `tokens` or `input_ids`: `int64` `[1, N]`
      - `style`: `float32` `[1, 256]`
      - `speed`: `float32` `[1]`
    """
    assert np is not None
    names = set(input_names)
    tokens_arr = np.asarray([list(token_ids)], dtype=np.int64)
    style_vec = select_kokoro_style_vector(voices, token_ids, voice_name, language)
    clamped_speed = max(0.5, min(2.0, float(speed)))
    speed_arr = np.asarray([clamped_speed], dtype=np.float32)

    feed: Dict[str, Any] = {}
    if "tokens" in names:
        feed["tokens"] = tokens_arr
    elif "input_ids" in names:
        feed["input_ids"] = tokens_arr
    else:
        raise RuntimeError(
            f"Unsupported Kokoro ONNX input schema: expected 'tokens' or 'input_ids', got {sorted(names)}"
        )

    if "style" in names:
        feed["style"] = style_vec
    if "speed" in names:
        feed["speed"] = speed_arr
    return feed


def maybe_reassemble_models(models_dir: Path) -> None:
    """Runs 03_Models/reassemble_models.py if split .part_* files exist."""
    helper = models_dir / "reassemble_models.py"
    if not helper.is_file():
        return
    has_parts = any(models_dir.glob("*.part_*"))
    if not has_parts:
        return
    try:
        subprocess.run(
            [sys.executable, str(helper), "--models-dir", str(models_dir), "--quiet"],
            check=False,
        )
    except Exception:
        pass


def discover_onnx_models(models_dir: Path = DEFAULT_MODELS_DIR) -> Dict[str, Any]:
    """Inspects 03_Models/ for Kokoro-82M or Piper VITS ONNX models."""
    if not models_dir.is_dir():
        return {"ready": False, "reason": f"Models directory not found: {models_dir}"}

    maybe_reassemble_models(models_dir)

    onnx_files = sorted(models_dir.glob("*.onnx"))
    if not onnx_files:
        return {
            "ready": False,
            "reason": (
                f"No .onnx model weights found in {models_dir}. "
                "Run `bun run setup:onnx-models` on a connected PC to prepare Drive-safe <=8 MB "
                "Kokoro-82M chunks in 03_Models/."
            ),
        }

    # Prefer Kokoro-82M (int8 preferred on CPU over fp32 if both exist)
    kokoro_candidates = [p for p in onnx_files if "kokoro" in p.name.lower()]
    if kokoro_candidates:
        kokoro_candidates.sort(key=lambda p: (0 if "int8" in p.name.lower() else 1, p.name))
        candidate = kokoro_candidates[0]
        voices_bin = next(models_dir.glob("voices*.bin"), None)
        voices_npz = next(models_dir.glob("voices*.npz"), None)
        voices_file = voices_bin or voices_npz
        vocab_json = next(models_dir.glob("*vocab*.json"), None)
        return {
            "ready": ort is not None and np is not None,
            "modelType": "kokoro",
            "modelPath": str(candidate),
            "voicesPath": str(voices_file) if voices_file else None,
            "vocabPath": str(vocab_json) if vocab_json else None,
            "reason": None if (ort is not None and np is not None) else "onnxruntime/numpy not installed",
        }

    # Otherwise check Piper VITS (*.onnx + *.onnx.json)
    for candidate in onnx_files:
        cfg_path = Path(str(candidate) + ".json")
        if cfg_path.is_file():
            return {
                "ready": ort is not None and np is not None,
                "modelType": "piper",
                "modelPath": str(candidate),
                "configPath": str(cfg_path),
                "reason": None if (ort is not None and np is not None) else "onnxruntime/numpy not installed",
            }

    return {
        "ready": False,
        "reason": f"Found {onnx_files[0].name} without matching Piper .onnx.json or Kokoro voices file.",
    }


class OnnxTtsBackend:
    """Air-gapped CPU ONNX Runtime TTS backend supporting Kokoro-82M v1.0 and Piper VITS."""

    def __init__(self, models_dir: Path = DEFAULT_MODELS_DIR) -> None:
        self.models_dir = models_dir
        self.info = discover_onnx_models(models_dir)
        self._session: Any = None
        self._voices: Any = None
        self._vocab: Dict[str, int] = dict(KOKORO_DEFAULT_VOCAB)
        self._piper_cfg: Optional[Dict[str, Any]] = None

    @property
    def is_ready(self) -> bool:
        return bool(self.info.get("ready"))

    def _ensure_loaded(self) -> None:
        if self._session is not None:
            return
        if not self.is_ready or ort is None or np is None:
            raise RuntimeError(self.info.get("reason") or "ONNX TTS backend is not ready.")

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(1, min(4, os.cpu_count() or 2))
        self._session = ort.InferenceSession(
            self.info["modelPath"],
            sess_options=opts,
            providers=["CPUExecutionProvider"],
        )

        if self.info["modelType"] == "kokoro":
            if self.info.get("vocabPath"):
                with open(self.info["vocabPath"], "r", encoding="utf-8") as fh:
                    loaded = json.load(fh)
                    if isinstance(loaded, dict):
                        self._vocab = {str(k): int(v) for k, v in loaded.items()}
            voices_path = self.info.get("voicesPath")
            if voices_path:
                self._voices = load_kokoro_voices_file(voices_path)
        elif self.info["modelType"] == "piper":
            with open(self.info["configPath"], "r", encoding="utf-8") as fh:
                self._piper_cfg = json.load(fh)

    def synthesize(
        self,
        text: str,
        voice_name: str = "OfflineQuentin",
        language: str = "en",
        speed: float = 1.0,
    ) -> Tuple[List[float], int]:
        self._ensure_loaded()
        assert np is not None

        ipa = text_to_ipa(text, language)
        if self.info["modelType"] == "kokoro":
            input_names = [inp.name for inp in self._session.get_inputs()]
            token_chunks = chunk_phoneme_id_sequences(ipa, self._vocab, max_phonemes=KOKORO_MAX_PHONEME_TOKENS)
            segments: List[Any] = []
            for token_ids in token_chunks:
                feed = build_kokoro_feed(
                    token_ids=token_ids,
                    voices=self._voices,
                    voice_name=voice_name,
                    language=language,
                    speed=speed,
                    input_names=input_names,
                )
                outputs = self._session.run(None, feed)
                part_audio = np.asarray(outputs[0], dtype=np.float32).reshape(-1)
                part_audio = np.nan_to_num(part_audio, nan=0.0, posinf=0.0, neginf=0.0)
                part_audio = np.clip(part_audio, -1.0, 1.0)
                if part_audio.size > 0:
                    segments.append(part_audio)

            if not segments:
                raise RuntimeError("Kokoro-82M ONNX returned empty audio output.")
            audio = segments[0] if len(segments) == 1 else np.concatenate(segments)
            return audio.tolist(), KOKORO_SAMPLE_RATE

        # Piper VITS ONNX path
        cfg = self._piper_cfg or {}
        phoneme_id_map: Dict[str, List[int]] = cfg.get("phoneme_id_map", {})
        sample_rate = int(cfg.get("audio", {}).get("sample_rate", 22050))
        ids: List[int] = list(phoneme_id_map.get("^", [1]))
        pad_id = phoneme_id_map.get("_", [0])[0]
        for ch in ipa:
            mapped = phoneme_id_map.get(ch)
            if mapped:
                ids.extend(mapped)
                ids.append(pad_id)
        ids.extend(phoneme_id_map.get("$", [2]))

        phoneme_ids = np.array([ids], dtype=np.int64)
        phoneme_lengths = np.array([len(ids)], dtype=np.int64)
        length_scale = max(0.5, min(2.0, 1.0 / max(0.5, speed)))
        scales = np.array([0.667, length_scale, 0.8], dtype=np.float32)

        feed_piper: Dict[str, Any] = {
            "input": phoneme_ids,
            "input_lengths": phoneme_lengths,
            "scales": scales,
        }
        input_names = {inp.name for inp in self._session.get_inputs()}
        if "sid" in input_names:
            feed_piper["sid"] = np.array([0], dtype=np.int64)

        outputs = self._session.run(None, feed_piper)
        audio = np.asarray(outputs[0], dtype=np.float32).reshape(-1)
        audio = np.clip(np.nan_to_num(audio, nan=0.0, posinf=0.0, neginf=0.0), -1.0, 1.0)
        return audio.tolist(), sample_rate
