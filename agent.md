# AvESLuTion Voice — AI Agent Guide & Unlimited Offline Mode Playbook

> **Brand Identity Rule**: Always preserve exact casing **`AvESLuTion Voice`** across UI copy, exports, installers, and agent documentation.  
> **Quick Truth**: This repository is a bilingual (**English & Mandarin Chinese**) Text-to-Audio studio powered by **Express + Bun + React + Vite**, featuring **zero-install Bundled Offline Mode** (48 mastered WAVs + 30-tag offline prosody), **Unlimited Custom-Script Offline Neural Mode** (`F5-TTS v1 Base` in `offline_voices/engine/`), and **Online Cloud Mode** (`Gemini TTS`).

---

## 1. Architecture Overview (Three Synthesis Paths)

| Mode | Voices Supported | Script Scope | Local Requirements | API Key Needed? |
| :--- | :--- | :--- | :--- | :--- |
| **Bundled Offline Mode** | **4 voices**: `OfflineQuentin` (**Quentin**), `OfflineFemale` (**Clara**), `OfflineMale` (**Miles**), `ElderMan` (**Arthur**) | **48 pre-mastered `-16 LUFS` WAV clips** (EN & ZH × 6 styles) + Instant Voice Cloner, WSOLA Speed/Pitch, Broadcast Mastering DSP, Mic Recorder & Clip Stitcher | Built into repo & `AvESLuTion_Voice.exe` (zero extra install) | **No** |
| **Unlimited Offline Neural Mode** | All **4 offline neural voices** (`ElderMan`, `OfflineQuentin`, `OfflineFemale`, `OfflineMale`) | **Any unlimited brand-new EN or 中文 custom script** + 30 Human Performance Tags (acoustic speed/pitch/gain + pauses) | Shared Python **3.10–3.12** `F5-TTS v1 Base` + `vocos-mel-24khz` in `offline_voices/engine/` (`bun run setup:offline-engine`) | **No** |
| **Online Cloud Mode** | All **14 built-in voices** + unlimited **Custom Cloned Voice DNA** personas | Any EN or 中文 custom script + Gemini AI **Auto-tag** + **EN ↔ ZH Translation** | Internet access + Gemini key (`GEMINI_API_KEY` or browser `localStorage`) | **Yes** |

### Why `offline_voices/engine/` Is NOT Committed to GitHub
- `offline_voices/engine/venv/` (~5.7 GB CUDA PyTorch + `f5-tts==1.2.0` + `vocos`) contains OS-specific binaries and shared libraries over GitHub's **100 MB file limit**, and Python virtualenvs break if moved across different OSes or Python paths.
- `offline_voices/engine/hf_cache/` (~1.34 GB) stores `SWivid/F5-TTS` (`model_1250000.safetensors`) and `charactr/vocos-mel-24khz` Hugging Face weights (>1 GB per checkpoint).
- Everything small & portable (`public/offline-voices/` 48 WAVs, `offline_voices/arthur/`, `offline_voices/quentin/`, and `offline_voices/AvESLuTion-Voice-Offline-Voices-All.zip`) **IS** tracked in Git, while `offline_voices/engine/` is built once per machine via `bun run setup:offline-engine` and ignored in `.gitignore`.

---

## 2. Guided Step-by-Step Build: Unlimited Offline Mode (`offline_voices/engine/`)

Follow this exact 5-phase runbook whenever setting up **Unlimited Offline Mode** on a developer workstation, Windows PC, or Linux GPU host.

### Phase 1 — Preflight Checks (Do Not Skip)
1. **Verify Runtime & Repo Dependencies**:
   - Confirm **Bun** (`1.4+`) is installed (`bun --version`) and JS packages exist (`bun install`).
2. **Verify Compatible Python (`3.10`, `3.11` [Recommended], or `3.12`)**:
   - **Windows PowerShell**:
     ```powershell
     py -3.11 --version
     # Fallback check:
     python --version
     ```
   - **Linux / macOS Bash**:
     ```bash
     python3.11 --version || python3 --version
     ```
   - **Important**: Do **not** use Python **3.13+** unless verified wheels exist (`f5-tts==1.2.0` / `torchaudio` often fail to compile on 3.13+), and beware the Windows Microsoft Store `WindowsApps\python.exe` stub that opens the Store instead of running Python.
3. **Check Hardware, GPU & Disk Space**:
   - Run `nvidia-smi` to confirm whether an **NVIDIA CUDA GPU** is available (`setup:offline-engine` installs CUDA 12.4 PyTorch automatically when `nvidia-smi` succeeds, or CPU PyTorch otherwise).
   - Ensure at least **8 GB free disk space** for CUDA (`venv/` ~5.7 GB + `hf_cache/` ~1.34 GB) or **3 GB** for CPU-only.
   - **Environment Guardrail**: Do **not** execute `setup:offline-engine` inside air-gapped or low-RAM/2-core cloud sandboxes without internet access to PyPI & Hugging Face.
4. **Verify Clean Reference Stems Exist** (already committed in Git):
   - `offline_voices/arthur/arthur_ref.wav` + `offline_voices/arthur/arthur_ref.txt`
   - `offline_voices/quentin/quentin_ref.wav` + `offline_voices/quentin/quentin_ref.txt` + `quentin_ref_zh.wav` + `quentin_ref_zh.txt`
   - `public/offline-voices/{quentin,clara,miles,arthur}-{en,zh}-*.wav` (48 files)

---

### Phase 2 — 1-Command Automated Engine Build (Preferred)
Run from the repository root (`D:\000. GITHUB\AvEsLution_Voice` or repo root):

```powershell
# Windows PowerShell (also ensures Bun + Node are on PATH if newly installed)
bun install
bun run setup:offline-engine
```

```bash
# Linux / macOS
bun install
bun run setup:offline-engine
```

What `scripts/setup-offline-engine.ts` executes automatically:
1. **Creates isolated venv**: `offline_voices/engine/venv/` using Python 3.11 (or 3.12 / 3.10).
2. **Upgrades `pip`**: `python -m pip install --upgrade pip`.
3. **Installs PyTorch + F5-TTS Stack**:
   - GPU detected (`nvidia-smi` exits `0`) → `torch` + `torchaudio` from `https://download.pytorch.org/whl/cu124`
   - No GPU → CPU wheels from `https://download.pytorch.org/whl/cpu`
   - Speech stack → `f5-tts==1.2.0`, `soundfile>=0.12.1`, `vocos>=0.1.0`
4. **Pre-caches Offline Weights**: Downloads `F5TTS_v1_Base` + `charactr/vocos-mel-24khz` into `offline_voices/engine/hf_cache/` with `HF_HUB_DISABLE_SYMLINKS_WARNING=1`, so runtime requests execute with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`.
5. **Verifies Layout**: Runs `scripts/install-arthur-offline.ts` (`bun run setup:arthur-offline`) at the end.

---

### Phase 3 — Manual Step-by-Step Build (Fallback / Custom Environment)
If you need manual control (custom CUDA index, corporate proxy, or reusing an existing cache):

**Windows PowerShell:**
```powershell
py -3.11 -m venv offline_voices\engine\venv
.\offline_voices\engine\venv\Scripts\python.exe -m pip install --upgrade pip
.\offline_voices\engine\venv\Scripts\python.exe -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
.\offline_voices\engine\venv\Scripts\python.exe -m pip install f5-tts==1.2.0 soundfile>=0.12.1 vocos>=0.1.0

$env:HF_HOME = "$PWD\offline_voices\engine\hf_cache"
$env:HF_HUB_DISABLE_SYMLINKS_WARNING = "1"
.\offline_voices\engine\venv\Scripts\python.exe -c "import torch; from f5_tts.api import F5TTS; F5TTS(model='F5TTS_v1_Base', device='cuda' if torch.cuda.is_available() else 'cpu')"
```

**Linux / macOS Bash:**
```bash
python3.11 -m venv offline_voices/engine/venv
./offline_voices/engine/venv/bin/python -m pip install --upgrade pip
./offline_voices/engine/venv/bin/python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
./offline_voices/engine/venv/bin/python -m pip install f5-tts==1.2.0 soundfile>=0.12.1 vocos>=0.1.0

HF_HOME="$PWD/offline_voices/engine/hf_cache" HF_HUB_DISABLE_SYMLINKS_WARNING=1 \
  ./offline_voices/engine/venv/bin/python -c "import torch; from f5_tts.api import F5TTS; F5TTS(model='F5TTS_v1_Base', device='cuda' if torch.cuda.is_available() else 'cpu')"
```

**Optional Environment Variable Overrides (Runtime)**:
- `AVESLUTION_OFFLINE_VOICES_DIR`: Point to an external `offline_voices` directory on another drive.
- `AVESLUTION_ARTHUR_PYTHON`: Point explicitly to a prebuilt Python executable inside a shared F5-TTS venv.
- `AVESLUTION_HF_CACHE`: Point explicitly to a pre-cached Hugging Face `hub/` folder.

---

### Phase 4 — Mandatory Verification Gates (Run Before Declaring Done)
An agent must execute and verify all of these after building or modifying the engine:

1. **Path & Stem Readiness Gate**:
   ```powershell
   bun run setup:arthur-offline
   ```
   Confirm `ready: true` with `pythonExe`, `hfCacheDir`, `workerScript`, `refWav`, and `refTxt` all printed without error.
2. **Type-Check & Unit Test Gate**:
   ```powershell
   bun run lint
   bun test
   ```
   Both must exit `0` with zero failures.
3. **Runtime API Health & Offline Neural Synthesis Smoke Test**:
   - Start server headless: `$env:PORT='3135'; $env:NO_OPEN_BROWSER='1'; bun run dev` (or compiled `.\AvESLuTion_Voice.exe`).
   - Check `/api/status`:
     ```powershell
     Invoke-RestMethod http://localhost:3135/api/status
     ```
     Verify `hasOfflineNeuralEngine: true` and `offlineVoices` includes `["OfflineQuentin", "OfflineFemale", "OfflineMale", "ElderMan"]`.
   - Synthesize a custom offline sentence (confirm valid `RIFF` WAV returned):
     ```powershell
     $body = @{
       text = "Hello! [warm] Welcome to unlimited offline neural voice synthesis."
       language = "en"
       voiceName = "OfflineQuentin"
       styleId = "documentary"
       preferOffline = $true
     } | ConvertTo-Json
     $res = Invoke-RestMethod -Uri http://localhost:3135/api/tts/generate -Method Post -ContentType "application/json" -Body $body
     [System.Text.Encoding]::ASCII.GetString([System.Convert]::FromBase64String($res.audioBase64)[0..3])
     # Expected output: "RIFF"
     ```
4. **Browser End-to-End Check** (Studio → `Offline Studio` → click `Auto-tag` → click `Generate Offline Audio` → confirm `<audio>` playback duration > 0s & zero console/network errors).

---

### Phase 5 — Standalone Windows Executable (`AvESLuTion_Voice.exe`)
Run:
```powershell
bun run build:exe
```
- This runs `vite build`, embeds all static assets + all 48 bundled WAV clips (`src/generated/embeddedDist.ts`), and compiles `AvESLuTion_Voice.exe` (~141 MB).
- `src/server/offlineArthurTts.ts` embeds the `arthur_f5_worker.py` Python worker as a self-healing fallback AND resolves embedded voice references into `os.tmpdir()` when running standalone.
- **Deployment Rule**: To give a Windows user unlimited custom offline scripts from the standalone `.exe`, keep the `offline_voices/` folder (containing `arthur/` and `engine/`) right next to `AvESLuTion_Voice.exe`—or copy just `AvESLuTion_Voice.exe` alone if they only need the 48 bundled clips + DSP tools.

---

## 3. Troubleshooting Reference

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `Python 3.10–3.12 was not found` on Windows | Microsoft Store `python.exe` stub or Python 3.13+ installed | Install Python **3.11.x** from python.org with `py` launcher enabled, then re-run `bun run setup:offline-engine`. |
| `getaddrinfo ENOTFOUND generativelanguage.googleapis.com` | Attempted cloud-only voice/translation offline | Switch to **Offline Studio** (supports all 4 offline voices + 30-tag offline Auto-tag) or connect to internet + configure `GEMINI_API_KEY`. |
| `offlineVoices` shows 4 voices, but custom script returns "neural engine not installed" | `offline_voices/engine/venv/` or `hf_cache/hub/` missing | Run `bun run setup:offline-engine` (~7.1 GB CUDA / ~2.2 GB CPU). Until then, exact sample scripts work offline while custom scripts require the engine or Gemini key. |
| `Failed to set Windows metadata: FailedToCommit` during `build:exe` | Windows Defender locked `AvESLuTion_Voice.exe` during overwrite, or old `.exe` window still open | Close any running `AvESLuTion_Voice.exe` window (`scripts/build-exe.ts` automatically unlinks & retries transient locks). |
| Slow first generation (~4–8s) | Cold CUDA `F5TTS_v1_Base` weight load into VRAM | Expected once per server boot; subsequent warm generations run in ~1–3s via persistent JSON-line IPC in `arthur_f5_worker.py`. |

---

## 4. Agent Interaction Workflow & Video Pipeline Handoff

When a user asks you to produce a **voiceover** using **AvESLuTion Voice**:
1. **Confirm Mode & Engine Readiness**: Check `GET /api/status`. Ask whether they want **Offline Studio** (`OfflineQuentin`, `OfflineFemale`, `OfflineMale`, `ElderMan` — unlimited with `offline_voices/engine/`) or **Online Cloud** (14 voices + custom cloned voices, requires Gemini key).
2. **Confirm Voice & Style**: Present the matching voices and 6 narrator styles (`documentary`, `conversational`, `news`, `storyteller`, `calm`, `commercial`).
3. **Human Performance Tags (30 Tags)**: Offer `/api/autotag` (`preferOffline: true` works 100% offline) across `subtle`, `natural`, or `expressive` intensity:
   - *Tone (13)*: `[thoughtful]`, `[warm]`, `[curious]`, `[happy]`, `[excited]`, `[emphatic]`, `[serious]`, `[whisper]`, `[tender]`, `[awe]`, `[confident]`, `[nostalgic]`, `[urgent]`
   - *Reactions (10)*: `[chuckles]`, `[laughs softly]`, `[smiling]`, `[surprised]`, `[sighs]`, `[gasp]`, `[clears throat]`, `[deep breath]`, `[hesitates]`, `[relieved]`
   - *Pacing (7)*: `[short pause]`, `[dramatic pause]`, `[long pause]`, `[slows down]`, `[speeds up]`, `[rises]`, `[softly fades]`
4. **Video Documentary Handoff (`000_Video_Workflow` / `aigeek-documentary` Stage 3.5)**: Export clean mastered `.wav` or `.mp3` plus `.srt` (tags are stripped automatically by `stripExpressionTags()` in `src/utils/expressionTags.ts` for clean subtitles).

---

## 5. Repository Structure & Sacred Invariants

- **Sacred Invariants (DO NOT BREAK)**:
  - Brand casing: **`AvESLuTion Voice`**.
  - IndexedDB database name: **`sonora_studio_db`** (in `src/utils/projectStore.ts`).
  - Gemini model IDs: `gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-4-hydrogen`.
  - Keep `"src/server/standalone.ts"` in `tsconfig.json` `"exclude"` so fresh CI `bun run lint` passes before `bun run build:exe` creates `src/generated/embeddedDist.ts`.
  - Never commit `offline_voices/engine/`, `releases/`, `dist/`, `src/generated/`, or `*.exe`.
- **Key Offline Files**:
  - [`scripts/setup-offline-engine.ts`](scripts/setup-offline-engine.ts) — 1-command cross-platform PyTorch + `F5-TTS` + Hugging Face weight pre-cacher.
  - [`scripts/install-arthur-offline.ts`](scripts/install-arthur-offline.ts) — Verifies offline engine + Arthur stem readiness.
  - [`scripts/arthur_f5_worker.py`](scripts/arthur_f5_worker.py) — Persistent CUDA/CPU JSON-line F5-TTS worker shared by Arthur, Quentin, Clara & Miles.
  - [`src/server/offlineArthurTts.ts`](src/server/offlineArthurTts.ts) — TypeScript bridge for multi-voice chunking, inline tag DSP, WSOLA shaping & fallback worker extraction.
  - [`src/server/offlineVoicePacks.ts`](src/server/offlineVoicePacks.ts) — Generates `public/offline-voices/manifest.json` and downloadable ZIP packs.
  - [`src/utils/offlineTts.ts`](src/utils/offlineTts.ts) — 48-clip catalog + normalized clip matching for instant static playback.
  - [`src/utils/expressionTags.ts`](src/utils/expressionTags.ts) — 30 Human Performance Tags, deterministic offline Auto-tag, acoustic cues, and SRT sanitizer.
