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
    strip_expression_tags,
)
from vo_onnx_engine import encode_phonemes_to_ids, KOKORO_DEFAULT_VOCAB, text_to_ipa  # noqa: E402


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

    def test_reassemble_models_roundtrip(self) -> None:
        helper = REPO_ROOT / "03_Models" / "reassemble_models.py"
        if not helper.is_file():
            self.skipTest("03_Models/reassemble_models.py not created yet")
        tmp = Path(tempfile.mkdtemp(prefix="aveslution_parts_"))
        try:
            payload = b"AvESLuTion-ONNX-Payload-" * 5000
            orig = tmp / "demo_model.onnx"
            orig.write_bytes(payload)
            subprocess.run(
                [sys.executable, str(helper), "--split", str(orig), "--chunk-mb", "0.05", "--models-dir", str(tmp)],
                check=True,
            )
            orig.unlink()
            self.assertTrue((tmp / "demo_model.onnx.part_001").is_file())
            self.assertTrue((tmp / "SHA256SUMS.txt").is_file())

            subprocess.run(
                [sys.executable, str(helper), "--models-dir", str(tmp)],
                check=True,
            )
            self.assertTrue(orig.is_file())
            self.assertEqual(orig.read_bytes(), payload)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
