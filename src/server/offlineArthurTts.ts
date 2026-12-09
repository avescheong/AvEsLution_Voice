import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import type { LanguageCode, NarratorStyleId, VoiceName } from '../types/audio.ts';
import { decodeWav, encodeWav, processSpeedAndPitch } from '../utils/audioProcessing.ts';
import {
  applyEdgeFade,
  normalizePeakPcm,
  resamplePcm,
} from '../utils/episodeStitcher.ts';
import {
  lookupExpressionTag,
  tokenizeScriptWithTags,
} from '../utils/expressionTags.ts';

export interface ArthurOfflinePaths {
  ready: true;
  arthurDir: string;
  pythonExe: string;
  workerScript: string;
  refWav: string;
  refTxt: string;
  hfCacheDir: string;
}

export type ArthurPathsResult = ArthurOfflinePaths | { ready: false };

const STYLE_CONFIG: Record<NarratorStyleId, { speed: number; nfeStep: number }> = {
  documentary: { speed: 0.98, nfeStep: 32 },
  conversational: { speed: 1.0, nfeStep: 32 },
  news: { speed: 1.03, nfeStep: 32 },
  storyteller: { speed: 0.96, nfeStep: 32 },
  calm: { speed: 0.9, nfeStep: 32 },
  commercial: { speed: 1.04, nfeStep: 32 },
};

const OFFLINE_NEURAL_VOICES: ReadonlySet<VoiceName> = new Set([
  'ElderMan',
  'OfflineQuentin',
  'OfflineFemale',
  'OfflineMale',
]);

interface VoiceReferenceSpec {
  filename: string;
  refText: string;
}

const BUNDLED_NEURAL_REFS: Record<
  'OfflineQuentin' | 'OfflineFemale' | 'OfflineMale',
  Record<LanguageCode, VoiceReferenceSpec>
> = {
  OfflineQuentin: {
    en: {
      filename: 'quentin-en-news.wav',
      refText:
        'In 1854, mathematician George Boole proved that logic boils down to two stark answers: true or false.',
    },
    zh: {
      filename: 'quentin-zh-documentary.wav',
      refText: '2026年7月，在阳光洒落的槟城教室里，17位三阶班学生拿起了画笔与电脑。',
    },
  },
  OfflineFemale: {
    en: {
      filename: 'clara-en-news.wav',
      refText:
        'Good evening. Today global audio creators are adopting bilingual voice studios to deliver faster, clearer daily briefings.',
    },
    zh: {
      filename: 'clara-zh-news.wav',
      refText:
        '各位观众晚上好。今天我们来关注双语语音创作工具如何帮助内容团队更高效地完成日常播报。',
    },
  },
  OfflineMale: {
    en: {
      filename: 'miles-en-documentary.wav',
      refText:
        'High above the volcanic ridge, golden dawn illuminates a vast network of alpine rivers feeding the valleys below.',
    },
    zh: {
      filename: 'miles-zh-documentary.wav',
      refText:
        '清晨的阳光洒满辽阔的高原山脊，奔腾的雪水穿过峡谷，为远方的绿洲注入生生不息的活力。',
    },
  },
};

interface SpeechChunk {
  text: string;
  speed: number;
  pitchSemitones: number;
  gain: number;
  fadeOutMs: number;
  pauseAfterMs: number;
}

let embeddedAssetResolver: ((routePath: string) => Buffer | null) | null = null;

const FALLBACK_WORKER_PY_SOURCE = [
  'import contextlib',
  'import json',
  'import os',
  'import sys',
  '',
  'class _NullProgress:',
  '    @staticmethod',
  '    def tqdm(iterable, *args, **kwargs):',
  '        return iterable',
  '',
  'def main() -> int:',
  '    if len(sys.argv) < 2:',
  '        sys.stderr.write("Usage: arthur_f5_worker.py <arthur_dir>\\n")',
  '        return 1',
  '    arthur_dir = os.path.abspath(sys.argv[1])',
  '    ref_wav = os.path.join(arthur_dir, "arthur_ref.wav")',
  '    ref_txt_path = os.path.join(arthur_dir, "arthur_ref.txt")',
  '    env_hf = os.environ.get("HF_HOME", "").strip()',
  '    engine_hf = os.path.abspath(os.path.join(arthur_dir, "..", "engine", "hf_cache"))',
  '    legacy_hf = os.path.join(arthur_dir, "hf_cache")',
  '    hf_cache = env_hf or (engine_hf if os.path.isdir(engine_hf) else legacy_hf)',
  '    os.environ["HF_HOME"] = hf_cache',
  '    os.environ["HF_HUB_OFFLINE"] = "1"',
  '    os.environ["TRANSFORMERS_OFFLINE"] = "1"',
  '    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"',
  '    os.environ["TOKENIZERS_PARALLELISM"] = "false"',
  '    json_out = sys.stdout',
  '    sys.stdout = sys.stderr',
  '    if not os.path.isfile(ref_wav) or not os.path.isfile(ref_txt_path):',
  '        json_out.write(json.dumps({"event": "error", "error": f"Missing Arthur reference audio/text in {arthur_dir}"}) + "\\n")',
  '        json_out.flush()',
  '        return 1',
  '    with open(ref_txt_path, "r", encoding="utf-8") as f:',
  '        ref_text = f.read().strip()',
  '    try:',
  '        import torch',
  '        from f5_tts.api import F5TTS',
  '        if torch.cuda.is_available():',
  '            device = "cuda"',
  '        elif getattr(torch.backends, "mps", None) is not None and torch.backends.mps.is_available():',
  '            device = "mps"',
  '        else:',
  '            device = "cpu"',
  '        with contextlib.redirect_stdout(sys.stderr):',
  '            model = F5TTS(model="F5TTS_v1_Base", device=device)',
  '        json_out.write(json.dumps({"event": "ready", "device": str(model.device)}) + "\\n")',
  '        json_out.flush()',
  '    except Exception as exc:',
  '        json_out.write(json.dumps({"event": "error", "error": str(exc)}) + "\\n")',
  '        json_out.flush()',
  '        return 1',
  '    for raw_line in sys.stdin:',
  '        line = raw_line.strip()',
  '        if not line:',
  '            continue',
  '        req_id = ""',
  '        try:',
  '            req = json.loads(line)',
  '            req_id = str(req.get("id", ""))',
  '            text = str(req.get("text", "")).strip()',
  '            output_file = str(req.get("outputFile", "")).strip()',
  '            speed = float(req.get("speed", 0.96))',
  '            nfe_step = int(req.get("nfeStep", 32))',
  '            req_ref_wav = str(req.get("refWav", "") or "").strip() or ref_wav',
  '            req_ref_text = str(req.get("refText", "") or "").strip() or ref_text',
  '            if not text:',
  '                raise ValueError("Empty generation text.")',
  '            if not output_file:',
  '                raise ValueError("Missing outputFile path.")',
  '            if not os.path.isfile(req_ref_wav):',
  '                raise FileNotFoundError(f"Reference WAV not found: {req_ref_wav}")',
  '            with contextlib.redirect_stdout(sys.stderr):',
  '                with torch.inference_mode():',
  '                    model.infer(',
  '                        ref_file=req_ref_wav,',
  '                        ref_text=req_ref_text,',
  '                        gen_text=text,',
  '                        show_info=lambda *a, **k: None,',
  '                        progress=_NullProgress,',
  '                        target_rms=0.1,',
  '                        cross_fade_duration=0.15,',
  '                        sway_sampling_coef=-1,',
  '                        cfg_strength=2,',
  '                        nfe_step=nfe_step,',
  '                        speed=speed,',
  '                        remove_silence=False,',
  '                        file_wave=output_file,',
  '                    )',
  '            json_out.write(json.dumps({"id": req_id, "ok": True}) + "\\n")',
  '            json_out.flush()',
  '        except Exception as exc:',
  '            json_out.write(json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\\n")',
  '            json_out.flush()',
  '    return 0',
  '',
  'if __name__ == "__main__":',
  '    raise SystemExit(main())',
  '',
].join('\n');

function ensureFallbackWorkerScript(engineDir: string): string | undefined {
  const targets = [
    path.join(engineDir, 'arthur_f5_worker.py'),
    path.join(os.tmpdir(), 'aveslution_arthur_f5_worker.py'),
  ];
  for (const target of targets) {
    try {
      const parent = path.dirname(target);
      if (!fs.existsSync(parent)) continue;
      const needsWrite =
        !isNonEmptyFile(target) || fs.readFileSync(target, 'utf8') !== FALLBACK_WORKER_PY_SOURCE;
      if (needsWrite) {
        fs.writeFileSync(target, FALLBACK_WORKER_PY_SOURCE, 'utf8');
      }
      if (isNonEmptyFile(target)) return target;
    } catch {
      // Try next writable directory
    }
  }
  return undefined;
}

export function registerEmbeddedAssetResolver(
  resolver: (routePath: string) => Buffer | null
): void {
  embeddedAssetResolver = resolver;
}

function isNonEmptyFile(filePath: string): boolean {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

export function resolveArthurOfflinePaths(): ArthurPathsResult {
  const voiceDirs: string[] = [];
  const envDir = process.env.AVESLUTION_OFFLINE_VOICES_DIR?.trim();
  if (envDir) {
    voiceDirs.push(envDir);
    voiceDirs.push(path.dirname(envDir));
  }
  voiceDirs.push(path.join(path.dirname(process.execPath), 'offline_voices'));
  voiceDirs.push(path.join(process.cwd(), 'offline_voices'));
  voiceDirs.push(path.resolve(import.meta.dirname, '..', '..', 'offline_voices'));

  const seenRoots = new Set<string>();
  const envPython = process.env.AVESLUTION_ARTHUR_PYTHON?.trim();

  for (const rawVoiceDir of voiceDirs) {
    const voiceRoot = path.resolve(rawVoiceDir);
    if (seenRoots.has(voiceRoot)) continue;
    seenRoots.add(voiceRoot);

    const engineDir = path.join(voiceRoot, 'engine');
    const arthurDir = fs.existsSync(path.join(voiceRoot, 'arthur_ref.wav'))
      ? voiceRoot
      : path.join(voiceRoot, 'arthur');

    const pythonCandidates = [
      ...(envPython ? [envPython] : []),
      path.join(engineDir, 'venv', 'bin', 'python'),
      path.join(engineDir, 'venv', 'bin', 'python3'),
      path.join(engineDir, 'venv', 'Scripts', 'python.exe'),
      path.join(arthurDir, 'venv', 'bin', 'python'),
      path.join(arthurDir, 'venv', 'bin', 'python3'),
      path.join(arthurDir, 'venv', 'Scripts', 'python.exe'),
    ];
    const pythonExe = pythonCandidates.find(isNonEmptyFile);
    const refWav = path.join(arthurDir, 'arthur_ref.wav');
    const refTxt = path.join(arthurDir, 'arthur_ref.txt');

    const hfCandidates = [
      ...(process.env.AVESLUTION_HF_CACHE?.trim() ? [process.env.AVESLUTION_HF_CACHE.trim()] : []),
      path.join(engineDir, 'hf_cache'),
      path.join(arthurDir, 'hf_cache'),
    ];
    const hfCacheDir = hfCandidates.find((dir) => fs.existsSync(path.join(dir, 'hub')));

    const workerCandidates = [
      path.resolve(import.meta.dirname, '..', '..', 'scripts', 'arthur_f5_worker.py'),
      path.join(path.dirname(process.execPath), 'scripts', 'arthur_f5_worker.py'),
      path.join(process.cwd(), 'scripts', 'arthur_f5_worker.py'),
      path.resolve(voiceRoot, '..', 'scripts', 'arthur_f5_worker.py'),
      path.join(engineDir, 'arthur_f5_worker.py'),
      path.join(arthurDir, 'arthur_f5_worker.py'),
    ];
    let workerScript = workerCandidates.find(isNonEmptyFile);
    if (!workerScript && pythonExe && hfCacheDir && isNonEmptyFile(refWav) && isNonEmptyFile(refTxt)) {
      workerScript = ensureFallbackWorkerScript(engineDir);
    }

    if (
      pythonExe &&
      workerScript &&
      hfCacheDir &&
      isNonEmptyFile(refWav) &&
      isNonEmptyFile(refTxt)
    ) {
      return {
        ready: true,
        arthurDir,
        pythonExe,
        workerScript,
        refWav,
        refTxt,
        hfCacheDir,
      };
    }
  }

  return { ready: false };
}

export function isArthurOfflineReady(): boolean {
  return resolveArthurOfflinePaths().ready;
}

export function isOfflineNeuralVoiceSupported(voiceName: VoiceName): boolean {
  return OFFLINE_NEURAL_VOICES.has(voiceName) && isArthurOfflineReady();
}

export function getAvailableOfflineVoices(): VoiceName[] {
  return isArthurOfflineReady()
    ? ['OfflineQuentin', 'OfflineFemale', 'OfflineMale', 'ElderMan']
    : [];
}

function resolvePublicVoiceWavPath(filename: string): string | null {
  const diskCandidates = [
    path.join(path.dirname(process.execPath), 'public', 'offline-voices', filename),
    path.join(process.cwd(), 'public', 'offline-voices', filename),
    path.resolve(import.meta.dirname, '..', '..', 'public', 'offline-voices', filename),
  ];
  for (const candidate of diskCandidates) {
    if (isNonEmptyFile(candidate)) {
      return candidate;
    }
  }

  if (embeddedAssetResolver) {
    const body = embeddedAssetResolver(`/offline-voices/${filename}`);
    if (body && body.byteLength > 44) {
      const cacheDir = path.join(os.tmpdir(), 'aveslution-offline-refs');
      fs.mkdirSync(cacheDir, { recursive: true });
      const cachedPath = path.join(cacheDir, filename);
      if (!isNonEmptyFile(cachedPath) || fs.statSync(cachedPath).size !== body.byteLength) {
        fs.writeFileSync(cachedPath, body);
      }
      return cachedPath;
    }
  }

  return null;
}

const VOICE_STEM_DIR_MAP: Partial<Record<VoiceName, string>> = {
  OfflineQuentin: 'quentin',
  OfflineFemale: 'clara',
  OfflineMale: 'miles',
  ElderMan: 'arthur',
};

function resolveDedicatedStemRef(
  paths: ArthurOfflinePaths,
  voiceName: VoiceName,
  language: LanguageCode
): { refWav?: string; refText?: string } {
  const stemKey = VOICE_STEM_DIR_MAP[voiceName];
  if (!stemKey) return {};

  const voiceRoot = path.resolve(paths.arthurDir, '..');
  const stemDir = path.join(voiceRoot, stemKey);
  const langSuffix = language === 'zh' ? '_zh' : '';
  const candidates = [
    {
      wav: path.join(stemDir, `${stemKey}_ref${langSuffix}.wav`),
      txt: path.join(stemDir, `${stemKey}_ref${langSuffix}.txt`),
    },
    {
      wav: path.join(stemDir, `${stemKey}_ref.wav`),
      txt: path.join(stemDir, `${stemKey}_ref.txt`),
    },
  ];

  for (const cand of candidates) {
    if (isNonEmptyFile(cand.wav) && isNonEmptyFile(cand.txt)) {
      const refText = fs.readFileSync(cand.txt, 'utf8').trim();
      if (refText) {
        return { refWav: cand.wav, refText };
      }
    }
  }
  return {};
}

function resolveVoiceReferenceForWorker(
  paths: ArthurOfflinePaths,
  voiceName: VoiceName,
  language: LanguageCode
): { refWav?: string; refText?: string } {
  const dedicated = resolveDedicatedStemRef(paths, voiceName, language);
  if (dedicated.refWav && dedicated.refText) {
    return dedicated;
  }

  if (
    voiceName === 'OfflineQuentin' ||
    voiceName === 'OfflineFemale' ||
    voiceName === 'OfflineMale'
  ) {
    const spec = BUNDLED_NEURAL_REFS[voiceName][language] ?? BUNDLED_NEURAL_REFS[voiceName].en;
    const refWav = resolvePublicVoiceWavPath(spec.filename);
    if (refWav) {
      return { refWav, refText: spec.refText };
    }
  }
  // Default to Arthur reference stem inside paths.arthurDir
  return {};
}

function splitLongCleanText(cleanText: string, language: LanguageCode): string[] {
  const maxLen = language === 'zh' ? 75 : 185;
  if (cleanText.length <= maxLen) return [cleanText];

  const sentenceSplit = cleanText
    .split(/(?<=[。！？!?\.])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sent of sentenceSplit) {
    if (!current) {
      if (sent.length <= maxLen) {
        current = sent;
      } else {
        const clauses = sent
          .split(/(?<=[，,;；、])\s*/)
          .map((c) => c.trim())
          .filter(Boolean);
        for (const clause of clauses) {
          if (clause.length > maxLen) {
            for (let i = 0; i < clause.length; i += maxLen) {
              chunks.push(clause.slice(i, i + maxLen));
            }
          } else if (!current) {
            current = clause;
          } else if (`${current} ${clause}`.length <= maxLen) {
            current = `${current} ${clause}`.trim();
          } else {
            chunks.push(current);
            current = clause;
          }
        }
      }
    } else if (`${current} ${sent}`.length <= maxLen) {
      current = `${current} ${sent}`.trim();
    } else {
      chunks.push(current);
      current = sent;
    }
  }

  if (current) {
    chunks.push(current);
  }
  return chunks;
}

function buildSpeechChunks(
  rawText: string,
  language: LanguageCode,
  baseSpeed: number
): SpeechChunk[] {
  const paragraphs = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: SpeechChunk[] = [];
  let pendingPauseMs = 0;
  let pendingSpeedMult = 1.0;
  let pendingPitchDelta = 0;
  let pendingGain = 1.0;
  let pendingFadeOutMs = 10;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const para = paragraphs[pIdx];
    const tokens = tokenizeScriptWithTags(para);

    const pushPiece = (piece: string) => {
      const cleaned = piece.replace(/\s{2,}/g, ' ').trim();
      if (!cleaned) return;
      const parts = splitLongCleanText(cleaned, language);
      for (let sIdx = 0; sIdx < parts.length; sIdx++) {
        if (chunks.length > 0 && pendingPauseMs > 0 && sIdx === 0) {
          chunks[chunks.length - 1].pauseAfterMs = Math.max(
            chunks[chunks.length - 1].pauseAfterMs,
            pendingPauseMs
          );
          pendingPauseMs = 0;
        }
        const pitchSt = Number(
          Math.max(-0.9, Math.min(0.9, pendingPitchDelta * 7.5)).toFixed(2)
        );
        chunks.push({
          text: parts[sIdx],
          speed: Number(Math.max(0.78, Math.min(1.28, baseSpeed * pendingSpeedMult)).toFixed(3)),
          pitchSemitones: Math.abs(pitchSt) >= 0.35 ? pitchSt : 0,
          gain: pendingGain,
          fadeOutMs: pendingFadeOutMs,
          pauseAfterMs: 240,
        });
        pendingSpeedMult = 1.0;
        pendingPitchDelta = 0;
        pendingGain = 1.0;
        pendingFadeOutMs = 10;
      }
    };

    for (const tok of tokens) {
      if (tok.type === 'text') {
        pushPiece(tok.value);
        continue;
      }
      if (!tok.tagId) continue;
      const def = lookupExpressionTag(tok.tagId);
      if (!def) continue;

      if (def.pauseMs) {
        pendingPauseMs = Math.max(pendingPauseMs, def.pauseMs);
      } else if (def.kind === 'burst') {
        pendingPauseMs = Math.max(pendingPauseMs, 260);
      } else if (def.category === 'tone') {
        pendingPauseMs = Math.max(pendingPauseMs, 180);
      }

      if (def.rateMultiplier) {
        pendingSpeedMult = def.rateMultiplier;
      }
      if (typeof def.pitchDelta === 'number') {
        pendingPitchDelta = def.pitchDelta;
      }
      if (typeof def.volumeMultiplier === 'number') {
        pendingGain = Math.max(0.55, Math.min(1.0, def.volumeMultiplier));
      }
      if (def.id === 'softly fades') {
        pendingFadeOutMs = 120;
      }
    }

    if (chunks.length > 0 && pIdx < paragraphs.length - 1) {
      chunks[chunks.length - 1].pauseAfterMs = Math.max(
        chunks[chunks.length - 1].pauseAfterMs,
        380
      );
    }
  }

  return chunks;
}

interface PendingJob {
  resolve: () => void;
  reject: (err: Error) => void;
}

class ArthurWorkerSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private startPromise: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private pending = new Map<string, PendingJob>();
  private arthurDir = '';
  private lastStderr = '';

  private cleanupProcess(): void {
    const err = new Error(
      this.lastStderr.trim() || 'Offline F5-TTS worker stopped unexpectedly.'
    );
    for (const job of this.pending.values()) {
      job.reject(err);
    }
    this.pending.clear();
    this.child = null;
    this.startPromise = null;
  }

  public shutdown(): void {
    if (this.child && !this.child.killed) {
      try {
        this.child.kill();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.child = null;
    this.startPromise = null;
  }

  private async ensureReady(paths: ArthurOfflinePaths): Promise<ChildProcessWithoutNullStreams> {
    if (this.child && !this.child.killed && this.arthurDir === paths.arthurDir) {
      if (this.startPromise) {
        await this.startPromise;
      }
      if (this.child && !this.child.killed) {
        return this.child;
      }
    }

    if (this.child && this.arthurDir !== paths.arthurDir) {
      this.shutdown();
    }

    this.arthurDir = paths.arthurDir;
    this.lastStderr = '';

    this.startPromise = new Promise<void>((resolveReady, rejectReady) => {
      let settled = false;
      const child = spawn(paths.pythonExe, ['-u', paths.workerScript, paths.arthurDir], {
        cwd: paths.arthurDir,
        env: {
          ...process.env,
          HF_HOME: paths.hfCacheDir,
          HF_HUB_OFFLINE: '1',
          TRANSFORMERS_OFFLINE: '1',
          HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
          PYTHONIOENCODING: 'utf-8',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      this.child = child;

      const startupTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.shutdown();
          rejectReady(new Error('Timed out loading offline F5-TTS model.'));
        }
      }, 120_000);

      child.stderr.on('data', (chunk: Buffer | string) => {
        const text = chunk.toString();
        this.lastStderr = (this.lastStderr + text).slice(-2000);
      });

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg: { event?: string; id?: string; ok?: boolean; error?: string };
        try {
          msg = JSON.parse(trimmed) as {
            event?: string;
            id?: string;
            ok?: boolean;
            error?: string;
          };
        } catch {
          return;
        }

        if (msg.event === 'ready') {
          if (!settled) {
            settled = true;
            clearTimeout(startupTimer);
            resolveReady();
          }
          return;
        }

        if (msg.event === 'error') {
          if (!settled) {
            settled = true;
            clearTimeout(startupTimer);
            rejectReady(new Error(msg.error || 'Failed to initialize offline F5-TTS worker.'));
          }
          return;
        }

        if (msg.id) {
          const job = this.pending.get(msg.id);
          if (job) {
            this.pending.delete(msg.id);
            if (msg.ok) {
              job.resolve();
            } else {
              job.reject(new Error(msg.error || 'Offline F5-TTS inference failed.'));
            }
          }
        }
      });

      child.once('error', (err) => {
        clearTimeout(startupTimer);
        if (!settled) {
          settled = true;
          rejectReady(new Error(`Offline Python runtime failed: ${err.message}`));
        }
        this.cleanupProcess();
      });

      child.once('close', () => {
        clearTimeout(startupTimer);
        if (!settled) {
          settled = true;
          rejectReady(
            new Error(
              this.lastStderr.trim() || 'Offline F5-TTS worker exited before becoming ready.'
            )
          );
        }
        this.cleanupProcess();
      });
    });

    await this.startPromise;
    if (!this.child) {
      throw new Error('Offline F5-TTS worker is unavailable.');
    }
    return this.child;
  }

  public infer(params: {
    paths: ArthurOfflinePaths;
    text: string;
    outputFile: string;
    speed: number;
    nfeStep: number;
    refWav?: string;
    refText?: string;
  }): Promise<void> {
    const run = async () => {
      const child = await this.ensureReady(params.paths);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.pending.delete(id);
          this.shutdown();
          reject(new Error('Offline voice synthesis timed out.'));
        }, 120_000);

        this.pending.set(id, {
          resolve: () => {
            clearTimeout(timeout);
            resolve();
          },
          reject: (err) => {
            clearTimeout(timeout);
            reject(err);
          },
        });

        const payload =
          JSON.stringify({
            id,
            text: params.text,
            outputFile: params.outputFile,
            speed: params.speed,
            nfeStep: params.nfeStep,
            refWav: params.refWav,
            refText: params.refText,
          }) + '\n';
        child.stdin.write(payload, 'utf8');
      });
    };

    const queued = this.queue.then(run, run);
    this.queue = queued.catch(() => {});
    return queued;
  }
}

const workerSession = new ArthurWorkerSession();

let hooksRegistered = false;
function ensureCleanupHooks(): void {
  if (hooksRegistered) return;
  hooksRegistered = true;
  const stop = () => workerSession.shutdown();
  process.once('exit', stop);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

export function shutdownArthurOfflineWorker(): void {
  workerSession.shutdown();
}

export async function synthesizeOfflineVoice(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
  voiceName?: VoiceName;
  customRefWavBase64?: string;
  customRefText?: string;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const trimmed = params.text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) {
    throw new Error('Please enter text before generating offline audio.');
  }

  const paths = resolveArthurOfflinePaths();
  if (!paths.ready) {
    throw new Error(
      'Offline neural voice runtime was not found in offline_voices/engine or offline_voices/arthur.'
    );
  }

  ensureCleanupHooks();
  const cfg = STYLE_CONFIG[params.styleId] ?? STYLE_CONFIG.documentary;
  const targetVoice = params.voiceName ?? 'ElderMan';
  const tempFiles: string[] = [];

  let voiceRef = resolveVoiceReferenceForWorker(paths, targetVoice, params.language);
  if (params.customRefWavBase64 && params.customRefWavBase64.trim().length > 64) {
    const refBuf = Buffer.from(params.customRefWavBase64.trim(), 'base64');
    if (refBuf.byteLength > 44 && refBuf.byteLength <= 15 * 1024 * 1024) {
      const customRefWav = path.join(
        os.tmpdir(),
        `aveslution-custom-ref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`
      );
      fs.writeFileSync(customRefWav, refBuf);
      tempFiles.push(customRefWav);
      voiceRef = {
        refWav: customRefWav,
        refText: (params.customRefText ?? '').trim(),
      };
    }
  }

  const chunks = buildSpeechChunks(trimmed, params.language, cfg.speed);
  if (chunks.length === 0) {
    throw new Error('No speakable text found after parsing expression tags.');
  }

  const pcmSegments: Float32Array[] = [];

  try {
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const tempWav = path.join(
        os.tmpdir(),
        `aveslution-f5-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}.wav`
      );
      tempFiles.push(tempWav);

      await workerSession.infer({
        paths,
        text: chunk.text,
        outputFile: tempWav,
        speed: chunk.speed,
        nfeStep: cfg.nfeStep,
        refWav: voiceRef.refWav,
        refText: voiceRef.refText,
      });

      if (!isNonEmptyFile(tempWav)) {
        throw new Error('Offline voice synthesis produced an empty audio chunk.');
      }

      const rawBytes = new Uint8Array(fs.readFileSync(tempWav));
      const decoded = decodeWav(rawBytes);
      let at24k =
        decoded.sampleRate === 24000
          ? decoded.samples
          : resamplePcm(decoded.samples, decoded.sampleRate, 24000);

      if (chunk.pitchSemitones !== 0) {
        at24k = processSpeedAndPitch(at24k, 24000, 1.0, chunk.pitchSemitones);
      }

      if (chunk.gain !== 1.0) {
        const gained = new Float32Array(at24k.length);
        for (let k = 0; k < at24k.length; k++) {
          gained[k] = at24k[k] * chunk.gain;
        }
        at24k = gained;
      }

      const smoothed = applyEdgeFade(at24k, 24000, chunk.fadeOutMs > 10 ? chunk.fadeOutMs : 10);
      pcmSegments.push(smoothed);

      if (i < chunks.length - 1 && chunk.pauseAfterMs > 0) {
        const gapSamples = Math.round((24000 * chunk.pauseAfterMs) / 1000);
        if (gapSamples > 0) {
          pcmSegments.push(new Float32Array(gapSamples));
        }
      }
    }

    const totalLen = pcmSegments.reduce((sum, seg) => sum + seg.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const seg of pcmSegments) {
      merged.set(seg, offset);
      offset += seg.length;
    }

    const mastered = normalizePeakPcm(merged, 0.891);
    const wavBytes = encodeWav(mastered, 24000);

    return {
      base64Audio: Buffer.from(wavBytes).toString('base64'),
      mimeType: 'audio/wav',
    };
  } finally {
    for (const file of tempFiles) {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {
        // Ignore temp cleanup failure
      }
    }
  }
}

export async function synthesizeArthurOffline(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
}): Promise<{ base64Audio: string; mimeType: string }> {
  return synthesizeOfflineVoice({
    ...params,
    voiceName: 'ElderMan',
  });
}
