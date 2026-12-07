# 02_Outputs — Rendered Broadcast-Mastered Voiceover Bundles

Every run of `scripts/vo_cli.py` writes a self-contained episode folder here:

```text
02_Outputs/<episode_name>/
├── seg_01.wav            # Individual 24 kHz mono prosody-shaped segment WAVs
├── seg_02.wav
├── master_vo.wav         # Broadcast-mastered 24 kHz 16-bit mono WAV (-16 or -14 LUFS)
├── master_vo.mp3         # 192 kbps MP3 ready for web/video editors
├── master_vo.srt         # Acoustically aligned, tag-free subtitle file
├── cues.json             # Machine-readable segment timings, speakers, LUFS & engine metadata
└── vo_result_pack.zip    # 1-click importable pack for the AvESLuTion Voice Web UI
```

To load a finished episode back into the browser app, click **Import Result Pack** in Studio or Settings and pick `vo_result_pack.zip` (or `cues.json` + `master_vo.wav`).
