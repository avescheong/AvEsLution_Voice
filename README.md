# AvESLuTion Voice — Text to Audio Studio

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected projects.

**AvESLuTion Voice** is a bilingual (**English & Mandarin Chinese**) text-to-audio, voice cloning, multi-voice dialogue, and broadcast audio mastering studio. It combines **14 built-in voices** (including **4 bundled offline studio voices** with **48 pre-mastered WAVs** plus an optional shared **Unlimited Offline Neural Engine**), an **Instant Voice Cloner Lab**, **30 Human Performance Auto-Tags**, real-time **Broadcast Vocal Mastering DSP**, and local IndexedDB project persistence.

---

## Online Interactive Demo (GitHub Pages)

Preview the browser UI at:
👉 **https://avescheong.github.io/AvEsLution_Voice/**

> [!IMPORTANT]
> **Demo Only — Download & Install Required for Full Product:** Because GitHub Pages is static-only with no local Python/PyTorch GPU backend, the hosted page is an **interactive preview only** and **cannot be used as the full product as intended**. Offline voices on the web demo fall back to pre-recorded sample WAV files or basic browser speech and are **not** the same as the real local neural voice engine. To use AvESLuTion Voice as intended, download and install the desktop app from [GitHub Releases](https://github.com/avescheong/AvEsLution_Voice/releases/latest) or run locally from source (`bun run setup:offline-engine`).

- **What the Web Demo Lets You Preview**: Explore the Studio UI, audition the **48 pre-recorded `-16 LUFS` WAV sample clips** (`Quentin`, `Clara`, `Miles`, `Arthur`), test **30-tag offline Auto-Tag**, **Broadcast Mastering DSP**, **Speed & Pitch**, **Mic Recording**, **Acoustic Voice DNA analysis**, **Clip Stitching**, and **MP3 / WAV / SRT** export.
- **Optional Cloud Voices (BYOK)**: Open **Settings → Gemini Speech & Translation Engine** and paste your own [Google AI Studio](https://aistudio.google.com/apikey) key to test Gemini cloud voices, AI Director Auto-Tag, and EN ↔ ZH translation directly from the browser. Your key stays in your browser's `localStorage`.
- **Explore More Products (Eco Hub)**: Visit [AvESLuTion Eco Hub](https://avescheong.github.io/GitHub_Aves_Cheong/) (`https://avescheong.github.io/GitHub_Aves_Cheong/`) to browse other tools and apps.
- **Enable Hosting on Your Fork**: In your GitHub repository go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**; `.github/workflows/deploy-pages.yml` automatically builds and publishes every push to `main`.

---

## Key Features

### 1. Single Narrator Studio, Dedicated Offline/Online Modes & 14 Built-In EN/ZH Voices
- **14 Built-In Voices (+ Unlimited Custom Cloned Voices)**:
  - **4 Bundled Bilingual Offline Studio Voices** (48 pre-mastered `-16 LUFS` 24 kHz mono WAV assets covering EN & ZH across all 6 narrator styles, plus 6 clean reference stem/transcript files = 54 cataloged files):
    - **Quentin (`OfflineQuentin`)** — Offline Neural Narrator & Educator · Warm Baritone (`offline_voices/quentin/`).
    - **Clara (`OfflineFemale`)** — Remastered Offline Female · Warm, Articulate, Silky Midrange.
    - **Miles (`OfflineMale`)** — Offline Male · Bright, Lively, Clear Resonance.
    - **Arthur (`ElderMan`)** — Old Man · Aged Baritone & Seasoned Gravitas (`offline_voices/arthur/`).
  - **5 Adult Voices**: `Kore`, `Puck`, `Charon`, `Fenrir`, `Zephyr`.
  - **1 Additional Senior Voice**: `Eleanor` (`ElderWoman` · Aged Alto).
  - **2 Teen Voices**: `Lucas` (Teenager Male), `Chloe` (Teenager Female).
  - **2 Child Voices**: `Leo` (Male Child), `Mia` (Female Child).
- **Dedicated Offline Studio vs Online Cloud Mode**:
  - Switch cleanly at the top of **Studio** between **Offline Studio** (emerald — restricted strictly to your offline-ready cast with zero internet dependency) and **Online Cloud** (blue — full 14-voice cast, custom cloned Voice DNA personas, AI Auto-tag, and Gemini EN ↔ ZH translation).
  - **Bundled Static Clips (Zero Extra Setup)**: Exact sample scripts for **Quentin**, **Clara**, **Miles**, and **Arthur** across EN & ZH and all 6 styles render instantly 100% offline with full MP3/WAV export.
  - **Unlimited Custom Scripts Offline (`offline_voices/engine/`)**: Run `bun run setup:offline-engine` once to install the shared `F5-TTS v1 Base` CUDA/CPU neural engine; once installed, **Arthur**, **Quentin**, **Clara**, and **Miles** all synthesize unlimited brand-new EN & 中文 scripts with expressive pauses and acoustic tag shaping 100% offline. See [`agent.md`](agent.md) for the guided setup playbook.
- **6 Narrator Styles**: `Documentary`, `Conversational`, `News Anchor`, `Storyteller`, `Calm & Meditative`, and `Commercial`, plus optional custom delivery direction notes.
- **Word Count & Speech Length Estimator**: Live word/character counter, sentence count, character progress bar, and real-time duration estimate (`wpm` / `chars/min`) that automatically ignores inline performance tags.
- **EN ↔ ZH Translation & Language Detection**: One-click script and title translation with Undo history, optional auto-translate on language toggle, and automatic language mismatch detection when Chinese/English text is pasted into the opposite mode.
- **Smart Script Import**: Import `.txt` or `.md` files (or paste long scripts >3,500 chars) without truncation—scripts automatically split cleanly at paragraph/sentence boundaries into a multi-part chapter bar.

### 2. 30 Human Performance Auto-Tags & Performance Beat Strip
- **30 Expressive Inline Tags in 3 Color-Coded Categories**:
  - *Tone & Emotion (13)*: `[thoughtful]`, `[warm]`, `[curious]`, `[happy]`, `[excited]`, `[emphatic]`, `[serious]`, `[whisper]`, `[tender]`, `[awe]`, `[confident]`, `[nostalgic]`, `[urgent]`
  - *Human Reactions (10)*: `[chuckles]`, `[laughs softly]`, `[smiling]`, `[surprised]`, `[sighs]`, `[gasp]`, `[clears throat]`, `[deep breath]`, `[hesitates]`, `[relieved]`
  - *Pacing & Pauses (7)*: `[short pause]`, `[dramatic pause]`, `[long pause]`, `[slows down]`, `[speeds up]`, `[rises]`, `[softly fades]`
- **Online + Offline Auto-Tagging (`/api/autotag`)**: Automatically inserts expressive director beats at `Subtle`, `Natural`, or `Expressive` intensity with 1-click Undo and synchronized inline script highlighting—powered by Gemini in **Online Cloud** mode and a deterministic EN/ZH semantic tagger in **Offline Studio** mode.
- **Interactive Performance Beat Strip**: Inspect all active tags below the script editor and remove individual beats with one click. Tags are translated into cohesive vocal direction, real silence pauses, and acoustic segment prosody shaping (`pitch`/`speed`/`gain`/`fade-out`)—and stripped automatically from SRT captions and word counts.

### 3. Instant Voice Cloner Lab
- **Clone Custom Voices in the Browser**: Open via **+ Clone Voice** in Studio or **+ Clone Voice from Audio** in Voices.
- **Flexible Audio Sources**: Upload `.mp3`, `.wav`, `.m4a`, `.ogg`, or `.webm` recordings, capture live from your microphone, or 1-click load the built-in **Quentin Reference (EN / 中文)** stems.
- **Client-Side Acoustic Voice DNA Analysis**: Extracts real acoustic metrics directly in-browser—fundamental pitch (`F0` in Hz via autocorrelation with first-peak octave-error protection), spectral warmth/clarity balance, vocal register classification, and optimal mastering/engine matching.
- **Reusable Local Library**: Cloned voices are saved in IndexedDB with their reference audio stem for instant auditioning and 1-click activation in the Studio voice selector.

### 4. Multi-Voice Dialogue & Master Episode Stitcher
- **Multi-Voice Dialogue Composer**: Write or paste `[VoiceName]: Line` dialogue scripts (supports English and Chinese speaker names), pick per-turn voices, narrator styles, and pause gaps (`0s`–`1.5s`), or start from built-in EN/ZH dialogue presets, then synthesize and stitch the entire conversation into one master track.
- **Stitch Library Clips (100% Offline)**: Sequence, reorder, and merge saved voiceovers, microphone recordings, or uploaded audio clips directly in your browser with customizable silence gaps, multi-rate resampling (`24 kHz`), `10 ms` cosine edge cross-fades, and `-1.0 dBFS` peak loudness normalization.

### 5. Interactive Waveform Deck, Broadcast Mastering DSP & Exports
- **Real-Time Broadcast Vocal Mastering DSP**: Choose between 4 client-side mastering presets—**Natural Studio**, **Podcast Warmth**, **Broadcast Crisp**, and **Raw Unprocessed**—powered by pure TypeScript biquad EQ (sub-bass high-pass, chest warmth shelf, vocal presence boost, sibilance de-harshing), soft-knee vocal compression, and `-1.0 dBFS` peak limiting. Applied live to playback and baked into exported MP3/WAV files.
- **Precision Scrubbing & Transport**: Click or drag across the waveform with a live hover timestamp indicator, `Space`/`Enter` play/pause, `ArrowLeft`/`ArrowRight` ±5% seeking, and `Home`/`End` navigation.
- **Non-Destructive Speed & Pitch DSP**: Debounced client-side WSOLA time-stretching (`0.50x–2.00x`) and pitch shifting (`-6 st` to `+6 st`) that preserve playhead position and playback state while adjusting.
- **Synchronized Teleprompter & A/B Compare**: Click any sentence or speaker cue (`[Charon]`, `[Kore]`, etc.) to jump straight to that moment, or compare two takes side-by-side.
- **MP3, WAV & SRT Subtitles**: Export `128k` / `192k` / `256k` CBR MP3, 16-bit mono WAV, or time-aligned `.srt` subtitle files (with automatic `[Speaker]` tags for stitched multi-voice episodes and clean tag-free dialogue captions).

### 6. Voice Recorder & Audio Upload
- **Live Mic Recording**: Capture microphone takes with a real-time 16-bar VU input meter.
- **Upload Existing Audio**: Import `.wav`, `.mp3`, `.m4a`, `.webm`, or `.ogg` files into the studio.
- **Pre-Save Review Stage**: Listen to the waveform, trim/discard & re-record, or save directly to your Projects library.

### 7. Voices Directory, Projects Library & Workspace Branding
- **Voices Directory**: Filter and audition all 14 built-in voices plus your custom cloned voices across English/Chinese and all 6 narrator styles without modifying your active Studio script.
- **Projects Dashboard**: Search, filter (source, language, starred), sort, play inline with live elapsed waveform progress, rename (`Pencil` or click title, `Escape` to cancel), duplicate, and quick-export MP3/WAV/SRT.
- **Workspace Settings & Brand Kit**: Configure & verify your Gemini API key in-app, personalize workspace branding across 6 accent color palettes (`Cobalt`, `Indigo`, `Emerald`, `Amber`, `Rose`, `Slate`) and 4 font pairings, sync a dynamic SVG favicon, and download custom-colored SVG/PNG **AvESLuTion Voice** logos.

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

## Downloading Everything from GitHub (App & Offline Voices)

All source code and **all offline voice assets** are tracked directly in Git (protected as binary files in `.gitattributes` and well within GitHub's standard file limits—no Git LFS required):

1. **Direct 1-Click Offline Voices ZIP (Right Inside GitHub)**:
   - Download the complete pre-packaged archive directly from the repository:
     👉 **[`offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip`](offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip)** — includes all **48 broadcast-mastered `-16 LUFS` WAV clips** (`Quentin`, `Clara`, `Miles`, and `Arthur` across EN & ZH and all 6 narrator styles), clean reference stems, and `manifest.json`.
   - Or browse individual audio files directly in [`public/offline-voices/`](public/offline-voices/), [`offline_voices/quentin/`](offline_voices/quentin/), and [`offline_voices/arthur/`](offline_voices/arthur/).
2. **Automated GitHub Releases (Published Automatically on Push to `main`)**:
   - Every push to `main` (or any `v*` tag / manual **Actions → Run workflow**) automatically runs tests, builds `AvESLuTion_Voice.exe` (with all 48 offline voice clips embedded inside), and publishes/updates the **`latest`** GitHub Release with direct downloads for:
     - `AvESLuTion-Voice-Offline-Voices-All.zip`
     - `AvESLuTion-Voice-Offline-Quentin.zip`
     - `AvESLuTion-Voice-Offline-Clara.zip`
     - `AvESLuTion-Voice-Offline-Miles.zip`
     - `AvESLuTion-Voice-Offline-Arthur.zip`
     - `manifest.json` & `AvESLuTion_Voice.exe`
3. **Clone / Pull Locally & Download Inside the App**:
   - Run `git pull origin main` (or `git clone <your-repo-url>`) to sync everything locally, including all 48 WAV files and reference stems.
   - In the running app (including standalone `.exe` and web preview), open **Settings → Permanent Offline Voice Assets** to download **All Offline Voices (.zip)**, individual packs (**Quentin**, **Clara**, **Miles**, **Arthur**), or **`manifest.json`** in one click.
   - Locally, run `bun run package:offline-voices` to refresh `public/offline-voices/manifest.json` and rebuild all `.zip` packs.

---

## Offline Voice Assets & Gemini API Key

### Works Out of the Box (No API Key Required)
- **48 Bundled Bilingual Offline Studio Clips (`public/offline-voices/`)**: Instant, studio-mastered EN & ZH audio across all 6 narrator styles for **Quentin**, **Clara**, **Miles**, and **Arthur** (`Old Man · Aged Baritone`) with full MP3/WAV export.
- **30-Tag Deterministic Offline Auto-Tag**, **Instant Voice Cloner Lab**, **Broadcast Vocal Mastering DSP**, **WSOLA Speed/Pitch DSP**, **Microphone Recorder & Audio Upload**, **Stitch Library Clips**, and **SRT/WAV/MP3 Exports**.
- **Unlimited Custom Scripts Offline (`bun run setup:offline-engine`)**: Installs the shared **F5-TTS v1 Base** PyTorch (CUDA GPU or CPU) engine and model weights into `offline_voices/engine/` (excluded from Git via `.gitignore` because GitHub blocks files >100 MB and Python `venv/` is OS-specific). Once installed, **Arthur**, **Quentin**, **Clara**, and **Miles** all synthesize unlimited brand-new EN & 中文 custom scripts 100% offline. Keep `offline_voices/` next to `AvESLuTion_Voice.exe` when running the standalone executable. See [`agent.md`](agent.md) for full step-by-step instructions and troubleshooting.

### Enabling Cloud Neural Synthesis, AI Auto-Tag & EN ↔ ZH Translation
To enable custom-script neural synthesis across all 14 built-in voices, custom cloned voice personas, AI **Auto-tag**, and **EN ↔ ZH Script Translation**, configure a Gemini API key using either method:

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

1. **Create an Expressive Single-Narrator Clip (Offline Studio or Online Cloud)**:
   - Choose **Offline Studio** (emerald — offline voices **Quentin**, **Clara**, **Miles**, and **Arthur**, plus zero-key 30-tag Auto-tag) or **Online Cloud** (blue — all 14 voices, custom cloned Voice DNA personas, Gemini Auto-tag, and EN ↔ ZH translation).
   - Enter a title and script (or load a sample / import `.txt` or `.md`), select **English** or **中文 (普通话)**, choose your **Voice** and **Narrator Style**.
   - Click **Auto-tag** (or pick from the 30 **Human Performance Tags**) to add natural human beats, pauses, and reactions, and prune individual tags in the **Performance Beat Strip**.
   - Tune **Mastering**, **Speed**, and **Voice pitch**, click **Generate Offline Audio** / **Generate Audio** (`Ctrl+Enter` / `Cmd+Enter`), then preview and export as **MP3**, **WAV**, or **SRT**.
2. **Clone a Custom Voice**:
   - Click **+ Clone Voice** in Studio (or **+ Clone Voice from Audio** in Voices).
   - Upload an audio clip, record from your mic, or load a **Quentin Reference** sample to extract its **Acoustic Voice DNA**, save it to your local library, and immediately select it in Studio.
3. **Produce a Multi-Voice Episode**:
   - Switch to **Studio → Multi-Voice & Episode Stitcher**.
   - Use **Multi-Voice Dialogue** to compose or paste `[Kore]: ...` / `[Quentin]: ...` speaker lines and click **Synthesize Multi-Voice Episode**.
   - Or use **Stitch Library Clips** to assemble any existing projects/recordings offline, tune silence gaps and `-1.0 dBFS` normalization, and click **Merge into Master Episode**.
4. **Record or Import Your Own Audio**:
   - Click **Record Voice** in the sidebar (or **Record** on mobile), record from your microphone or click **Upload Audio**, review the waveform, and click **Save to Studio**.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `bun run dev` | Start Express API + Vite dev middleware on `http://localhost:3000` |
| `bun run build` | Build production frontend assets into `dist/` |
| `bun run start` | Serve production `dist/` and Express API (`NODE_ENV=production`) |
| `bun run build:exe` | Build Vite bundle and compile standalone `AvESLuTion_Voice.exe` (embeds all 48 offline voice clips) |
| `bun run package:offline-voices` | Refresh `public/offline-voices/manifest.json` and build downloadable `.zip` packs in `releases/` |
| `bun run package:release` | Build portable Windows release `.zip`, standalone `.exe`, offline packs, and `SHA256SUMS.txt` in `releases/` |
| `bun run setup:offline-engine` | 1-command local install of Python PyTorch + F5-TTS + weights into `offline_voices/engine/` |
| `bun run setup:arthur-offline` | Verify the local `offline_voices/engine/` and Arthur stem installation |
| `bun test` | Run unit tests across `src/utils/*.test.ts` and `src/server/*.test.ts` |
| `bun run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `bun run clean` | Remove `dist/` build artifacts |

---

## Project Structure

```text
AvEsLution_Voice/
├── LICENSE                           # MIT License
├── agent.md                          # Guided Unlimited Offline Mode build guide & AI agent playbook
├── .gitattributes                    # Protects WAV/MP3/binary assets across OSes on GitHub
├── .github/workflows/
│   └── release-assets.yml            # Builds & publishes Offline Voice Pack ZIPs + Windows .exe to GitHub Releases
├── index.html                        # App shell, fonts, metadata & favicon link
├── server.ts                         # Dev/prod Express + Vite entry server
├── public/
│   └── offline-voices/               # 48 pre-mastered EN/ZH WAV clips (Quentin, Clara, Miles, Arthur) + manifest.json
├── offline_voices/
│   ├── README.md                     # Offline stems & local F5-TTS engine guide
│   ├── arthur/                       # Clean Arthur studio reference stem & transcript (0.44 MB)
│   ├── quentin/                      # Clean EN & ZH reference WAV + transcript stems for Quentin
│   └── engine/                       # (Local only, gitignored) Shared venv/ + hf_cache/ for unlimited custom scripts
├── scripts/
│   ├── arthur_f5_worker.py           # Persistent warm CUDA/CPU F5-TTS worker for all 4 offline voices
│   ├── build-exe.ts                  # Bundles dist/ (incl. 48 offline WAVs) and compiles AvESLuTion_Voice.exe
│   ├── install-arthur-offline.ts     # Verifies offline engine & Arthur stem paths
│   ├── package-offline-voices.ts     # Refreshes manifest.json and builds downloadable offline voice ZIP packs
│   ├── package-release.ts            # Packages full release bundle (Windows ZIP, .exe, offline packs & SHA256SUMS.txt)
│   └── setup-offline-engine.ts       # 1-command cross-platform installer for offline_voices/engine/
└── src/
    ├── App.tsx                       # Root state, Offline/Online mode, IndexedDB hydration & tab routing
    ├── server/
    │   ├── createApiApp.ts           # Express API (/api/tts/generate, /api/autotag, /api/translate, /api/offline-voices/*, /api/status, /api/settings/verify-key)
    │   ├── offlineArthurTts.ts       # Local F5-TTS synthesis bridge (Arthur, Quentin, Clara, Miles) & mastering
    │   ├── offlineVoicePacks.ts      # Offline voice manifest inventory & downloadable ZIP pack builder
    │   └── standalone.ts             # Embedded static asset server for Windows .exe
    ├── components/
    │   ├── StudioView.tsx            # Dedicated Offline Studio vs Online Cloud switcher, Auto-tag & Beat Strip
    │   ├── VoiceClonerModal.tsx      # Instant Voice Cloner Lab (upload/mic/reference DNA extraction)
    │   ├── EpisodeComposer.tsx       # Multi-Voice Dialogue & Offline Clip Stitcher
    │   ├── WaveformPlayer.tsx        # Drag-scrubbing player, live mastering DSP, A/B compare, teleprompter & exports
    │   ├── VoiceRecorderPanel.tsx    # Mic VU meter recorder, audio uploader & take review
    │   ├── ProjectsDashboard.tsx     # Saved library, inline playback, filters & quick exports
    │   ├── VoicesDirectory.tsx       # 14-voice + custom clones audition roster & narrator style catalog
    │   ├── SettingsView.tsx          # Gemini API key, Offline Voice Pack downloads, theme customizer & brand kit
    │   └── SidebarNav.tsx            # Desktop sidebar & responsive mobile navigation
    ├── types/audio.ts                # 14 built-in voice profiles, narrator styles, sample scripts & types
    └── utils/
        ├── apiKeyStore.ts            # Client API key persistence & browser TTS fallback
        ├── audioExport.ts            # MP3/WAV/SRT export (with baked mastering DSP) & Web Share helpers
        ├── audioProcessing.ts        # Broadcast Vocal Mastering EQ/comp/limiter, WSOLA speed/pitch & WAV/MP3 codecs
        ├── brandLogo.ts              # Dynamic SVG icon & AvESLuTion Voice lockup generators
        ├── episodeStitcher.ts        # Multi-rate PCM resampling, cross-fades & -1 dBFS mastering
        ├── expressionTags.ts         # 30 Human Performance Tags, offline Auto-tag, parser & SRT sanitizer
        ├── offlineTts.ts             # Bundled offline WAV asset lookup & Smart Hybrid Routing helpers
        ├── projectLogic.ts           # Tag-aware script stats, chapter splitter, SRT formatter & filtering
        ├── projectStore.ts           # IndexedDB persistence & calibration demo seeding
        ├── themeConfig.ts            # 6 accent presets, 4 font pairings & dynamic favicon updater
        ├── voiceCloner.ts            # Autocorrelation F0 pitch/warmth/clarity Acoustic Voice DNA & IndexedDB store
        └── zipBuilder.ts             # Zero-dependency PKZIP archive builder with CRC-32 for offline voice packs
```

---

## License

**AvESLuTion Voice** is released under the **[MIT License](LICENSE)**.
