import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Bluetooth,
  Calculator,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flashlight,
  Folder,
  Globe,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  Moon,
  Music,
  Phone,
  Play,
  Settings,
  ShoppingBag,
  Signal,
  StickyNote,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Youtube,
  Plane,
} from 'lucide-react';
import { ANDROID_APPS, APP_MAP } from '../data/apps';
import {
  AppId,
  DeviceState,
  IslandMode,
  SettingKey,
  VikuActionCall,
  VikuNotificationItem,
  VikuPhase,
  VikuTimer,
} from '../types/viku';
import { DynamicIsland } from './DynamicIsland';

interface PhoneStageProps {
  phase: VikuPhase;
  islandMode: IslandMode;
  audioLevel: number;
  transcript: string;
  reply: string;
  lastAction: VikuActionCall | null;
  device: DeviceState;
  activeTimer: VikuTimer | null;
  notifications: VikuNotificationItem[];
  wakeWordEnabled: boolean;
  onTapIsland: () => void;
  onToggleSetting: (key: SettingKey) => void;
  onOpenApp: (appId: AppId) => void;
  onCloseApp: () => void;
  onToggleTimer: () => void;
  onDismissTimer: () => void;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onClearNotification: (id: string) => void;
}

const APP_ICONS: Record<AppId, React.ComponentType<{ className?: string }>> = {
  youtube: Youtube,
  whatsapp: MessageCircle,
  instagram: Instagram,
  spotify: Music,
  maps: MapPin,
  camera: Camera,
  phone: Phone,
  clock: Clock,
  settings: Settings,
  chrome: Globe,
  calculator: Calculator,
  notes: StickyNote,
  gmail: Mail,
  calendar: Calendar,
  files: Folder,
  playstore: ShoppingBag,
};

export const PhoneStage: React.FC<PhoneStageProps> = ({
  phase,
  islandMode,
  audioLevel,
  transcript,
  reply,
  lastAction,
  device,
  activeTimer,
  notifications,
  wakeWordEnabled,
  onTapIsland,
  onToggleSetting,
  onOpenApp,
  onCloseApp,
  onToggleTimer,
  onDismissTimer,
  onToggleMusic,
  onNextTrack,
  onClearNotification,
}) => {
  const [shadeOpen, setShadeOpen] = useState(false);
  const [timeStr, setTimeStr] = useState('09:41');
  const [dateStr, setDateStr] = useState('Saturday, Dec 26');
  const [wallFailed, setWallFailed] = useState(false);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      );
      setDateStr(
        now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
      );
    };
    tick();
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, []);

  const isEdgeGlowActive =
    phase === 'wake' ||
    phase === 'listening' ||
    phase === 'thinking' ||
    phase === 'speaking' ||
    phase === 'acting';

  const activeAppMeta = device.activeApp ? APP_MAP[device.activeApp] : null;
  const ActiveAppIcon = device.activeApp ? APP_ICONS[device.activeApp] : null;

  const brightnessDim = Math.max(0, Math.min(0.62, (100 - device.brightness) / 140));

  const quickTiles: Array<{
    key: SettingKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'wifi', label: 'Wi-Fi', icon: Wifi },
    { key: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
    { key: 'torch', label: 'Torch', icon: Flashlight },
    { key: 'dnd', label: 'DND', icon: Moon },
    { key: 'airplane', label: 'Airplane', icon: Plane },
    { key: 'ringer', label: 'Sound', icon: device.ringer ? Volume2 : VolumeX },
  ];

  return (
    <div className="relative mx-auto w-full max-w-[376px] select-none">
      {/* Subtle ambient glow outside phone frame when Viku activates */}
      <div
        className={`pointer-events-none absolute -inset-3 rounded-[58px] viku-aurora-border transition-opacity duration-500 ${
          isEdgeGlowActive ? 'opacity-45' : 'opacity-0'
        }`}
      />

      {/* Android titanium bezel */}
      <div className="relative rounded-[48px] bg-[#0B0D13] p-[9px] shadow-[0_32px_90px_rgba(0,0,0,0.85)] border border-white/[0.1]">
        {/* Phone Display */}
        <div className="relative h-[740px] w-full overflow-hidden rounded-[40px] bg-[#06070B]">
          {/* Wallpaper with zero-broken-image CSS fallback */}
          {!wallFailed ? (
            <img
              src="/src/assets/images/viku_phone_wallpaper_1798357230320.jpg"
              alt="Android OLED wallpaper"
              referrerPolicy="no-referrer"
              onError={() => setWallFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,#1e1b4b_0%,#090a12_55%,#06070B_100%)]" />
          )}

          {/* Brightness dimming scrim */}
          <div
            className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-300 z-[2]"
            style={{ opacity: brightnessDim }}
          />

          {/* Torch flashlight beam overlay */}
          {device.torch && (
            <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 h-64 w-64 rounded-full bg-amber-100/20 blur-3xl z-[3]" />
          )}

          {/* Full-screen Siri edge glow inside display */}
          <div
            className={`pointer-events-none absolute inset-0 rounded-[40px] transition-opacity duration-400 z-[18] ${
              isEdgeGlowActive ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              boxShadow:
                'inset 0 0 0 2.5px rgba(167,139,250,0.75), inset 0 0 38px rgba(96,165,250,0.42), inset 0 0 70px rgba(244,114,182,0.22)',
            }}
          />

          {/* Status Bar */}
          <div className="relative z-20 flex items-center justify-between px-6 pt-3.5 text-[11px] font-medium text-white/90">
            <span className="font-mono-num">{timeStr}</span>
            <div className="flex items-center gap-1.5">
              {device.airplane ? (
                <Plane className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <>
                  {device.wifi && <Wifi className="h-3.5 w-3.5" />}
                  <Signal className="h-3.5 w-3.5" />
                </>
              )}
              <span className="inline-flex items-center gap-0.5 font-mono-num">
                <BatteryCharging className="h-3.5 w-3.5 text-emerald-300" />
                {device.battery}%
              </span>
            </div>
          </div>

          {/* Live Dynamic Island */}
          <div className="relative z-30 mt-2">
            <DynamicIsland
              phase={phase}
              mode={islandMode}
              audioLevel={audioLevel}
              transcript={transcript}
              reply={reply}
              lastAction={lastAction}
              activeTimer={activeTimer}
              nowPlaying={device.nowPlaying}
              latestNotification={notifications[0] || null}
              onTapIsland={onTapIsland}
              onToggleTimer={onToggleTimer}
              onDismissTimer={onDismissTimer}
              onToggleMusic={onToggleMusic}
              onNextTrack={onNextTrack}
              onDismissNotification={() => {
                if (notifications[0]) onClearNotification(notifications[0].id);
              }}
            />
          </div>

          {/* Main phone screen body */}
          <div className="relative z-10 flex h-[calc(100%-86px)] flex-col justify-between px-5 pb-6 pt-6">
            {/* Clock & Viku summary */}
            <div>
              <div className="text-center mt-2">
                <p className="text-[12px] text-white/65 tracking-wide">{dateStr}</p>
                <h2 className="font-display text-[56px] leading-none font-semibold tracking-tight text-white/95 font-mono-num mt-1">
                  {timeStr}
                </h2>
              </div>

              {/* Persistent Notification Preview Card (Android background mode) */}
              <button
                type="button"
                onClick={() => setShadeOpen(true)}
                className="mt-6 w-full text-left rounded-2xl bg-white/[0.08] backdrop-blur-xl border border-white/[0.1] px-3.5 py-3 hover:bg-white/[0.12] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-blue-500 via-violet-500 to-rose-400">
                      <Mic className="h-3 w-3 text-white" />
                    </span>
                    <span className="text-[12px] font-medium text-white truncate">
                      {wakeWordEnabled ? 'Viku running in background' : 'Viku ready'}
                    </span>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-white/50 shrink-0" />
                </div>
                <p className="mt-1 pl-8 text-[11px] text-white/65 truncate">
                  {reply || 'Say "Hey Viku" to open apps or control settings'}
                </p>
              </button>
            </div>

            {/* Android Apps Grid */}
            <div className="grid grid-cols-4 gap-x-3 gap-y-4">
              {ANDROID_APPS.slice(0, 12).map((app) => {
                const Icon = APP_ICONS[app.id];
                const isLaunched = device.activeApp === app.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onOpenApp(app.id)}
                    className="group flex flex-col items-center gap-1.5 focus-visible:outline-none cursor-pointer"
                  >
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-[15px] transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${
                        isLaunched ? 'ring-2 ring-white/80' : ''
                      }`}
                      style={{
                        background: `linear-gradient(145deg, ${app.accent}28, ${app.accent}12)`,
                        border: `1px solid ${app.accent}55`,
                      }}
                    >
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    <span className="text-[10px] font-medium text-white/80 truncate max-w-full">
                      {app.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom swipe bar + shade toggle */}
            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShadeOpen((s) => !s)}
                className="inline-flex items-center gap-1 text-[11px] text-white/55 hover:text-white/90 transition-colors cursor-pointer"
              >
                <Bell className="h-3 w-3" />
                <span>{shadeOpen ? 'Hide Notifications' : 'Notification Shade'}</span>
              </button>
              <div className="h-1 w-28 rounded-full bg-white/35" />
            </div>
          </div>

          {/* Active Launched App Overlay */}
          {activeAppMeta && ActiveAppIcon && (
            <div className="absolute inset-0 z-25 bg-[#090B11]/96 backdrop-blur-2xl flex flex-col justify-between p-6 pt-24 animate-in fade-in duration-200">
              <div className="flex flex-col items-center text-center mt-12">
                <div
                  className="flex h-20 w-20 items-center justify-center rounded-[24px] shadow-2xl"
                  style={{
                    background: `linear-gradient(145deg, ${activeAppMeta.accent}, ${activeAppMeta.accent}99)`,
                  }}
                >
                  <ActiveAppIcon className="h-10 w-10 text-white" />
                </div>
                <h3 className="mt-5 font-display text-2xl font-semibold text-white">
                  {activeAppMeta.name}
                </h3>
                <p className="mt-1.5 text-xs text-white/55">
                  {activeAppMeta.packageName}
                </p>
                {lastAction?.args?.query ? (
                  <p className="mt-4 rounded-xl bg-white/[0.06] px-4 py-2 text-xs text-white/85">
                    Searching &ldquo;{String(lastAction.args.query)}&rdquo;
                  </p>
                ) : null}

                {activeAppMeta.webUrl && (
                  <a
                    href={lastAction?.launchUrl || activeAppMeta.webUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#06070B] hover:bg-white/90 transition-colors"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Open Real {activeAppMeta.name}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={onCloseApp}
                className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Return to Home</span>
              </button>
            </div>
          )}

          {/* Pull-Down Android Notification Shade */}
          {shadeOpen && (
            <div className="absolute inset-0 z-40 bg-[#08090F]/95 backdrop-blur-2xl flex flex-col p-5 pt-14 text-white">
              <div className="flex items-center justify-between mb-4">
                <span className="font-display text-sm font-semibold">Notifications</span>
                <button
                  type="button"
                  onClick={() => setShadeOpen(false)}
                  aria-label="Close notification shade"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
              </div>

              {/* Quick toggles */}
              <div className="grid grid-cols-3 gap-2.5 mb-5">
                {quickTiles.map((tile) => {
                  const Icon = tile.icon;
                  const on = device[tile.key];
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      onClick={() => onToggleSetting(tile.key)}
                      className={`flex flex-col items-start gap-1.5 rounded-2xl p-3 text-left transition-colors cursor-pointer ${
                        on
                          ? 'bg-sky-500/25 border border-sky-400/50 text-white'
                          : 'bg-white/[0.06] border border-white/[0.08] text-white/65 hover:bg-white/[0.1]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-[11px] font-medium">{tile.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Ongoing Background Notification */}
              <div className="rounded-2xl bg-white/[0.08] border border-white/[0.1] p-3.5 mb-3">
                <div className="flex items-center justify-between text-[11px] text-sky-300">
                  <span>Viku Background Service</span>
                  <span>{wakeWordEnabled ? 'Active' : 'Standby'}</span>
                </div>
                <p className="mt-1 text-xs text-white/90">
                  {wakeWordEnabled
                    ? 'Listening for "Hey Viku" in the background'
                    : 'Tap the Viku orb or enable Wake Word'}
                </p>
              </div>

              {/* Recent notifications list */}
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {notifications.length === 0 ? (
                  <p className="text-center text-xs text-white/40 mt-6">
                    No new alerts yet. Give Viku a command.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-2xl bg-white/[0.05] border border-white/[0.08] p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{n.title}</p>
                        <p className="text-[11px] text-white/65 mt-0.5">{n.body}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onClearNotification(n.id)}
                        className="text-white/40 hover:text-white p-1 cursor-pointer"
                        aria-label="Clear alert"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
