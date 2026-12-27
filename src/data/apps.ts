import { AndroidAppMeta, DeviceState } from '../types/viku';

export const ANDROID_APPS: AndroidAppMeta[] = [
  { id: 'youtube', name: 'YouTube', packageName: 'com.google.android.youtube', webUrl: 'https://www.youtube.com', accent: '#EF4444', shortLabel: 'YT', category: 'Media' },
  { id: 'whatsapp', name: 'WhatsApp', packageName: 'com.whatsapp', webUrl: 'https://wa.me/', accent: '#22C55E', shortLabel: 'WA', category: 'Social' },
  { id: 'instagram', name: 'Instagram', packageName: 'com.instagram.android', webUrl: 'https://www.instagram.com', accent: '#E1306C', shortLabel: 'IG', category: 'Social' },
  { id: 'spotify', name: 'Spotify', packageName: 'com.spotify.music', webUrl: 'https://open.spotify.com', accent: '#1DB954', shortLabel: 'SP', category: 'Media' },
  { id: 'maps', name: 'Maps', packageName: 'com.google.android.apps.maps', webUrl: 'https://maps.google.com', accent: '#3B82F6', shortLabel: 'MP', category: 'Tools' },
  { id: 'camera', name: 'Camera', packageName: 'com.android.camera2', webUrl: '', accent: '#64748B', shortLabel: 'CM', category: 'System' },
  { id: 'phone', name: 'Phone', packageName: 'com.android.dialer', webUrl: 'tel:', accent: '#10B981', shortLabel: 'PH', category: 'System' },
  { id: 'clock', name: 'Clock', packageName: 'com.google.android.deskclock', webUrl: '', accent: '#8B5CF6', shortLabel: 'CL', category: 'Tools' },
  { id: 'settings', name: 'Settings', packageName: 'com.android.settings', webUrl: '', accent: '#94A3B8', shortLabel: 'ST', category: 'System' },
  { id: 'chrome', name: 'Chrome', packageName: 'com.android.chrome', webUrl: 'https://www.google.com', accent: '#F59E0B', shortLabel: 'CH', category: 'Tools' },
  { id: 'calculator', name: 'Calculator', packageName: 'com.google.android.calculator', webUrl: '', accent: '#06B6D4', shortLabel: 'CA', category: 'Tools' },
  { id: 'notes', name: 'Notes', packageName: 'com.viku.notes', webUrl: '', accent: '#FBBF24', shortLabel: 'NT', category: 'Tools' },
  { id: 'gmail', name: 'Gmail', packageName: 'com.google.android.gm', webUrl: 'https://mail.google.com', accent: '#EA4335', shortLabel: 'GM', category: 'Social' },
  { id: 'calendar', name: 'Calendar', packageName: 'com.google.android.calendar', webUrl: 'https://calendar.google.com', accent: '#60A5FA', shortLabel: 'CR', category: 'Tools' },
  { id: 'files', name: 'Files', packageName: 'com.google.android.apps.nbu.files', webUrl: '', accent: '#38BDF8', shortLabel: 'FL', category: 'System' },
  { id: 'playstore', name: 'Play Store', packageName: 'com.android.vending', webUrl: 'https://play.google.com/store', accent: '#14B8A6', shortLabel: 'PS', category: 'System' },
];

export const APP_MAP = Object.fromEntries(ANDROID_APPS.map((a) => [a.id, a])) as Record<string, AndroidAppMeta>;

export const INITIAL_DEVICE_STATE: DeviceState = {
  wifi: true,
  bluetooth: false,
  torch: false,
  dnd: false,
  airplane: false,
  ringer: true,
  hotspot: false,
  location: true,
  saver: false,
  volume: 72,
  brightness: 78,
  battery: 84,
  activeApp: null,
  nowPlaying: null,
};

export const QUICK_COMMANDS: Array<{ label: string; command: string; hint: string }> = [
  { label: 'Song chala', command: 'Hey Viku song chala', hint: 'Play music' },
  { label: 'YouTube open kr', command: 'Hey Viku YouTube open kr', hint: 'Open app' },
  { label: 'Torch on karo', command: 'Hey Viku torch on karo', hint: 'Flashlight' },
  { label: '5 min timer', command: 'Hey Viku 5 minute ka timer laga do', hint: 'Live Island' },
  { label: 'Instagram open', command: 'Hey Viku Instagram open kr', hint: 'Social app' },
  { label: 'Brightness 40%', command: 'Hey Viku brightness 40 percent kar do', hint: 'Display' },
  { label: 'Subah 7 baje alarm', command: 'Hey Viku subah 7 baje ka alarm laga do', hint: 'Alarm' },
  { label: 'WhatsApp open kr', command: 'Hey Viku WhatsApp open kr', hint: 'Chat app' },
];
