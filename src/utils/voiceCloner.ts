import type {
  ApiPrebuiltVoiceName,
  MasteringPresetId,
  VoiceName,
} from '../types/audio';

export interface VoiceAcousticDna {
  fundamentalHz: number;
  warmthPct: number;
  clarityPct: number;
  durationSec: number;
  registerLabel: string;
  genderEstimate: 'Male' | 'Female';
  recommendedBaseVoice: ApiPrebuiltVoiceName;
  recommendedMastering: MasteringPresetId;
  recommendedPitchShift: number;
  timbreSummary: string;
  directorPersonaEn: string;
  directorPersonaZh: string;
}

export interface ClonedVoiceRecord {
  id: string;
  name: string;
  roleLabel: string;
  createdAt: number;
  referenceFilename: string;
  referenceTranscript?: string;
  referenceWavBytes: Uint8Array;
  dna: VoiceAcousticDna;
  baseStudioVoice: VoiceName;
}

/**
 * Estimates fundamental pitch (F0 in Hz) of human speech using normalized
 * autocorrelation across voiced frames (70 Hz - 340 Hz range).
 */
export function estimateFundamentalPitchHz(
  samples: Float32Array,
  sampleRate: number
): number {
  if (samples.length < sampleRate * 0.1 || sampleRate < 8000) {
    return 145;
  }

  const minLag = Math.max(16, Math.floor(sampleRate / 340));
  const maxLag = Math.min(Math.floor(samples.length / 2), Math.ceil(sampleRate / 70));
  const frameSize = Math.min(samples.length, Math.floor(sampleRate * 0.045));
  const maxFrames = 32;
  const step = Math.max(frameSize, Math.floor((samples.length - frameSize) / maxFrames));
  const estimates: number[] = [];

  for (let start = 0; start + frameSize <= samples.length && estimates.length < maxFrames; start += step) {
    let rmsSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[start + i];
      rmsSq += s * s;
    }
    const rms = Math.sqrt(rmsSq / frameSize);
    if (rms < 0.015) continue; // Skip silent frames

    const corrs: Array<{ lag: number; corr: number }> = [];
    let maxCorr = 0;
    const windowLen = Math.max(64, frameSize - maxLag);

    for (let lag = minLag; lag <= maxLag; lag += 2) {
      let num = 0;
      let denA = 1e-8;
      let denB = 1e-8;
      for (let i = 0; i < windowLen; i += 2) {
        const a = samples[start + i];
        const b = samples[start + i + lag];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const corr = num / Math.sqrt(denA * denB);
      corrs.push({ lag, corr });
      if (corr > maxCorr) maxCorr = corr;
    }

    if (maxCorr < 0.32 || corrs.length < 3) continue;

    // First-peak selection (MPM rule) prevents 2x/3x sub-harmonic octave drops on female voices
    const threshold = Math.max(0.32, maxCorr * 0.88);
    let bestLag = -1;
    let inPeakRegion = false;
    let regionBestLag = -1;
    let regionBestCorr = -1;

    for (let k = 0; k < corrs.length; k++) {
      const { lag, corr } = corrs[k];
      if (corr >= threshold) {
        inPeakRegion = true;
        if (corr > regionBestCorr) {
          regionBestCorr = corr;
          regionBestLag = lag;
        }
      } else if (inPeakRegion) {
        bestLag = regionBestLag;
        break;
      }
    }
    if (bestLag < 0 && regionBestLag > 0) {
      bestLag = regionBestLag;
    }

    if (bestLag > 0) {
      estimates.push(sampleRate / bestLag);
    }
  }

  if (estimates.length === 0) return 145;
  estimates.sort((a, b) => a - b);
  return Math.round(estimates[Math.floor(estimates.length / 2)]);
}

/**
 * Analyzes a reference voice PCM buffer to extract real acoustic DNA:
 * fundamental pitch (F0 Hz), warmth vs. brightness spectral balance,
 * register classification, and closest studio voice & mastering match.
 */
export function analyzeVoiceReferenceSamples(
  samples: Float32Array,
  sampleRate: number
): VoiceAcousticDna {
  const durationSec = Number((samples.length / Math.max(1, sampleRate)).toFixed(2));
  const fundamentalHz = estimateFundamentalPitchHz(samples, sampleRate);

  // Measure low-frequency warmth vs. high-frequency crispness via first-order IIR split
  const cutoffHz = 950;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / Math.max(8000, sampleRate);
  const alpha = dt / (rc + dt);

  let lp = 0;
  let lowEnergy = 1e-9;
  let highEnergy = 1e-9;
  const stride = Math.max(1, Math.floor(samples.length / 60000));

  for (let i = 0; i < samples.length; i += stride) {
    const x = samples[i];
    lp = lp + alpha * (x - lp);
    const hp = x - lp;
    lowEnergy += lp * lp;
    highEnergy += hp * hp;
  }

  const totalEnergy = lowEnergy + highEnergy;
  const warmthRatio = lowEnergy / totalEnergy;
  const warmthPct = Math.max(18, Math.min(96, Math.round(warmthRatio * 100)));
  const clarityPct = Math.max(18, Math.min(96, Math.round((1 - warmthRatio) * 100 + 28)));

  const genderEstimate: 'Male' | 'Female' = fundamentalHz < 168 ? 'Male' : 'Female';

  let registerLabel: string;
  let recommendedBaseVoice: ApiPrebuiltVoiceName;
  let recommendedMastering: MasteringPresetId;
  let recommendedPitchShift = 0;
  let timbreSummary: string;
  let directorPersonaEn: string;
  let directorPersonaZh: string;

  if (genderEstimate === 'Male') {
    if (fundamentalHz <= 122) {
      registerLabel = 'Deep Baritone';
      recommendedBaseVoice = warmthPct >= 62 ? 'Charon' : 'Fenrir';
      recommendedMastering = 'warm';
      recommendedPitchShift = fundamentalHz < 102 ? -1 : 0;
      timbreSummary = `Deep resonant baritone (~${fundamentalHz} Hz), rich chest warmth`;
      directorPersonaEn = `Deep, warm baritone narrator around ${fundamentalHz} Hz with grounded chest authority, crisp articulation, and natural unhurried phrasing`;
      directorPersonaZh = `低沉醇厚的男中音讲述者（基频约 ${fundamentalHz} Hz），胸腔共鸣饱满，吐字清晰从容，沉稳富有感染力`;
    } else {
      registerLabel = 'Bright Tenor';
      recommendedBaseVoice = clarityPct >= 55 ? 'Puck' : 'Charon';
      recommendedMastering = clarityPct >= 60 ? 'broadcast' : 'studio';
      recommendedPitchShift = 0;
      timbreSummary = `Clear expressive tenor (~${fundamentalHz} Hz), lively presence`;
      directorPersonaEn = `Bright, resonant tenor speaker around ${fundamentalHz} Hz with crisp energetic articulation and engaging conversational warmth`;
      directorPersonaZh = `清亮富有活力的男高音风格（基频约 ${fundamentalHz} Hz），吐字清晰灵动，节奏自然亲切`;
    }
  } else {
    if (fundamentalHz <= 205) {
      registerLabel = 'Warm Alto / Mezzo';
      recommendedBaseVoice = 'Kore';
      recommendedMastering = 'studio';
      recommendedPitchShift = 0;
      timbreSummary = `Warm articulate mezzo (~${fundamentalHz} Hz), silky balanced midrange`;
      directorPersonaEn = `Warm, expressive mezzo-alto female speaker around ${fundamentalHz} Hz with silky balanced midrange, soft natural breaths, and clear intimacy`;
      directorPersonaZh = `温暖细腻的女中音讲述者（基频约 ${fundamentalHz} Hz），中频圆润柔和，带有自然呼吸感与亲切感染力`;
    } else {
      registerLabel = 'Airy Soprano';
      recommendedBaseVoice = 'Zephyr';
      recommendedMastering = 'studio';
      recommendedPitchShift = fundamentalHz > 250 ? 1 : 0;
      timbreSummary = `Light, clear soprano (~${fundamentalHz} Hz), crisp airy clarity`;
      directorPersonaEn = `Clear, airy, expressive female voice around ${fundamentalHz} Hz with graceful cadence and bright approachable warmth`;
      directorPersonaZh = `清澈轻盈的女声（基频约 ${fundamentalHz} Hz），音色通透干净，语调灵动温柔`;
    }
  }

  return {
    fundamentalHz,
    warmthPct,
    clarityPct,
    durationSec,
    registerLabel,
    genderEstimate,
    recommendedBaseVoice,
    recommendedMastering,
    recommendedPitchShift,
    timbreSummary,
    directorPersonaEn,
    directorPersonaZh,
  };
}

const DB_NAME = 'aveslution_cloned_voices_v1';
const STORE_NAME = 'cloned_voices';

function openCloneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open cloned voice store'));
  });
}

export async function loadClonedVoices(): Promise<ClonedVoiceRecord[]> {
  try {
    const db = await openCloneDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as ClonedVoiceRecord[]) ?? [];
        resolve(list.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveClonedVoice(record: ClonedVoiceRecord): Promise<void> {
  try {
    const db = await openCloneDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export async function deleteClonedVoice(id: string): Promise<void> {
  try {
    const db = await openCloneDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors
  }
}
