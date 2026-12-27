export interface VikuAndroidBridge {
  openApp: (appId: string, fallbackUrl: string) => boolean;
  makeCall: (phone: string) => boolean;
  findContact?: (name: string) => string;
  openUrl: (url: string) => boolean;
  setTorch: (enabled: boolean) => boolean;
  setVolume: (percent: number) => void;
  setBrightness?: (percent: number) => void;
  setAlarm: (hour: number, minute: number, label: string) => void;
  getBatteryPercent?: () => number;
  showIsland: (mode: string, text: string) => void;
  speak?: (text: string) => void;
  stopSpeaking?: () => void;
  setVoicePersona?: (voiceId: string, language: string) => void;
  openVoiceSettings?: () => void;
  startManualListen?: () => void;
  stopListening?: () => void;
  setWakeWordEnabled?: (enabled: boolean) => void;
  syncContacts?: (contactsJson: string) => void;
  startBackgroundService: () => void;
}

export interface NativeSpeechEvent {
  type: 'state' | 'wake' | 'partial' | 'command' | 'error' | 'rms' | 'speak_done';
  value?: string;
  level?: number;
}

export function getNativeBridge(): VikuAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { VikuAndroid?: VikuAndroidBridge };
  return w.VikuAndroid || null;
}

export function isAndroidApk(): boolean {
  return Boolean(getNativeBridge());
}

export function autoLaunchUrl(url?: string) {
  if (!url) return;
  const bridge = getNativeBridge();
  if (bridge) {
    bridge.openUrl(url);
    return;
  }
  if (url.startsWith('tel:') || url.startsWith('sms:') || url.startsWith('mailto:')) {
    window.location.assign(url);
  }
}
