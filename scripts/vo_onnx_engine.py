"""
AvESLuTion Voice — Lightweight Air-Gapped CPU ONNX TTS Engine + Pure-Python EN/ZH G2P.

Runs strictly on `onnxruntime` + `numpy` (zero PyTorch, zero GPU, zero `espeak-ng`,
zero outbound internet). Supports self-hosted weights placed in `03_Models/`:
  - Kokoro-82M ONNX (`kokoro-v1.0.onnx` / `kokoro-v1.0.int8.onnx` + `voices-v1.0.bin`/`.npz`)
  - Piper VITS ONNX (`*.onnx` + matching `*.onnx.json` config)

Automatically invokes `03_Models/reassemble_models.py` if Drive `.part_*` chunks
are present and need reassembly before loading.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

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

# Default Kokoro-82M IPA vocabulary (subset + punctuation used by Kokoro v1.0 ONNX)
KOKORO_DEFAULT_VOCAB: Dict[str, int] = {
    ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10,
    '"': 11, "(": 12, ")": 13, " ": 16,
    "A": 24, "I": 25, "O": 31, "Q": 33, "S": 35, "T": 36, "W": 39, "Y": 41,
    "a": 43, "b": 44, "c": 45, "d": 46, "e": 47, "f": 48, "h": 50, "i": 51,
    "j": 52, "k": 53, "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "q": 59,
    "r": 60, "s": 61, "t": 62, "u": 63, "v": 64, "w": 65, "x": 66, "y": 67,
    "z": 68, "ɑ": 69, "ɐ": 70, "ɒ": 71, "æ": 72, "ɔ": 76, "ɕ": 77, "ə": 83,
    "ɛ": 86, "ɜ": 87, "ɡ": 92, "ɪ": 102, "ŋ": 112, "ɹ": 123, "ʃ": 131,
    "ʊ": 135, "ʌ": 138, "ʒ": 147, "ˈ": 156, "ˌ": 157, "ː": 158, "θ": 119,
    "ð": 81, "tʃ": 131, "dʒ": 147,
}

# Mapping AvESLuTion Voice IDs to Kokoro-82M voice embedding keys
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
    ("Charon", "en"): "am_adam",
    ("Charon", "zh"): "zm_yunxi",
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
    "speech": "spiːtʃ", "story": "stɔːɹi", "world": "wɜːɹld", "future": "fjuːtʃəɹ",
    "aveslution": "eɪvɪsluːʃən", "quentin": "kwɛntɪn", "clara": "klɑːɹə",
    "miles": "maɪlz", "arthur": "ɑːɹθəɹ", "python": "paɪθɑn", "hello": "həloʊ",
    "good": "ɡʊd", "evening": "iːvnɪŋ", "morning": "mɔːɹnɪŋ", "today": "tədeɪ",
    "chinese": "tʃaɪniːz", "english": "ɪŋɡlɪʃ", "broadcast": "bɹɔːdkæst",
}

EN_DIGRAPH_RULES: List[Tuple[str, str]] = [
    ("tion", "ʃən"), ("sion", "ʒən"), ("igh", "aɪ"), ("tch", "tʃ"),
    ("ough", "oʊ"), ("th", "θ"), ("sh", "ʃ"), ("ch", "tʃ"), ("ph", "f"),
    ("ng", "ŋ"), ("qu", "kw"), ("ck", "k"), ("ee", "iː"), ("oo", "uː"),
    ("ea", "iː"), ("ai", "eɪ"), ("ay", "eɪ"), ("oa", "oʊ"), ("oi", "ɔɪ"),
    ("oy", "ɔɪ"), ("ou", "aʊ"), ("ow", "oʊ"), ("ar", "ɑːɹ"), ("er", "əɹ"),
    ("ir", "ɜːɹ"), ("or", "ɔːɹ"), ("ur", "ɜːɹ"),
]

EN_CHAR_MAP: Dict[str, str] = {
    "a": "æ", "b": "b", "c": "k", "d": "d", "e": "ɛ", "f": "f", "g": "ɡ",
    "h": "h", "i": "ɪ", "j": "dʒ", "k": "k", "l": "l", "m": "m", "n": "n",
    "o": "ɑ", "p": "p", "q": "k", "r": "ɹ", "s": "s", "t": "t", "u": "ʌ",
    "v": "v", "w": "w", "x": "ks", "y": "j", "z": "z",
}

# Compact Mandarin CJK -> IPA approximation for pure-Python offline G2P
ZH_COMMON_PHONEMES: Dict[str, str] = {
    "你": "ni", "好": "xao", "欢": "xuan", "迎": "iŋ", "来": "lai", "到": "tao",
    "语": "y", "音": "in", "工": "kʊŋ", "作": "tsuo", "室": "ʂʐ", "离": "li",
    "线": "ɕiɛn", "中": "tʂʊŋ", "文": "wən", "英": "iŋ", "故": "ku", "事": "ʂʐ",
    "声": "ʂəŋ", "听": "tʰiŋ", "众": "tʂʊŋ", "晚": "wan", "上": "ʂaŋ", "今": "tɕin",
    "天": "tʰiɛn", "我": "wo", "们": "mən", "的": "tə", "是": "ʂʐ", "在": "tsai",
    "一": "i", "不": "pu", "了": "lə", "人": "ʐən", "这": "tʂə", "有": "iou",
    "大": "ta", "和": "xə", "为": "wei", "让": "ʐaŋ", "更": "kəŋ", "清": "tɕʰiŋ",
    "晰": "ɕi", "自": "tsz", "然": "ʐan", "温": "wən", "暖": "nuan", "全": "tɕʰyɛn",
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


def encode_phonemes_to_ids(ipa_text: str, vocab: Dict[str, int]) -> List[int]:
    ids: List[int] = [0]
    for ch in ipa_text:
        if ch in vocab:
            ids.append(int(vocab[ch]))
    ids.append(0)
    return ids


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
            "reason": f"No .onnx model weights found in {models_dir}. Place Kokoro-82M or Piper VITS ONNX weights in 03_Models/.",
        }

    # Prefer Kokoro-82M if present
    for candidate in onnx_files:
        if "kokoro" in candidate.name.lower():
            voices_npz = next(models_dir.glob("voices*.npz"), None)
            voices_bin = next(models_dir.glob("voices*.bin"), None)
            vocab_json = next(models_dir.glob("*vocab*.json"), None)
            return {
                "ready": ort is not None and np is not None,
                "modelType": "kokoro",
                "modelPath": str(candidate),
                "voicesPath": str(voices_npz or voices_bin) if (voices_npz or voices_bin) else None,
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
    """Air-gapped CPU ONNX Runtime TTS backend supporting Kokoro-82M and Piper VITS."""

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
            if voices_path and voices_path.endswith(".npz"):
                self._voices = np.load(voices_path)
            elif voices_path and voices_path.endswith(".bin"):
                raw = np.fromfile(voices_path, dtype=np.float32)
                self._voices = raw.reshape(-1, 1, 256)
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
            token_ids = encode_phonemes_to_ids(ipa, self._vocab)[:510]
            tokens_arr = np.array([token_ids], dtype=np.int64)
            style_vec = np.zeros((1, 256), dtype=np.float32)
            if self._voices is not None:
                key = KOKORO_VOICE_MAP.get((voice_name, language), "bm_george")
                if hasattr(self._voices, "files") and key in self._voices.files:
                    emb = self._voices[key]
                    idx = min(len(token_ids), emb.shape[0] - 1) if emb.ndim >= 2 else 0
                    style_vec = emb[idx].reshape(1, 256).astype(np.float32)
                elif isinstance(self._voices, np.ndarray) and self._voices.size >= 256:
                    idx = min(len(token_ids), self._voices.shape[0] - 1)
                    style_vec = self._voices[idx].reshape(1, 256).astype(np.float32)

            input_names = {inp.name for inp in self._session.get_inputs()}
            feed: Dict[str, Any] = {}
            if "tokens" in input_names:
                feed["tokens"] = tokens_arr
            elif "input_ids" in input_names:
                feed["input_ids"] = tokens_arr
            if "style" in input_names:
                feed["style"] = style_vec
            if "speed" in input_names:
                feed["speed"] = np.array([float(speed)], dtype=np.float32)

            outputs = self._session.run(None, feed)
            audio = np.asarray(outputs[0], dtype=np.float32).reshape(-1)
            return audio.tolist(), 24000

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
        return audio.tolist(), sample_rate
