import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
  FileText,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {
  formatVoiceDisplayName,
  getNarratorStyle,
  getVoiceProfile,
  type ExportFormat,
  type LanguageCode,
  type ProjectSource,
  type ProjectWithAudio,
} from '../types/audio';
import {
  speakOfflineScript,
  type OfflineSpeechRunHandle,
} from '../utils/offlineTts';
import {
  buildExportBlobAsync,
  exportSrtSubtitles,
  renderProcessedWav,
  triggerBrowserDownload,
} from '../utils/audioExport';
import {
  filterAndSortProjects,
  formatDuration,
  formatDurationPrecise,
  formatPitchLabel,
  formatSpeedLabel,
  splitScriptIntoTimedSegments,
  summarizeProjects,
  type ProjectFilterState,
  type ProjectSortKey,
} from '../utils/projectLogic';

interface ProjectsDashboardProps {
  projects: ProjectWithAudio[];
  preferredFormat: ExportFormat;
  onOpenInStudio: (project: ProjectWithAudio) => void;
  onToggleFavorite: (id: string) => void;
  onRenameProject: (id: string, nextTitle: string) => void;
  onDuplicateProject: (project: ProjectWithAudio) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onOpenRecorder: () => void;
}

function formatDateShort(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function ProjectsDashboard({
  projects,
  preferredFormat,
  onOpenInStudio,
  onToggleFavorite,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onNewProject,
  onOpenRecorder,
}: ProjectsDashboardProps) {
  const [filters, setFilters] = useState<ProjectFilterState>({
    query: '',
    source: 'all',
    language: 'all',
    favoritesOnly: false,
    sortBy: 'newest',
  });

  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const cancelEditRef = useRef(false);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
    };
  }, []);

  const summary = useMemo(() => summarizeProjects(projects), [projects]);

  const visibleProjects = useMemo(
    () => filterAndSortProjects(projects, filters) as ProjectWithAudio[],
    [projects, filters]
  );

  const offlineSpeechRef = useRef<OfflineSpeechRunHandle | null>(null);

  useEffect(() => {
    return () => {
      offlineSpeechRef.current?.stop();
      offlineSpeechRef.current = null;
    };
  }, []);

  const handleTogglePlay = async (project: ProjectWithAudio) => {
    if (playingId === project.id) {
      audioRef.current?.pause();
      offlineSpeechRef.current?.stop();
      offlineSpeechRef.current = null;
      setPlayingId(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }
    offlineSpeechRef.current?.stop();
    offlineSpeechRef.current = null;
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }

    if (project.offlineSpeechOnly) {
      setPlaybackTime(0);
      setPlaybackDuration(Math.max(1, project.durationSec));
      setPlayingId(project.id);
      offlineSpeechRef.current = speakOfflineScript({
        text: project.text,
        language: project.language,
        styleId: project.styleId,
        speed: project.speed,
        pitchSemitones: project.pitchSemitones,
        gender: getVoiceProfile(project.voiceName).gender,
        onSegmentStart: (idx, total) => {
          const ratio = total > 0 ? idx / total : 0;
          setPlaybackTime(Number((ratio * Math.max(1, project.durationSec)).toFixed(2)));
        },
        onComplete: () => {
          setPlayingId(null);
          setPlaybackTime(0);
          offlineSpeechRef.current = null;
        },
        onError: (msg) => {
          setPlayingId(null);
          setStatusMessage(msg);
          offlineSpeechRef.current = null;
        },
      });
      return;
    }

    try {
      const rendered = renderProcessedWav(
        project.wavBytes,
        project.speed,
        project.pitchSemitones
      );
      const ab = rendered.wavBytes.buffer.slice(
        rendered.wavBytes.byteOffset,
        rendered.wavBytes.byteOffset + rendered.wavBytes.byteLength
      ) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
      activeUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      setPlaybackTime(0);
      setPlaybackDuration(rendered.durationSec);
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setPlaybackDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        setPlaybackTime(audio.currentTime);
      };
      audio.onended = () => {
        setPlayingId(null);
        setPlaybackTime(0);
        if (activeUrlRef.current === url) {
          URL.revokeObjectURL(url);
          activeUrlRef.current = null;
        }
      };
      setPlayingId(project.id);
      await audio.play();
    } catch {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
      setPlayingId(null);
    }
  };

  const handleQuickExport = async (project: ProjectWithAudio, format: ExportFormat) => {
    if (project.offlineSpeechOnly) {
      setStatusMessage(
        'Browser-speech preview clips cannot export audio files directly. Install the local neural engine or add a Gemini API key in Settings.'
      );
      return;
    }
    try {
      const { blob, filename } = await buildExportBlobAsync(project, format);
      triggerBrowserDownload(blob, filename);
      setStatusMessage(`Exported ${filename}`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleQuickSrtExport = (project: ProjectWithAudio) => {
    try {
      const segments =
        project.speakerSegments && project.speakerSegments.length > 0
          ? project.speakerSegments
          : splitScriptIntoTimedSegments(project.text, project.durationSec);
      const { filename } = exportSrtSubtitles(project.title, project.language, segments);
      setStatusMessage(`Exported ${filename}`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'SRT export failed.');
    }
  };

  const commitRename = (id: string) => {
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      setEditingId(null);
      return;
    }
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameProject(id, trimmed);
    }
    setEditingId(null);
  };

  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.source !== 'all' ||
    filters.language !== 'all' ||
    filters.favoritesOnly;

  return (
    <div className="space-y-6">
      {/* Compact Unboxed Summary Strip */}
      <section
        aria-label="Library overview"
        className="bg-white border border-slate-200/90 rounded-xl px-5 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100"
      >
        <div className="pt-1 sm:pt-0 sm:pr-4">
          <div className="text-xs text-slate-500">Total projects</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summary.totalCount}
          </div>
        </div>
        <div className="pt-2 sm:pt-0 sm:px-4">
          <div className="text-xs text-slate-500">Generated / Recordings</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summary.generatedCount} / {summary.recordingCount}
          </div>
        </div>
        <div className="pt-2 sm:pt-0 sm:px-4">
          <div className="text-xs text-slate-500">English / Chinese</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {summary.englishCount} / {summary.chineseCount}
          </div>
        </div>
        <div className="pt-2 sm:pt-0 sm:pl-4">
          <div className="text-xs text-slate-500">Total duration</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatDuration(summary.totalDurationSec)}
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section
        aria-label="Filter projects"
        className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="projects-search" className="sr-only">
              Search projects
            </label>
            <input
              id="projects-search"
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
              placeholder="Search titles, scripts, or voices..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Source Filter */}
            <div
              role="group"
              aria-label="Filter by source"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'generated', label: 'Generated' },
                  { id: 'recording', label: 'Recordings' },
                ] as Array<{ id: 'all' | ProjectSource; label: string }>
              ).map((item) => {
                const active = filters.source === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilters((f) => ({ ...f, source: item.id }))}
                    className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Language Filter */}
            <div
              role="group"
              aria-label="Filter by language"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'all', label: 'All Lang' },
                  { id: 'en', label: 'English' },
                  { id: 'zh', label: '中文' },
                ] as Array<{ id: 'all' | LanguageCode; label: string }>
              ).map((item) => {
                const active = filters.language === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilters((f) => ({ ...f, language: item.id }))}
                    className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={filters.favoritesOnly}
              onClick={() =>
                setFilters((f) => ({ ...f, favoritesOnly: !f.favoritesOnly }))
              }
              className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                filters.favoritesOnly
                  ? 'border-blue-700 bg-blue-700/8 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${filters.favoritesOnly ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>Starred</span>
            </button>

            <label htmlFor="projects-sort" className="sr-only">
              Sort projects
            </label>
            <select
              id="projects-sort"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((f) => ({ ...f, sortBy: e.target.value as ProjectSortKey }))
              }
              className="h-10 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 leading-normal focus:border-blue-700"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Title A–Z</option>
              <option value="duration">Longest first</option>
            </select>
          </div>
        </div>

        {statusMessage && (
          <p role="status" className="text-xs text-emerald-700">
            {statusMessage}
          </p>
        )}
      </section>

      {/* Project List */}
      <section
        aria-label="Audio projects list"
        className="bg-white border border-slate-200/90 rounded-xl overflow-hidden"
      >
        {visibleProjects.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {hasActiveFilters ? 'No matching audio projects' : 'No saved audio projects yet'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Try clearing your search term or switching the language and source filters.'
                : 'Generate your first English or Chinese narration in Studio, or record a voice clip directly.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() =>
                    setFilters({
                      query: '',
                      source: 'all',
                      language: 'all',
                      favoritesOnly: false,
                      sortBy: 'newest',
                    })
                  }
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset Filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onNewProject}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Create Audio</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenRecorder}
                    className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Record Voice</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleProjects.map((project) => {
              const isPlaying = playingId === project.id;
              const style = getNarratorStyle(project.styleId);
              const isConfirmingDelete = confirmDeleteId === project.id;
              const isEditing = editingId === project.id;
              const rowProgress =
                isPlaying && playbackDuration > 0
                  ? Math.min(1, playbackTime / playbackDuration)
                  : 0;

              return (
                <li
                  key={project.id}
                  className="px-4 sm:px-5 py-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    {/* Left: Play Button + Title + Unboxed Metadata */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => handleTogglePlay(project)}
                        aria-label={
                          isPlaying ? `Pause ${project.title}` : `Play ${project.title}`
                        }
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                          isPlaying
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-blue-700 hover:text-white'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                        ) : (
                          <Play
                            className="w-4 h-4 fill-current ml-0.5"
                            aria-hidden="true"
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(project.id);
                            }}
                            className="flex items-center gap-2 max-w-md"
                          >
                            <label htmlFor={`rename-${project.id}`} className="sr-only">
                              Edit project title
                            </label>
                            <input
                              id={`rename-${project.id}`}
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing) return;
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditRef.current = true;
                                  setEditingId(null);
                                }
                              }}
                              onBlur={() => commitRename(project.id)}
                              className="h-8 px-2.5 rounded border border-blue-700 text-sm font-medium text-slate-900 flex-1 min-w-0"
                            />
                            <button
                              type="submit"
                              className="h-8 px-2.5 rounded bg-blue-700 text-white text-xs font-medium"
                            >
                              Save
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                cancelEditRef.current = false;
                                setEditingId(project.id);
                                setDraftTitle(project.title);
                              }}
                              title="Click to rename project"
                              className="text-sm font-semibold text-slate-900 hover:text-blue-700 truncate text-left"
                            >
                              {project.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                cancelEditRef.current = false;
                                setEditingId(project.id);
                                setDraftTitle(project.title);
                              }}
                              aria-label={`Rename ${project.title}`}
                              className="w-6 h-6 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {project.isDemoSeed && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-medium shrink-0">
                                Demo Tone
                              </span>
                            )}
                          </div>
                        )}

                        <p className="text-xs text-slate-500 truncate mt-0.5 max-w-2xl">
                          {project.text}
                        </p>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span>
                            {project.source === 'recording' ? 'Recording' : 'Generated'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{project.language === 'zh' ? '中文' : 'English'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {project.source === 'recording'
                              ? 'Microphone'
                              : project.speakerSegments && project.speakerSegments.length > 0
                                ? `${new Set(project.speakerSegments.map((s) => s.speaker)).size}-Speaker Episode`
                                : `${formatVoiceDisplayName(project.voiceName, project.language)} · ${style.label}`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {isPlaying
                              ? `${formatDurationPrecise(playbackTime)} / ${formatDurationPrecise(playbackDuration)}`
                              : formatDuration(project.durationSec)}
                          </span>
                          {(project.speed !== 1 || project.pitchSemitones !== 0) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatSpeedLabel(project.speed)},{' '}
                                {formatPitchLabel(project.pitchSemitones)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{formatDateShort(project.createdAt)}</span>
                        </div>

                        {isPlaying && (
                          <div className="mt-2 flex items-center gap-[2px] h-5 max-w-xs">
                            {project.waveformPeaks.slice(0, 32).map((p, idx) => {
                              const barRatio = idx / 31;
                              return (
                                <span
                                  key={idx}
                                  className={`flex-1 rounded-full transition-colors ${
                                    barRatio <= rowProgress ? 'bg-blue-700' : 'bg-slate-200'
                                  }`}
                                  style={{ height: `${Math.max(16, Math.round(p * 100))}%` }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Inline Mini Waveform Sparkline + Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <div
                        aria-hidden="true"
                        className="hidden xl:flex items-center gap-[2px] w-24 h-7 mr-2"
                      >
                        {project.waveformPeaks.slice(0, 24).map((p, idx) => {
                          const barRatio = idx / 23;
                          return (
                            <span
                              key={idx}
                              className={`flex-1 rounded-full ${
                                isPlaying && barRatio <= rowProgress
                                  ? 'bg-blue-700'
                                  : isPlaying
                                    ? 'bg-blue-200'
                                    : 'bg-slate-200'
                              }`}
                              style={{ height: `${Math.max(16, Math.round(p * 100))}%` }}
                            />
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenInStudio(project)}
                        aria-label={`Open ${project.title} in Studio`}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(project.offlineSpeechOnly)}
                        title={
                          project.offlineSpeechOnly
                            ? 'Browser-speech preview cannot export MP3 — synthesize with local F5-TTS or Gemini Cloud'
                            : `Export ${project.title} as MP3`
                        }
                        onClick={() => handleQuickExport(project, 'mp3')}
                        aria-label={`Export ${project.title} as MP3`}
                        className={`min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-mono font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                          preferredFormat === 'mp3'
                            ? 'bg-slate-900 text-white hover:bg-slate-800'
                            : 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>MP3</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(project.offlineSpeechOnly)}
                        title={
                          project.offlineSpeechOnly
                            ? 'Browser-speech preview cannot export WAV — synthesize with local F5-TTS or Gemini Cloud'
                            : `Export ${project.title} as WAV`
                        }
                        onClick={() => handleQuickExport(project, 'wav')}
                        aria-label={`Export ${project.title} as WAV`}
                        className={`min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-mono font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                          preferredFormat === 'wav'
                            ? 'bg-slate-900 text-white hover:bg-slate-800'
                            : 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>WAV</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickSrtExport(project)}
                        aria-label={`Export ${project.title} subtitles as SRT`}
                        className="min-h-[36px] px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-mono font-medium text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <FileText className="w-3 h-3" aria-hidden="true" />
                        <span>SRT</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateProject(project)}
                        aria-label={`Duplicate ${project.title}`}
                        title="Duplicate project"
                        className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(project.id)}
                        aria-label={
                          project.favorite
                            ? `Remove ${project.title} from starred`
                            : `Star ${project.title}`
                        }
                        aria-pressed={project.favorite}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                          project.favorite
                            ? 'text-amber-600 bg-amber-50'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Star
                          className={`w-4 h-4 ${project.favorite ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (playingId === project.id) {
                                audioRef.current?.pause();
                                setPlayingId(null);
                              }
                              onDeleteProject(project.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-medium whitespace-nowrap"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2 py-1 rounded-lg border border-slate-200 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          aria-label={`Delete ${project.title}`}
                          className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
