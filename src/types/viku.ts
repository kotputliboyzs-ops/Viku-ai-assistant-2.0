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

export interface PrivateNoteItem {
  id: string;
  title: string;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: number;
}

export interface TaskItem {
  id: string;
  title: string;
  due?: string;
  priority: 'low' | 'medium' | 'high';
  done: boolean;
  createdAt: number;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  kind: 'event' | 'birthday' | 'reminder';
  notes?: string;
}

export interface ExpenseItem {
  id: string;
  label: string;
  amount: number;
  currency: string;
  category: 'Food' | 'Travel' | 'Bills' | 'Shopping' | 'Health' | 'Other';
  date: string;
}

export interface SmartDevice {
  id: string;
  name: string;
  room: string;
  type: 'light' | 'ac' | 'fan' | 'plug' | 'lock';
  on: boolean;
  value?: number;
}

export interface CustomRoutine {
  id: string;
  name: string;
  triggerPhrase: string;
  steps: string[];
  schedule?: string;
  enabled: boolean;
}

export interface MemoryItem {
  id: string;
  key: string;
  value: string;
  updatedAt: number;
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
    | 'add_task'
    | 'add_event'
    | 'add_expense'
    | 'search_web'
    | 'get_device_status'
    | 'none';
  args: Record<string, unknown>;
  launchUrl?: string;
  launchLabel?: string;
  summary: string;
  sensitive?: boolean;
}

export interface ConversationEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  actions?: VikuActionCall[];
  source?: 'voice' | 'text' | 'quick' | 'routine';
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
  emergency?: boolean;
}

export interface VikuApiResponse {
  reply: string;
  actions: VikuActionCall[];
  speakText: string;
}

export type VikuVoiceId = 'Zephyr' | 'Kore' | 'Puck' | 'Charon';
export type AssistantPersonality = 'Friendly' | 'Professional' | 'Playful' | 'Concise';
export type ThemeMode = 'dark' | 'light';
export type ConversationMode = 'voice' | 'chat';

export type WorkspaceTab = 'assistant' | 'planner' | 'studio' | 'controls' | 'history';
export type IslandMode =
  | 'compact'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'action'
  | 'timer'
  | 'music'
  | 'notification';

export interface PrivacyPrefs {
  confirmSensitiveActions: boolean;
  saveHistory: boolean;
  allowMemory: boolean;
}
