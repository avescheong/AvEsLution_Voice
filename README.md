# AvESLuTion Voice — Text to Audio Studio

**AvESLuTion Voice** is a bilingual (**English & Mandarin Chinese**) text-to-audio, multi-voice dialogue, and audio mastering studio powered by Gemini neural speech synthesis, client-side DSP (speed/pitch processing, loudness normalization, MP3/WAV/SRT export), and local IndexedDB project storage.

---

## Key Features

### 1. Single Narrator Studio
- **11 EN & ZH Voices**: Adult (`Kore`, `Puck`, `Charon`, `Fenrir`, `Zephyr`), Senior (`Arthur`, `Eleanor`), Teen (`Lucas`, `Chloe`), and Child (`Leo`, `Mia`) character personas.
- **6 Narrator Styles**: `Documentary`, `Conversational`, `News Anchor`, `Storyteller`, `Calm & Meditative`, and `Commercial`, plus optional custom delivery direction notes.
- **EN ↔ ZH Translation & Language Detection**: One-click script/title translation with Undo history, optional auto-translate on language toggle, and mismatch detection when Chinese/English text is pasted into the opposite mode.
- **Smart Script Import**: Import `.txt` or `.md` files (or paste long scripts >3,500 chars) without truncation—scripts automatically split cleanly at paragraph/sentence boundaries into a multi-part chapter bar.
- **Instant Local Auditions**: Preview voices via Web Speech browser TTS immediately when no Gemini API key is configured, or neural Gemini TTS once a key is added.

### 2. Multi-Voice Dialogue & Master Episode Stitcher
- **Multi-Voice Dialogue Composer**: Write or paste `[VoiceName]: Line` dialogue scripts (supports English and Chinese speaker names), pick per-turn voices, narrator styles, and pause gaps (`0s`–`1.5s`), or start from built-in EN/ZH dialogue presets, then synthesize and stitch the entire conversation into one master track.
- **Stitch Library Clips (100% Offline)**: Sequence, reorder, and merge saved voiceovers, microphone recordings, or uploaded audio clips directly in your browser with customizable silence gaps, multi-rate resampling (`24 kHz`), `10 ms` cosine edge cross-fades, and `-1.0 dBFS` peak loudness normalization.

### 3. Interactive Waveform Deck & Exports
- **Precision Scrubbing & Transport**: Click or drag across the waveform with a live hover timestamp indicator, `Space`/`Enter` play/pause, `ArrowLeft`/`ArrowRight` ±5% seeking, and `Home`/`End` navigation.
- **Non-Destructive Speed & Pitch DSP**: Debounced client-side WSOLA time-stretching (`0.50x–2.00x`) and pitch shifting (`-6 st` to `+6 st`) that preserve your playhead position and playback state while adjusting.
- **Synchronized Teleprompter & A/B Compare**: Click any sentence or speaker cue (`[Charon]`, `[Kore]`, etc.) to jump straight to that moment, or compare two takes side-by-side.
- **MP3, WAV & SRT Subtitles**: Export `128k` / `192k` / `256k` CBR MP3, 16-bit mono WAV, or time-aligned `.srt` subtitle files (automatically including `[Speaker]` tags for stitched multi-voice episodes).

### 4. Voice Recorder & Audio Upload
- **Live Mic Recording**: Capture microphone takes with a real-time 16-bar VU input meter.
- **Upload Existing Audio**: Import `.wav`, `.mp3`, `.m4a`, `.webm`, or `.ogg` files into the studio.
- **Pre-Save Review Stage**: Listen to the waveform, trim/discard & re-record, or save directly to your Projects library.

### 5. Voices Directory, Projects Library & Workspace Branding
- **Voices Directory**: Safely audition all 11 voices across English/Chinese and any of the 6 narrator styles without modifying your active Studio script.
- **Projects Dashboard**: Search, filter (source, language, starred), sort, play inline with live elapsed waveform progress, rename (`Pencil` or click title, `Escape` to cancel), duplicate, and quick-export MP3/WAV/SRT.
- **Workspace Settings & Branding**: Configure & verify your Gemini API key in-app, switch across 6 accent color palettes (`Cobalt`, `Indigo`, `Emerald`, `Amber`, `Rose`, `Slate`) and 4 typography pairings, sync a dynamic SVG favicon, and export custom-colored SVG/PNG brand logos.

---

## Quick Start

### Option A: Run from Source (Recommended for Development)

**Prerequisites**: [Bun](https://bun.sh/) (`1.4+`)

1. Install dependencies:
   ```powershell
   bun install
   ```
2. Start the local server:
   ```powershell
   bun run dev
   ```
3. Open [http://localhost:3000](http://localhost:3000) in your browser.

To run a production build from source:
```powershell
bun run build
$env:NODE_ENV="production"; bun run start
```

### Option B: Standalone Windows Executable (`AvESLuTion_Voice.exe`)

Build a single-file portable Windows `.exe` with the entire frontend bundle embedded inside:

```powershell
bun run build:exe
```

This outputs `AvESLuTion_Voice.exe` in the project root. You can copy or move it anywhere on Windows:
1. Double-click `AvESLuTion_Voice.exe`.
2. A console window opens showing the active URL (`http://localhost:3000`, automatically choosing the next available port if `3000` is in use) and launches your default browser.
3. Keep the console window open while using the app; press `Ctrl+C` or close the window to stop.

---

## Gemini API Key & Permanent Offline Arthur Voice

Offline playback, speed/pitch DSP, microphone recording, audio file upload, **Stitch Library Clips**, MP3/WAV/SRT export, and **Arthur (`Old Man · Aged Baritone`)** zero-shot neural voice cloning (English & Mandarin Chinese) work out of the box with **no API key**.

### Permanent Offline Voice Asset (`Arthur — Old Man · Aged Baritone`)
- Powered by **F5-TTS v1 Base** on local CUDA GPU (`RTX 3070`) / CPU inside `offline_voices/arthur/` using your clean studio reference voice (`arthur_ref.wav` + `arthur_ref.txt`), pre-cached weights (`hf_cache/`), and isolated Python 3.11 environment (`venv/`).
- When running `AvESLuTion_Voice.exe`, keep the `offline_voices/` folder next to the `.exe` to retain offline Arthur voice cloning.

To enable all **11 Cloud Gemini Voices** and **AI EN ↔ ZH Script Translation**, configure an API key using either method:

1. **In the App UI**:
   - Open **Settings → Gemini Speech & Translation Engine**.
   - Paste your Gemini API key (`AIza...`) and click **Save & Verify Key** (stored locally in your browser's `localStorage`).
2. **Via `.env` File**:
   - Copy `.env.example` to `.env` in the project root (or place a `.env` file in the same folder as `AvESLuTion_Voice.exe`):
     ```env
     GEMINI_API_KEY="your-actual-gemini-api-key"
     ```
   - Restart the server or `.exe`.

---

## How to Use AvESLuTion Voice

1. **Create a Single-Narrator Clip**:
   - In **Studio → Single Narrator**, enter a title and script (or load a sample / import `.txt` or `.md`).
   - Select **English** or **中文 (普通话)**, choose a **Voice** and **Narrator Style**, optionally add a **Delivery direction**, and adjust **Speed** / **Voice pitch**.
   - Click **Generate Audio** (or press `Ctrl+Enter` / `Cmd+Enter`), then preview and export as **MP3**, **WAV**, or **SRT**.
2. **Produce a Multi-Voice Episode**:
   - Switch to **Studio → Multi-Voice & Episode Stitcher**.
   - Use **Multi-Voice Dialogue** to compose or paste `[Kore]: ...` / `[Charon]: ...` speaker lines and click **Synthesize Multi-Voice Episode**.
   - Or use **Stitch Library Clips** to assemble any existing projects/recordings offline, tune silence gaps and `-1.0 dBFS` normalization, and click **Merge into Master Episode**.
3. **Record or Import Your Own Audio**:
   - Click **Record Voice** in the sidebar (or **Record** on mobile), record from your microphone or click **Upload Audio**, review the waveform, and click **Save to Studio**.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start Express API + Vite dev middleware on `http://localhost:3000` |
| `bun run build` | Build production frontend assets into `dist/` |
| `bun run start` | Serve production `dist/` and Express API (`NODE_ENV=production`) |
| `bun run build:exe` | Build Vite bundle and compile standalone `AvESLuTion_Voice.exe` |
| `bun run setup:arthur-offline` | Verify the local offline Arthur F5-TTS voice clone asset installation |
| `bun test` | Run unit tests across `src/utils/*.test.ts` and `src/server/*.test.ts` |
| `bun run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `bun run clean` | Remove `dist/` build artifacts |

---

## Project Structure

```text
AvEsLution_Voice/
├── index.html                  # App shell, fonts, metadata & favicon link
├── server.ts                   # Dev/prod Express + Vite entry server
├── scripts/
│   ├── arthur_f5_worker.py     # Persistent warm CUDA/CPU F5-TTS worker for offline Arthur cloning
│   ├── build-exe.ts            # Bundles dist/ and compiles AvESLuTion_Voice.exe
│   └── install-arthur-offline.ts # Verifies offline Arthur F5-TTS assets and venv
└── src/
    ├── App.tsx                 # Root state, IndexedDB hydration & tab routing
    ├── server/
    │   ├── createApiApp.ts     # Shared Express API routes (/api/tts/generate, /api/translate, /api/status, /api/settings/verify-key)
    │   ├── offlineArthurTts.ts # Offline Arthur F5-TTS synthesis bridge & audio post-processing
    │   └── standalone.ts       # Embedded static asset server for Windows .exe
    ├── components/
    │   ├── StudioView.tsx      # Script editor, chapters, voice/style & acoustic controls
    │   ├── EpisodeComposer.tsx # Multi-Voice Dialogue & Offline Clip Stitcher
    │   ├── WaveformPlayer.tsx  # Drag-scrubbing player, A/B compare, teleprompter & exports
    │   ├── VoiceRecorderPanel.tsx # Mic VU meter recorder, audio uploader & take review
    │   ├── ProjectsDashboard.tsx  # Saved library, inline playback, filters & quick exports
    │   ├── VoicesDirectory.tsx # 11-voice audition roster & narrator style catalog
    │   ├── SettingsView.tsx    # Gemini API key verification, theme customizer & brand kit
    │   └── SidebarNav.tsx      # Desktop sidebar & responsive mobile navigation
    ├── types/audio.ts          # Voice profiles, narrator styles, sample scripts & types
    └── utils/
        ├── apiKeyStore.ts      # Client API key persistence & browser TTS fallback
        ├── audioExport.ts      # MP3/WAV/SRT export & Web Share helpers
        ├── audioProcessing.ts  # WAV/MP3 codecs, WSOLA speed/pitch DSP & waveform peaks
        ├── brandLogo.ts        # Dynamic SVG icon & AvESLuTion Voice lockup generators
        ├── episodeStitcher.ts  # Multi-rate PCM resampling, cross-fades & -1 dBFS mastering
        ├── projectLogic.ts     # Script stats, chapter splitter, SRT formatter & filtering
        ├── projectStore.ts     # IndexedDB persistence & calibration demo seeding
        └── themeConfig.ts      # Accent/font presets & dynamic favicon updater
```
