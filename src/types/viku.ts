export type VikuPhase = 'idle' | 'wake' | 'listening' | 'thinking' | 'acting' | 'speaking' | 'error';

export type AppId =
  | 'youtube'
  | 'whatsapp'
  | 'instagram'
  | 'spotify'
  | 'maps'
  | 'camera'
  | 'phone'
  | 'clock'
  | 'settings'
  | 'chrome'
  | 'calculator'
  | 'notes'
  | 'gmail'
  | 'calendar'
  | 'files'
  | 'playstore';

export interface AndroidAppMeta {
  id: AppId;
  name: string;
  packageName: string;
  webUrl: string;
  accent: string;
  shortLabel: string;
  category: 'Media' | 'Social' | 'Tools' | 'System';
}

export type SettingKey =
  | 'wifi'
  | 'bluetooth'
  | 'torch'
  | 'dnd'
  | 'airplane'
  | 'ringer'
  | 'hotspot'
  | 'location'
  | 'saver';

export interface DeviceState {
  wifi: boolean;
  bluetooth: boolean;
  torch: boolean;
  dnd: boolean;
  airplane: boolean;
  ringer: boolean;
  hotspot: boolean;
  location: boolean;
  saver: boolean;
  volume: number;
  brightness: number;
  battery: number;
  activeApp: AppId | null;
  nowPlaying: {
    title: string;
    artist: string;
    isPlaying: boolean;
  } | null;
}

export interface VikuTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  createdAt: number;
}

export interface VikuAlarm {
  id: string;
  time: string;
  label: string;
  enabled: boolean;
}

export interface VikuNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
}

export interface VikuActionCall {
  name:
    | 'open_app'
    | 'toggle_setting'
    | 'adjust_level'
    | 'set_timer'
    | 'set_alarm'
    | 'send_message'
    | 'make_call'
    | 'play_music'
    | 'take_note'
    | 'search_web'
    | 'get_device_status'
    | 'none';
  args: Record<string, unknown>;
  launchUrl?: string;
  launchLabel?: string;
  summary: string;
}

export interface ConversationEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  actions?: VikuActionCall[];
  source?: 'voice' | 'text' | 'quick';
  error?: boolean;
}

export interface VikuNotificationItem {
  id: string;
  title: string;
  body: string;
  timestamp: number;
  actionLabel?: string;
  launchUrl?: string;
  appId?: AppId;
}

export interface VikuContact {
  id: string;
  name: string;
  phone: string;
}

export interface VikuApiResponse {
  reply: string;
  actions: VikuActionCall[];
  speakText: string;
}

export type VikuVoiceId = 'Zephyr' | 'Kore' | 'Puck' | 'Charon';

export type WorkspaceTab = 'assistant' | 'controls' | 'history';
export type IslandMode = 'compact' | 'listening' | 'thinking' | 'speaking' | 'action' | 'timer' | 'music' | 'notification';
