import React from 'react';
import {
  Check,
  ExternalLink,
  Music2,
  Pause,
  Play,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import {
  DeviceState,
  IslandMode,
  VikuActionCall,
  VikuNotificationItem,
  VikuPhase,
  VikuTimer,
} from '../types/viku';

interface DynamicIslandProps {
  phase: VikuPhase;
  mode: IslandMode;
  audioLevel: number;
  transcript: string;
  reply: string;
  lastAction: VikuActionCall | null;
  activeTimer: VikuTimer | null;
  nowPlaying: DeviceState['nowPlaying'];
  latestNotification: VikuNotificationItem | null;
  onTapIsland: () => void;
  onToggleTimer?: () => void;
  onDismissTimer?: () => void;
  onToggleMusic?: () => void;
  onNextTrack?: () => void;
  onDismissNotification?: () => void;
  compact?: boolean;
}

function formatSeconds(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const DynamicIsland: React.FC<DynamicIslandProps> = ({
  phase,
  mode,
  audioLevel,
  transcript,
  reply,
  lastAction,
  activeTimer,
  nowPlaying,
  latestNotification,
  onTapIsland,
  onToggleTimer,
  onDismissTimer,
  onToggleMusic,
  onNextTrack,
  onDismissNotification,
  compact = false,
}) => {
  const isAuroraActive =
    phase === 'wake' ||
    phase === 'listening' ||
    phase === 'thinking' ||
    phase === 'speaking' ||
    phase === 'acting';

  const waveBars = [0.45, 0.82, 1, 0.72, 0.55];

  const isExpanded =
    mode === 'listening' ||
    mode === 'thinking' ||
    mode === 'speaking' ||
    mode === 'action' ||
    mode === 'notification';

  const widthClass = isExpanded
    ? compact
      ? 'w-[calc(100%-24px)] max-w-[332px]'
      : 'w-[calc(100%-20px)] max-w-[348px]'
    : mode === 'timer' || mode === 'music'
    ? 'w-[228px]'
    : 'w-[132px]';

  const radiusClass = isExpanded ? 'rounded-[26px]' : 'rounded-full';

  return (
    <div className="relative flex justify-center w-full pointer-events-none select-none z-30">
      <div
        className={`relative pointer-events-auto viku-spring ${widthClass}`}
      >
        {/* Animated Siri-style aurora rim behind the Dynamic Island */}
        <div
          className={`absolute -inset-[2px] ${radiusClass} viku-island-ring transition-opacity duration-300 ${
            isAuroraActive ? 'opacity-90' : mode === 'notification' ? 'opacity-50' : 'opacity-0'
          }`}
          style={{ filter: isAuroraActive ? 'blur(4px)' : 'blur(2px)' }}
        />

        {/* Core obsidian pill */}
        <div
          onClick={onTapIsland}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTapIsland();
            }
          }}
          aria-label="Viku Dynamic Island"
          className={`relative overflow-hidden bg-[#040508] text-white shadow-[0_14px_40px_rgba(0,0,0,0.72)] border border-white/[0.1] ${radiusClass} transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer ${
            isExpanded ? 'px-4 py-3.5' : 'px-3 py-2'
          }`}
        >
          {/* Compact idle state */}
          {mode === 'compact' && (
            <div className="flex items-center justify-between gap-3 h-[20px]">
              <span className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-blue-500 via-violet-500 to-rose-400 p-[1.5px]">
                  <span className="h-full w-full rounded-full bg-[#040508]" />
                </span>
                <span className="text-[11px] font-medium tracking-tight text-white/90 truncate">
                  Viku
                </span>
              </span>
              {/* Camera punch-hole lens */}
              <span className="h-3 w-3 rounded-full bg-[#11131A] border border-white/[0.08] shrink-0" />
            </div>
          )}

          {/* Active live timer pill */}
          {mode === 'timer' && activeTimer && (
            <div className="flex items-center justify-between gap-2 h-[22px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Timer className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span className="text-[11px] text-white/80 truncate">{activeTimer.label}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono-num text-[12px] font-medium text-amber-300">
                  {formatSeconds(activeTimer.remainingSeconds)}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTimer?.();
                  }}
                  aria-label="Toggle timer"
                  className="p-0.5 text-white/70 hover:text-white"
                >
                  {activeTimer.isRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismissTimer?.();
                  }}
                  aria-label="Dismiss timer"
                  className="p-0.5 text-white/50 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Live music pill */}
          {mode === 'music' && nowPlaying && (
            <div className="flex items-center justify-between gap-2 h-[22px]">
              <div className="flex items-center gap-2 min-w-0">
                <Music2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-[11px] font-medium text-white truncate">
                  {nowPlaying.title}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex items-end gap-[2px] h-3">
                  {[0.6, 1, 0.5, 0.85].map((scale, idx) => (
                    <span
                      key={idx}
                      className="w-[2px] rounded-full bg-emerald-400 origin-bottom"
                      style={{
                        height: `${Math.round(scale * 12)}px`,
                        animation: nowPlaying.isPlaying
                          ? `viku-wave-bar ${0.55 + idx * 0.14}s ease-in-out infinite`
                          : 'none',
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMusic?.();
                  }}
                  aria-label="Play or pause music"
                  className="p-0.5 text-white/80 hover:text-white cursor-pointer"
                >
                  {nowPlaying.isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNextTrack?.();
                  }}
                  aria-label="Next track"
                  className="p-0.5 text-white/60 hover:text-white cursor-pointer"
                >
                  <SkipForward className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Listening state */}
          {mode === 'listening' && (
            <div className="flex items-center gap-3 min-h-[42px]">
              <div className="flex items-center justify-center gap-[3px] h-7 w-9 shrink-0">
                {waveBars.map((base, idx) => {
                  const amp = Math.max(0.28, Math.min(1, audioLevel * 1.45 * base + 0.25));
                  return (
                    <span
                      key={idx}
                      className="w-[3px] rounded-full transition-transform duration-100"
                      style={{
                        height: '24px',
                        transform: `scaleY(${amp})`,
                        background:
                          idx % 2 === 0
                            ? 'linear-gradient(180deg,#60A5FA,#A78BFA)'
                            : 'linear-gradient(180deg,#F472B6,#FB923C)',
                      }}
                    />
                  );
                })}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-sky-300">Listening</p>
                <p className="text-[13px] text-white/95 truncate">
                  {transcript || 'Say "YouTube open kr"...'}
                </p>
              </div>
            </div>
          )}

          {/* Thinking state */}
          {mode === 'thinking' && (
            <div className="relative overflow-hidden viku-shimmer flex items-center gap-3 min-h-[42px]">
              <span className="h-5 w-5 rounded-full border-2 border-violet-400 border-t-transparent animate-spin shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-violet-300">Thinking</p>
                <p className="text-[13px] text-white/90 truncate">{transcript || 'Understanding command'}</p>
              </div>
            </div>
          )}

          {/* Speaking / reply state */}
          {mode === 'speaking' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-[2px] h-5 shrink-0">
                  {waveBars.slice(0, 4).map((base, idx) => (
                    <span
                      key={idx}
                      className="w-[3px] rounded-full origin-center bg-gradient-to-b from-sky-400 via-violet-400 to-rose-400"
                      style={{
                        height: `${Math.round(base * 18)}px`,
                        animation: `viku-wave-bar ${0.48 + idx * 0.12}s ease-in-out infinite`,
                      }}
                    />
                  ))}
                </div>
                <p className="text-[12px] font-medium text-white/95 leading-snug line-clamp-2">
                  {reply}
                </p>
              </div>
              {lastAction?.launchUrl && (
                <a
                  href={lastAction.launchUrl}
                  target={lastAction.launchUrl.startsWith('tel:') || lastAction.launchUrl.startsWith('sms:') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-300 hover:text-sky-200"
                >
                  <span>{lastAction.launchLabel || 'Open app'}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Executed action state */}
          {mode === 'action' && lastAction && (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Check className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-white truncate">{lastAction.summary}</p>
                  {reply && <p className="text-[11px] text-white/65 truncate">{reply}</p>}
                </div>
              </div>
              {lastAction.launchUrl && (
                <a
                  href={lastAction.launchUrl}
                  target={lastAction.launchUrl.startsWith('tel:') || lastAction.launchUrl.startsWith('sms:') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                >
                  <span>Open</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {/* Incoming notification state */}
          {mode === 'notification' && latestNotification && (
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-white truncate">
                  {latestNotification.title}
                </p>
                <p className="text-[11px] text-white/75 line-clamp-2 mt-0.5">
                  {latestNotification.body}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismissNotification?.();
                }}
                aria-label="Dismiss notification"
                className="p-1 text-white/50 hover:text-white shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
