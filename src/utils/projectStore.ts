import type { AudioProject, ProjectWithAudio } from '../types/audio';
import { generateSeedDemoWav } from './audioProcessing';

const DB_NAME = 'sonora_studio_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const SEED_FLAG_KEY = 'sonora_seeded_v1';

interface StoredRecord extends AudioProject {
  wavBuffer: ArrayBuffer;
}

let memoryFallback: Map<string, ProjectWithAudio> | null = null;

function buildSeedProjects(): ProjectWithAudio[] {
  const now = Date.now();
  const enDoc = generateSeedDemoWav('en-doc');
  const zhStory = generateSeedDemoWav('zh-story');
  const enMemo = generateSeedDemoWav('en-memo');

  return [
    {
      id: 'seed-en-documentary',
      title: 'Pacific Coast Documentary Intro',
      text: 'Along the northern ridge, winter storms carve silent channels through ancient basalt. By spring, meltwater returns to the valley floor, carrying minerals that sustain an entire coastal ecosystem.',
      language: 'en',
      voiceName: 'Charon',
      styleId: 'documentary',
      speed: 1.0,
      pitchSemitones: 0,
      preferredFormat: 'wav',
      source: 'generated',
      durationSec: enDoc.durationSec,
      sampleRate: enDoc.sampleRate,
      waveformPeaks: enDoc.waveformPeaks,
      favorite: true,
      createdAt: now - 1000 * 60 * 60 * 3,
      updatedAt: now - 1000 * 60 * 60 * 3,
      isDemoSeed: true,
      wavBytes: enDoc.wavBytes,
    },
    {
      id: 'seed-zh-podcast',
      title: '城市清晨播客开场',
      text: '大家早上好，欢迎收听今天的《声音笔记》。在喧嚣的通勤路上，我们用三分钟的时间，聊一聊如何把文字打磨成更有温度的声音作品。',
      language: 'zh',
      voiceName: 'Kore',
      styleId: 'conversational',
      speed: 1.0,
      pitchSemitones: 0,
      preferredFormat: 'mp3',
      source: 'generated',
      durationSec: zhStory.durationSec,
      sampleRate: zhStory.sampleRate,
      waveformPeaks: zhStory.waveformPeaks,
      favorite: false,
      createdAt: now - 1000 * 60 * 60 * 14,
      updatedAt: now - 1000 * 60 * 60 * 14,
      isDemoSeed: true,
      wavBytes: zhStory.wavBytes,
    },
    {
      id: 'seed-recording-memo',
      title: 'Studio Microphone Check (Take 02)',
      text: 'Voice reference take recorded for pacing alignment prior to final narration pass.',
      language: 'en',
      voiceName: 'Zephyr',
      styleId: 'conversational',
      speed: 1.0,
      pitchSemitones: 0,
      preferredFormat: 'wav',
      source: 'recording',
      durationSec: enMemo.durationSec,
      sampleRate: enMemo.sampleRate,
      waveformPeaks: enMemo.waveformPeaks,
      favorite: false,
      createdAt: now - 1000 * 60 * 60 * 28,
      updatedAt: now - 1000 * 60 * 60 * 28,
      isDemoSeed: true,
      wavBytes: enMemo.wavBytes,
    },
  ];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function toStoredRecord(project: ProjectWithAudio): StoredRecord {
  const { wavBytes, ...meta } = project;
  const copied = new Uint8Array(wavBytes.byteLength);
  copied.set(wavBytes);
  return {
    ...meta,
    wavBuffer: copied.buffer,
  };
}

function fromStoredRecord(record: StoredRecord): ProjectWithAudio {
  const { wavBuffer, ...meta } = record;
  return {
    ...meta,
    wavBytes: new Uint8Array(wavBuffer),
  };
}

export async function loadAllProjects(): Promise<ProjectWithAudio[]> {
  try {
    const db = await openDb();
    const existing = await new Promise<ProjectWithAudio[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const store = tx.objectStore(STORE_PROJECTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredRecord[]) ?? [];
        resolve(records.map(fromStoredRecord));
      };
      req.onerror = () => reject(req.error);
    });

    const alreadySeeded =
      typeof localStorage !== 'undefined' && localStorage.getItem(SEED_FLAG_KEY) === '1';

    if (existing.length === 0 && !alreadySeeded) {
      const seeds = buildSeedProjects();
      for (const seed of seeds) {
        await saveProject(seed);
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SEED_FLAG_KEY, '1');
      }
      return seeds;
    }

    return existing;
  } catch {
    if (!memoryFallback) {
      memoryFallback = new Map();
      for (const seed of buildSeedProjects()) {
        memoryFallback.set(seed.id, seed);
      }
    }
    return Array.from(memoryFallback.values());
  }
}

export async function saveProject(project: ProjectWithAudio): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(toStoredRecord(project));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    if (!memoryFallback) memoryFallback = new Map();
    memoryFallback.set(project.id, project);
  }
}

export async function deleteProjectById(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memoryFallback?.delete(id);
  }
}
