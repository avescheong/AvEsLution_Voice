"""
Unit & end-to-end integration tests for AvESLuTion Voice headless Python CLI,
shared expression tag DSP, pure-Python G2P/ONNX discovery, acoustic SRT alignment,
LUFS mastering, and Drive model chunk reassembly.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from vo_cli import run_vo_pipeline  # noqa: E402
from vo_dsp import (  # noqa: E402
    auto_tag_script_offline,
    build_prosody_chunks,
    build_srt_from_cues,
    detect_speech_bounds,
    load_expression_tag_spec,
    parse_dialogue_script,
    read_wav_mono_f32,
    strip_expression_tags,
    trim_chunk_silence,
    write_wav_mono_16bit,
)
from vo_onnx_engine import (  # noqa: E402
    KOKORO_DEFAULT_VOCAB,
    arpabet_to_kokoro_ipa,
    discover_onnx_models,
    encode_phonemes_to_ids,
    pinyin_to_kokoro_ipa,
    text_to_ipa,
)


class TestVoDspAndCli(unittest.TestCase):
    def test_shared_expression_tags_has_30_tags(self) -> None:
        tags = load_expression_tag_spec()
        self.assertEqual(len(tags), 30)
        self.assertIn("thoughtful", tags)
        self.assertIn("dramatic pause", tags)
        self.assertIn("softly fades", tags)

    def test_strip_and_offline_auto_tag(self) -> None:
        raw = "Welcome to AvESLuTion Voice. Have you ever heard a studio run offline? Let us listen!"
        tagged = auto_tag_script_offline(raw, language="en", style_id="documentary", intensity="natural")
        self.assertIn("[", tagged)
        self.assertEqual(strip_expression_tags(tagged), raw)

        zh_raw = "欢迎来到 AvESLuTion Voice。你准备好开启离线创作了吗？让我们立刻出发！"
        zh_tagged = auto_tag_script_offline(zh_raw, language="zh", style_id="conversational", intensity="natural")
        self.assertIn("[", zh_tagged)
        self.assertEqual(strip_expression_tags(zh_tagged), zh_raw)

    def test_parse_dialogue_and_prosody_chunks(self) -> None:
        script = "[Quentin]: [thoughtful] Welcome everyone. [short pause] Today we test offline audio.\n[Clara]: [warm] 很高兴和大家见面！"
        turns = parse_dialogue_script(script)
        self.assertEqual(len(turns), 2)
        self.assertEqual(turns[0].voice_name, "OfflineQuentin")
        self.assertEqual(turns[1].voice_name, "OfflineFemale")
        self.assertEqual(turns[1].language, "zh")

        chunks = build_prosody_chunks(turns[0].text, language="en", style_id="documentary")
        self.assertEqual(len(chunks), 2)
        self.assertGreaterEqual(chunks[0].pause_after_ms, 420)

    def test_pure_python_g2p_bilingual(self) -> None:
        ipa_en = text_to_ipa("Welcome to AvESLuTion Voice!", "en")
        self.assertTrue(len(ipa_en) > 5)
        ids = encode_phonemes_to_ids(ipa_en, KOKORO_DEFAULT_VOCAB)
        self.assertEqual(ids[0], 0)
        self.assertEqual(ids[-1], 0)
        self.assertGreater(len(ids), 6)

        ipa_zh = text_to_ipa("你好，欢迎来到语音工作室！", "zh")
        self.assertTrue(len(ipa_zh) > 5)

    def test_acoustic_speech_onset_detection(self) -> None:
        sr = 24000
        # 0.4s silence + 0.6s 440Hz tone + 0.4s silence = 1.4s total
        samples = [0.0] * int(sr * 0.4)
        samples += [0.4 * math.sin(2.0 * math.pi * 440.0 * i / sr) for i in range(int(sr * 0.6))]
        samples += [0.0] * int(sr * 0.4)
        onset, offset = detect_speech_bounds(samples, sr)
        self.assertGreater(onset, 0.30)
        self.assertLess(onset, 0.45)
        self.assertGreater(offset, 0.95)
        self.assertLess(offset, 1.15)

        srt = build_srt_from_cues(
            [{"speaker": "Quentin", "text": "[warm] Hello world.", "startSec": onset, "endSec": offset}],
            include_speakers=True,
        )
        self.assertIn("[Quentin] Hello world.", srt)
        self.assertNotIn("[warm]", srt)

    def test_cli_end_to_end_pipeline_and_zip_pack(self) -> None:
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_test_"))
        try:
            job_file = tmp / "job.json"
            job_file.write_text(
                json.dumps(
                    {
                        "jobId": "test-smoke-01",
                        "title": "Smoke Test Episode",
                        "language": "en",
                        "styleId": "documentary",
                        "targetLufs": -14,
                        "masteringPreset": "broadcast",
                        "turns": [
                            {
                                "speaker": "Quentin",
                                "voiceName": "OfflineQuentin",
                                "language": "en",
                                "styleId": "documentary",
                                "text": "[thoughtful] Testing closed-loop offline voiceover rendering.",
                                "pauseAfterMs": 280,
                            },
                            {
                                "speaker": "Arthur",
                                "voiceName": "ElderMan",
                                "language": "zh",
                                "styleId": "storyteller",
                                "text": "[warm] 老灯塔见证了无数夜晚的归航。",
                                "pauseAfterMs": 200,
                            },
                        ],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            out_dir = tmp / "out"
            manifest = run_vo_pipeline(
                input_path=job_file,
                out_dir=out_dir,
                engine="bundled",
                pack_zip=True,
            )
            self.assertEqual(manifest["brand"], "AvESLuTion Voice")
            self.assertEqual(manifest["mastering"]["targetLufs"], -14.0)
            self.assertEqual(len(manifest["cues"]), 2)
            self.assertTrue((out_dir / "master_vo.wav").is_file())
            self.assertTrue((out_dir / "master_vo.srt").is_file())
            self.assertTrue((out_dir / "cues.json").is_file())
            self.assertTrue((out_dir / "vo_result_pack.zip").is_file())
            if shutil.which("ffmpeg"):
                self.assertTrue((out_dir / "master_vo.mp3").is_file())

            srt_body = (out_dir / "master_vo.srt").read_text(encoding="utf-8")
            self.assertNotIn("[thoughtful]", srt_body)
            self.assertNotIn("[warm]", srt_body)
            self.assertIn("[Quentin]", srt_body)
            self.assertIn("[Arthur]", srt_body)

            # Verify Windows-safe archive external_attr (0x20) in vo_result_pack.zip
            with zipfile.ZipFile(out_dir / "vo_result_pack.zip", "r") as zf:
                self.assertIsNone(zf.testzip())
                for info in zf.infolist():
                    self.assertEqual(info.external_attr & 0x20, 0x20)
                self.assertIn("master_vo.wav", zf.namelist())
                self.assertIn("cues.json", zf.namelist())
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_reassemble_models_roundtrip_dual_files_and_drive_cap_warning(self) -> None:
        helper = REPO_ROOT / "03_Models" / "reassemble_models.py"
        if not helper.is_file():
            self.skipTest("03_Models/reassemble_models.py not created yet")
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_parts_"))
        try:
            onnx_payload = b"AvESLuTion-Kokoro-INT8-ONNX-" * 4500
            voices_payload = b"PK\x03\x04AvESLuTion-Voices-NPZ-" * 2500
            orig_onnx = tmp / "kokoro-v1.0.int8.onnx"
            orig_voices = tmp / "voices-v1.0.bin"
            orig_onnx.write_bytes(onnx_payload)
            orig_voices.write_bytes(voices_payload)

            # Split BOTH files in a single command with --remove-original
            proc = subprocess.run(
                [
                    sys.executable,
                    str(helper),
                    "--split",
                    str(orig_onnx),
                    str(orig_voices),
                    "--chunk-mb",
                    "0.04",
                    "--remove-original",
                    "--models-dir",
                    str(tmp),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0)
            self.assertFalse(orig_onnx.exists())
            self.assertFalse(orig_voices.exists())
            self.assertTrue((tmp / "kokoro-v1.0.int8.onnx.part_001").is_file())
            self.assertTrue((tmp / "voices-v1.0.bin.part_001").is_file())
            self.assertTrue((tmp / "SHA256SUMS.txt").is_file())

            # Reassemble both files and verify byte-exact integrity
            subprocess.run(
                [sys.executable, str(helper), "--models-dir", str(tmp)],
                check=True,
            )
            self.assertEqual(orig_onnx.read_bytes(), onnx_payload)
            self.assertEqual(orig_voices.read_bytes(), voices_payload)

            # Verify > 9.5 MB emits a stderr warning about the hard 10 MB Drive limit
            warn_proc = subprocess.run(
                [
                    sys.executable,
                    str(helper),
                    "--split",
                    str(orig_voices),
                    "--chunk-mb",
                    "12",
                    "--models-dir",
                    str(tmp),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertIn("10 MB", warn_proc.stderr)
            self.assertIn("exceeds 9.5 MB", warn_proc.stderr)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_prepare_onnx_models_local_staging_chunks_and_cleans_originals(self) -> None:
        from prepare_onnx_models import prepare_onnx_models

        tmp = Path(tempfile.mkdtemp(prefix="aveslution_prep_"))
        try:
            src_dir = tmp / "src"
            models_dir = tmp / "models"
            src_dir.mkdir()
            (src_dir / "kokoro-v1.0.int8.onnx").write_bytes(b"K" * 120_000)
            (src_dir / "voices-v1.0.bin").write_bytes(b"V" * 70_000)

            summary = prepare_onnx_models(
                models_dir=models_dir,
                variant="int8",
                chunk_mb=0.05,
                keep_unsplit=False,
                skip_smoke_test=True,
                skip_dictionaries=True,
                local_source_dir=src_dir,
            )
            self.assertGreaterEqual(summary["chunksPerFile"]["kokoro-v1.0.int8.onnx"], 2)
            self.assertGreaterEqual(summary["chunksPerFile"]["voices-v1.0.bin"], 2)
            # Unsplit originals removed; only Drive-safe chunks + SHA256SUMS.txt remain
            self.assertFalse((models_dir / "kokoro-v1.0.int8.onnx").exists())
            self.assertFalse((models_dir / "voices-v1.0.bin").exists())
            self.assertTrue((models_dir / "SHA256SUMS.txt").is_file())
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_kokoro_v10_schema_indexing_chunking_and_npz_detection(self) -> None:
        from vo_onnx_engine import (
            KOKORO_MAX_PHONEME_TOKENS,
            chunk_phoneme_id_sequences,
            compute_kokoro_style_index,
            is_npz_archive_file,
            resolve_kokoro_voice_key,
        )

        # Verify long IPA text splits cleanly into <=510-phoneme chunks (each padded [0, ..., 0])
        long_ipa = "wɛlkəm tuː eɪvɪsluːʃən vɔɪs. " * 60
        chunks = chunk_phoneme_id_sequences(long_ipa, KOKORO_DEFAULT_VOCAB)
        self.assertGreater(len(chunks), 1)
        for seq in chunks:
            self.assertEqual(seq[0], 0)
            self.assertEqual(seq[-1], 0)
            self.assertLessEqual(len(seq) - 2, KOKORO_MAX_PHONEME_TOKENS)

        # Verify style index uses unpadded phoneme length and clamps safely
        self.assertEqual(compute_kokoro_style_index([0, 43, 44, 45, 0], 510), 3)
        self.assertEqual(compute_kokoro_style_index([0] + [43] * 510 + [0], 510), 509)

        # Verify voice key resolution for EN/ZH + fallback
        keys = ["af_bella", "bm_george", "zm_yunxi", "zf_xiaoxiao"]
        self.assertEqual(resolve_kokoro_voice_key("OfflineQuentin", "en", keys), "bm_george")
        self.assertEqual(resolve_kokoro_voice_key("OfflineFemale", "zh", keys), "zf_xiaoxiao")
        self.assertEqual(resolve_kokoro_voice_key("UnknownVoice", "zh", keys), "zm_yunxi")

        # Verify ZIP/.npz magic detection on voices-v1.0.bin filename
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_npz_"))
        try:
            fake_bin_npz = tmp / "voices-v1.0.bin"
            with zipfile.ZipFile(fake_bin_npz, "w") as zf:
                zf.writestr("bm_george.npy", b"dummy")
            self.assertTrue(is_npz_archive_file(fake_bin_npz))

            # If numpy is installed in the test environment (e.g. Gemini Linux VM), verify exact tensor shapes/dtypes
            try:
                import numpy as np  # type: ignore
                from vo_onnx_engine import build_kokoro_feed, load_kokoro_voices_file

                real_npz_bin = tmp / "voices-v1.0-real.bin"
                with open(real_npz_bin, "wb") as fh:
                    np.savez(
                        fh,
                        bm_george=np.ones((510, 1, 256), dtype=np.float32) * 0.25,
                        zf_xiaoxiao=np.ones((510, 1, 256), dtype=np.float32) * 0.75,
                    )
                voices = load_kokoro_voices_file(str(real_npz_bin))
                tokens = encode_phonemes_to_ids(text_to_ipa("Hello world.", "en"), KOKORO_DEFAULT_VOCAB)

                feed_tokens = build_kokoro_feed(
                    tokens, voices, "OfflineQuentin", "en", 1.05, ["tokens", "style", "speed"]
                )
                self.assertEqual(feed_tokens["tokens"].dtype, np.int64)
                self.assertEqual(feed_tokens["tokens"].shape, (1, len(tokens)))
                self.assertEqual(feed_tokens["style"].dtype, np.float32)
                self.assertEqual(feed_tokens["style"].shape, (1, 256))
                self.assertAlmostEqual(float(feed_tokens["style"][0, 0]), 0.25, places=5)
                self.assertEqual(feed_tokens["speed"].dtype, np.float32)
                self.assertEqual(feed_tokens["speed"].shape, (1,))

                feed_input_ids = build_kokoro_feed(
                    tokens, voices, "OfflineFemale", "zh", 1.0, ["input_ids", "style", "speed"]
                )
                self.assertIn("input_ids", feed_input_ids)
                self.assertEqual(feed_input_ids["input_ids"].dtype, np.int64)
                self.assertAlmostEqual(float(feed_input_ids["style"][0, 0]), 0.75, places=5)
            except ImportError:
                pass
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_trim_chunk_silence_removes_excess_edges(self) -> None:
        sr = 24000
        # 0.45s leading silence + 0.50s speech tone + 0.55s trailing silence = 1.50s
        lead = [0.0] * int(sr * 0.45)
        body = [0.35 * math.sin(2.0 * math.pi * 320.0 * i / sr) for i in range(int(sr * 0.50))]
        tail = [0.0] * int(sr * 0.55)
        trimmed = trim_chunk_silence(lead + body + tail, sr, max_edge_silence_ms=150)
        trimmed_sec = len(trimmed) / float(sr)
        # Should drop ~0.9s of excess silence and keep ~0.58s (body + short lead/tail cushions)
        self.assertGreater(trimmed_sec, 0.50)
        self.assertLess(trimmed_sec, 0.72)

        # Short edges (<= 150 ms) must stay intact
        short_clip = [0.0] * int(sr * 0.08) + body + [0.0] * int(sr * 0.08)
        untouched = trim_chunk_silence(short_clip, sr, max_edge_silence_ms=150)
        self.assertEqual(len(untouched), len(short_clip))

    def test_dictionary_g2p_stress_marks_and_fp16_priority(self) -> None:
        from prepare_onnx_models import build_cmudict_ipa_gz, build_zh_pinyin_ipa_gz, prepare_onnx_models

        # Verify ARPAbet -> stressed Kokoro IPA
        self.assertEqual(arpabet_to_kokoro_ipa("IH0 M AE1 JH AH0 N"), "ɪmˈæʤən")
        self.assertEqual(arpabet_to_kokoro_ipa("K AH0 M P L IY1 T L IY0"), "kəmplˈitli")
        self.assertEqual(arpabet_to_kokoro_ipa("F OW1 L D ER0"), "fˈoʊldɚ")
        self.assertIn("ˈ", arpabet_to_kokoro_ipa("IH0 M AE1 JH AH0 N"))
        self.assertIn("ˌ", arpabet_to_kokoro_ipa("D AA2 K Y AH0 M EH1 N T ER0 IY0"))

        # Verify Mandarin Pinyin -> Kokoro IPA
        self.assertEqual(pinyin_to_kokoro_ipa("zhōng"), "ʈʂʊŋ")
        self.assertEqual(pinyin_to_kokoro_ipa("hǎo"), "xao")

        tmp = Path(tempfile.mkdtemp(prefix="aveslution_g2p_fp16_"))
        try:
            src_dir = tmp / "src"
            models_dir = tmp / "models"
            src_dir.mkdir()
            (src_dir / "kokoro-v1.0.fp16.onnx").write_bytes(b"F16" * 40_000)
            (src_dir / "voices-v1.0.bin").write_bytes(b"V10" * 20_000)
            (src_dir / "cmudict.dict").write_text(
                "imagine IH0 M AE1 JH AH0 N\n"
                "completely K AH0 M P L IY1 T L IY0\n"
                "folder F OW1 L D ER0\n"
                "quantum K W AA1 N T AH0 M\n",
                encoding="utf-8",
            )
            (src_dir / "pinyin.txt").write_text(
                "U+9F99: lóng # 龙\nU+51E4: fèng # 凤\n",
                encoding="utf-8",
            )

            summary = prepare_onnx_models(
                models_dir=models_dir,
                variant="fp16",
                chunk_mb=0.05,
                keep_unsplit=True,
                skip_smoke_test=True,
                local_source_dir=src_dir,
            )
            self.assertEqual(summary["g2pDictionaries"]["cmudict"], 4)
            self.assertEqual(summary["g2pDictionaries"]["zhPinyin"], 2)
            self.assertTrue((models_dir / "cmudict_ipa.json.gz").is_file())
            self.assertTrue((models_dir / "zh_pinyin_ipa.json.gz").is_file())

            ipa_en = text_to_ipa("Imagine a completely quantum folder.", "en", models_dir=models_dir)
            self.assertIn("ɪmˈæʤən", ipa_en)
            self.assertIn("kəmplˈitli", ipa_en)
            self.assertIn("kwˈɑntəm", ipa_en)
            self.assertIn("fˈoʊldɚ", ipa_en)

            ipa_zh = text_to_ipa("龙凤", "zh", models_dir=models_dir)
            self.assertIn("lʊŋ", ipa_zh)
            self.assertIn("fəŋ", ipa_zh)

            # Verify FP16 takes priority over INT8 when both exist
            (models_dir / "kokoro-v1.0.int8.onnx").write_bytes(b"I8" * 10_000)
            info = discover_onnx_models(models_dir)
            self.assertEqual(info["modelType"], "kokoro")
            self.assertTrue(info["modelPath"].endswith("kokoro-v1.0.fp16.onnx"))
            self.assertTrue(info["g2pDictionaries"]["cmudict"])
            self.assertTrue(info["g2pDictionaries"]["zhPinyin"])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_tier1_ingest_mode_and_mp3_only_drive_pack(self) -> None:
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_ingest_"))
        try:
            sr = 24000
            takes_dir = tmp / "takes"
            takes_dir.mkdir()

            # Turn 1 WAV with excess 0.5s leading/trailing silence (tests silence trim too)
            t1_samples = (
                [0.0] * int(sr * 0.5)
                + [0.3 * math.sin(2.0 * math.pi * 260.0 * i / sr) for i in range(int(sr * 0.7))]
                + [0.0] * int(sr * 0.5)
            )
            turn1_wav = takes_dir / "turn_01.wav"
            write_wav_mono_16bit(turn1_wav, t1_samples, sr)

            # Turn 2 MP3 (if ffmpeg available) or WAV
            t2_samples = [0.3 * math.sin(2.0 * math.pi * 390.0 * i / sr) for i in range(int(sr * 0.6))]
            turn2_wav = takes_dir / "turn_02_src.wav"
            write_wav_mono_16bit(turn2_wav, t2_samples, sr)
            if shutil.which("ffmpeg"):
                turn2_audio = takes_dir / "turn_02.mp3"
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-v", "error", "-i", str(turn2_wav),
                        "-codec:a", "libmp3lame", "-b:a", "192k", str(turn2_audio),
                    ],
                    check=True,
                )
                turn2_wav.unlink()
            else:
                turn2_audio = takes_dir / "turn_02.wav"
                turn2_wav.rename(turn2_audio)

            job_file = tmp / "ingest_job.json"
            job_file.write_text(
                json.dumps(
                    {
                        "jobId": "tier1-ingest-01",
                        "title": "Tier 1 Studio Ingest Episode",
                        "language": "en",
                        "targetLufs": -16,
                        "turns": [
                            {
                                "speaker": "Quentin",
                                "voiceName": "OfflineQuentin",
                                "text": "[thoughtful] Welcome to Tier One studio ingest.",
                                "pauseAfterMs": 260,
                            },
                            {
                                "speaker": "Clara",
                                "voiceName": "OfflineFemale",
                                "text": "Broadcast mastering and acoustic subtitles run automatically.",
                                "pauseAfterMs": 200,
                            },
                        ],
                    }
                ),
                encoding="utf-8",
            )

            out_dir = tmp / "out"
            manifest = run_vo_pipeline(
                input_path=job_file,
                ingest_dir=takes_dir,
                out_dir=out_dir,
                engine="auto",  # Must auto-select Tier 1 Primary 'ingest'
                pack_zip=True,
                pack_mp3_only=True,
            )

            self.assertEqual(manifest["version"], "1.1.2")
            self.assertEqual(manifest["engineUsed"], "ingest")
            self.assertEqual(manifest["engineTier"], "tier1-primary")
            self.assertEqual(manifest["mastering"]["masteringPreset"], "studio")
            self.assertEqual(len(manifest["cues"]), 2)
            # Excess 1.0s of silence on turn 1 must be trimmed away
            seg1_samples, seg1_sr = read_wav_mono_f32(out_dir / "seg_01.wav")
            self.assertLess(len(seg1_samples) / float(seg1_sr), 1.0)

            zip_path = out_dir / "vo_result_pack.zip"
            self.assertTrue(zip_path.is_file())
            self.assertLess(zip_path.stat().st_size, 10 * 1024 * 1024)
            with zipfile.ZipFile(zip_path, "r") as zf:
                names = zf.namelist()
                self.assertIn("master_vo.srt", names)
                self.assertIn("cues.json", names)
                if shutil.which("ffmpeg"):
                    self.assertIn("master_vo.mp3", names)
                    self.assertNotIn("master_vo.wav", names)
                    self.assertEqual(manifest["files"]["resultPackMode"], "mp3-only")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_bug_fixes_chinese_autotag_number_verbalization_and_no_final_trailing_silence(self) -> None:
        # 1. Chinese auto-tagger splits sentences without ASCII spaces after 。！？
        zh_script = "清晨的薄雾掠过古桥。你听见远处的钟声了吗？这真是令人难忘的时刻！"
        tagged_zh = auto_tag_script_offline(zh_script, language="zh", style_id="documentary", intensity="natural")
        self.assertGreaterEqual(tagged_zh.count("["), 2)
        self.assertIn("[curious]", tagged_zh)

        # 2. ONNX G2P verbalizes digits instead of dropping them from Kokoro vocab
        ipa_en_num = text_to_ipa("In 2026 there are 16 studio voices.", "en")
        ids_en_num = encode_phonemes_to_ids(ipa_en_num, KOKORO_DEFAULT_VOCAB)
        ipa_en_no_num = text_to_ipa("In there are studio voices.", "en")
        ids_en_no_num = encode_phonemes_to_ids(ipa_en_no_num, KOKORO_DEFAULT_VOCAB)
        self.assertGreater(len(ids_en_num), len(ids_en_no_num) + 8)

        ipa_zh_num = text_to_ipa("2026年17位学生", "zh")
        self.assertFalse(any(ch.isdigit() for ch in ipa_zh_num))

        # 3. Pipeline must NOT append final turn's pauseAfterMs as dead silence
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_notrail_"))
        try:
            sr = 24000
            takes_dir = tmp / "takes"
            takes_dir.mkdir()
            tone = [0.3 * math.sin(2.0 * math.pi * 300.0 * i / sr) for i in range(int(sr * 0.5))]
            write_wav_mono_16bit(takes_dir / "turn_01.wav", tone, sr)
            job_file = tmp / "single.json"
            job_file.write_text(
                json.dumps(
                    {
                        "title": "No Trailing Dead Silence",
                        "language": "en",
                        "turns": [{"speaker": "Quentin", "text": "Half second test.", "pauseAfterMs": 2000}],
                    }
                ),
                encoding="utf-8",
            )
            out_dir = tmp / "out"
            manifest = run_vo_pipeline(
                input_path=job_file,
                ingest_dir=takes_dir,
                out_dir=out_dir,
                engine="ingest",
            )
            # If the 2000ms final pause had been appended, duration would be ~2.5s instead of ~0.5s
            self.assertLess(manifest["durationSec"], 1.0)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()

