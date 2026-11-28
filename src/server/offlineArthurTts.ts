import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import type { LanguageCode, NarratorStyleId, VoiceName } from '../types/audio.ts';
import { decodeWav, encodeWav } from '../utils/audioProcessing.ts';
import {
  applyEdgeFade,
  normalizePeakPcm,
  resamplePcm,
} from '../utils/episodeStitcher.ts';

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

function isNonEmptyFile(filePath: string): boolean {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  } catch {
    return false;
  }
}

export function resolveArthurOfflinePaths(): ArthurPathsResult {
  const candidates: string[] = [];
  const envDir = process.env.AVESLUTION_OFFLINE_VOICES_DIR?.trim();
  if (envDir) {
    candidates.push(path.join(envDir, 'arthur'));
    candidates.push(envDir);
  }
  candidates.push(path.join(path.dirname(process.execPath), 'offline_voices', 'arthur'));
  candidates.push(path.join(process.cwd(), 'offline_voices', 'arthur'));
  candidates.push(path.resolve(import.meta.dirname, '..', '..', 'offline_voices', 'arthur'));

  const seen = new Set<string>();
  for (const arthurDir of candidates) {
    const resolved = path.resolve(arthurDir);
    if (seen.has(resolved)) continue;
    seen.add(resolved);

    const pythonExe = path.join(resolved, 'venv', 'Scripts', 'python.exe');
    const refWav = path.join(resolved, 'arthur_ref.wav');
    const refTxt = path.join(resolved, 'arthur_ref.txt');
    const hfCacheDir = path.join(resolved, 'hf_cache');

    const workerCandidates = [
      path.join(resolved, 'arthur_f5_worker.py'),
      path.resolve(resolved, '..', '..', 'scripts', 'arthur_f5_worker.py'),
      path.resolve(import.meta.dirname, '..', '..', 'scripts', 'arthur_f5_worker.py'),
    ];
    const workerScript = workerCandidates.find(isNonEmptyFile);

    if (
      isNonEmptyFile(pythonExe) &&
      workerScript &&
      isNonEmptyFile(refWav) &&
      isNonEmptyFile(refTxt) &&
      fs.existsSync(hfCacheDir)
    ) {
      return {
        ready: true,
        arthurDir: resolved,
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

export function getAvailableOfflineVoices(): VoiceName[] {
  return isArthurOfflineReady() ? ['ElderMan'] : [];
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
      this.lastStderr.trim() || 'Offline Arthur F5-TTS worker stopped unexpectedly.'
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
          rejectReady(new Error('Timed out loading Arthur F5-TTS offline model.'));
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
            rejectReady(new Error(msg.error || 'Failed to initialize Arthur F5-TTS worker.'));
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
              job.reject(new Error(msg.error || 'Arthur F5-TTS inference failed.'));
            }
          }
        }
      });

      child.once('error', (err) => {
        clearTimeout(startupTimer);
        if (!settled) {
          settled = true;
          rejectReady(new Error(`Offline Arthur Python runtime failed: ${err.message}`));
        }
        this.cleanupProcess();
      });

      child.once('close', () => {
        clearTimeout(startupTimer);
        if (!settled) {
          settled = true;
          rejectReady(
            new Error(
              this.lastStderr.trim() || 'Offline Arthur worker exited before becoming ready.'
            )
          );
        }
        this.cleanupProcess();
      });
    });

    await this.startPromise;
    if (!this.child) {
      throw new Error('Offline Arthur worker is unavailable.');
    }
    return this.child;
  }

  public infer(params: {
    paths: ArthurOfflinePaths;
    text: string;
    outputFile: string;
    speed: number;
    nfeStep: number;
  }): Promise<void> {
    const run = async () => {
      const child = await this.ensureReady(params.paths);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error('Offline Arthur synthesis timed out.'));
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

export async function synthesizeArthurOffline(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const trimmed = params.text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) {
    throw new Error('Please enter text before generating offline Arthur audio.');
  }

  const paths = resolveArthurOfflinePaths();
  if (!paths.ready) {
    throw new Error(
      'Arthur offline voice clone bundle was not found in offline_voices/arthur.'
    );
  }

  ensureCleanupHooks();
  const cfg = STYLE_CONFIG[params.styleId] ?? STYLE_CONFIG.storyteller;
  const tempWav = path.join(
    os.tmpdir(),
    `aveslution-arthur-f5-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`
  );

  try {
    await workerSession.infer({
      paths,
      text: trimmed,
      outputFile: tempWav,
      speed: cfg.speed,
      nfeStep: cfg.nfeStep,
    });

    if (!isNonEmptyFile(tempWav)) {
      throw new Error('Offline Arthur synthesis produced an empty audio file.');
    }

    const rawBytes = new Uint8Array(fs.readFileSync(tempWav));
    const decoded = decodeWav(rawBytes);

    // Keep Arthur's exact cloned vocal timbre (no WSOLA pitch shift); only resample if needed, smooth edges & normalize to -1.0 dBFS
    const at24k =
      decoded.sampleRate === 24000
        ? decoded.samples
        : resamplePcm(decoded.samples, decoded.sampleRate, 24000);
    const smoothed = applyEdgeFade(at24k, 24000, 10);
    const mastered = normalizePeakPcm(smoothed, 0.891);
    const wavBytes = encodeWav(mastered, 24000);

    return {
      base64Audio: Buffer.from(wavBytes).toString('base64'),
      mimeType: 'audio/wav',
    };
  } finally {
    try {
      if (fs.existsSync(tempWav)) fs.unlinkSync(tempWav);
    } catch {
      // Ignore temp cleanup failure
    }
  }
}
