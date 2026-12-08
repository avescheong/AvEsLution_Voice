import {
  AudioLines,
  ExternalLink,
  FolderOpen,
  Mic,
  Plus,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import type { AppTab } from '../types/audio';
import { APP_VERSION } from '../utils/appVersion';
import { formatDuration } from '../utils/projectLogic';

interface SidebarNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onGoHome?: () => void;
  projectCount: number;
  totalDurationSec: number;
  hasApiKey: boolean;
  onNewProject: () => void;
  onToggleRecorder: () => void;
  isRecorderOpen: boolean;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  description: string;
  Icon: typeof SlidersHorizontal;
}> = [
  {
    id: 'studio',
    label: 'Studio',
    description: 'Text to audio workspace',
    Icon: SlidersHorizontal,
  },
  {
    id: 'projects',
    label: 'Projects',
    description: 'Recordings & exports',
    Icon: FolderOpen,
  },
  {
    id: 'voices',
    label: 'Voices',
    description: 'English & Chinese cast',
    Icon: AudioLines,
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Theme & workspace branding',
    Icon: Settings,
  },
];

export function SidebarNav({
  activeTab,
  onSelectTab,
  onGoHome,
  projectCount,
  totalDurationSec,
  hasApiKey,
  onNewProject,
  onToggleRecorder,
  isRecorderOpen,
}: SidebarNavProps) {
  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200/90 min-h-screen sticky top-0 h-screen"
      >
        <div className="h-16 px-5 flex items-center border-b border-slate-200/80">
          <button
            type="button"
            onClick={() => (onGoHome ? onGoHome() : onSelectTab('studio'))}
            aria-label="AvESLuTion Voice Home"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left group"
          >
            <svg
              viewBox="0 0 28 28"
              fill="none"
              className="w-6 h-6 shrink-0"
              aria-hidden="true"
            >
              <rect width="28" height="28" rx="7" className="fill-slate-900" />
              <path
                d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z"
                className="fill-white"
              />
              <path
                d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z"
                className="fill-blue-400"
              />
            </svg>
            <span className="flex items-baseline gap-1.5">
              <span className="text-[16px] font-bold tracking-tight text-slate-900">
                AvESLuTion
              </span>
              <span aria-hidden="true" className="h-3.5 w-px bg-slate-200 self-center" />
              <span className="text-xs font-semibold text-blue-700 tracking-tight">
                Voice
              </span>
              <span
                className="font-mono text-[10px] font-medium text-slate-400 tracking-normal"
                title={`AvESLuTion Voice ${APP_VERSION}`}
              >
                {APP_VERSION}
              </span>
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-700/8 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </span>
                {id === 'projects' && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {projectCount}
                  </span>
                )}
                {id === 'settings' && !hasApiKey && (
                  <span
                    title="Gemini API key not configured"
                    aria-label="API key needed"
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                  />
                )}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-100">
            <a
              href="https://avescheong.github.io/GitHub_Aves_Cheong/"
              target="_blank"
              rel="noopener noreferrer"
              title="Explore more products on AvESLuTion Eco Hub"
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100/80 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              <span className="flex flex-col">
                <span className="font-semibold">AvESLuTion Eco Hub</span>
                <span className="text-[11px] text-slate-400 font-normal">
                  Explore more products
                </span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </nav>

        <div className="px-4 py-4 border-t border-slate-200/80 space-y-3">
          <button
            type="button"
            onClick={onToggleRecorder}
            aria-pressed={isRecorderOpen}
            className={`w-full min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              isRecorderOpen
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-slate-100 text-slate-800 hover:bg-slate-200/80'
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isRecorderOpen ? 'Close Recorder' : 'Record Voice'}</span>
          </button>

          <div className="pt-1 text-xs text-slate-500 flex items-center justify-between font-mono tabular-nums">
            <span>{projectCount} clips</span>
            <span>{formatDuration(totalDurationSec)} total</span>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/90 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => (onGoHome ? onGoHome() : onSelectTab('studio'))}
          aria-label="AvESLuTion Voice Home"
          className="flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <svg
            viewBox="0 0 28 28"
            fill="none"
            className="w-5 h-5 shrink-0"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="7" className="fill-slate-900" />
            <path
              d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z"
              className="fill-white"
            />
            <path
              d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z"
              className="fill-blue-400"
            />
          </svg>
          <span className="flex items-baseline gap-1.5">
            <span className="text-[15px] font-bold tracking-tight text-slate-900">
              AvESLuTion
            </span>
            <span aria-hidden="true" className="h-3 w-px bg-slate-200 self-center" />
            <span className="text-xs font-semibold text-blue-700 tracking-tight">
              Voice
            </span>
            <span
              className="font-mono text-[10px] font-medium text-slate-400 tracking-normal"
              title={`AvESLuTion Voice ${APP_VERSION}`}
            >
              {APP_VERSION}
            </span>
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {activeTab === 'studio' && (
            <button
              type="button"
              onClick={onNewProject}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New</span>
            </button>
          )}
          {activeTab === 'projects' ? (
            <button
              type="button"
              onClick={onNewProject}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Audio</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleRecorder}
              aria-pressed={isRecorderOpen}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                isRecorderOpen
                  ? 'bg-red-50 text-red-700 border border-red-200'
                  : 'bg-slate-100 text-slate-800'
              }`}
            >
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isRecorderOpen ? 'Close' : 'Record'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (60px -> 52+60 = 112px = 13.2% of 844px viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-white/95 backdrop-blur-md border-t border-slate-200/90 grid grid-cols-4"
      >
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                isActive ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-medium leading-none">
                {id === 'projects' ? `${label} (${projectCount})` : label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
