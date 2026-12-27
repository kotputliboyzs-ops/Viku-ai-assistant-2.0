export interface VikuAndroidBridge {
  openApp: (appId: string, fallbackUrl: string) => boolean;
  makeCall: (phone: string) => boolean;
  openUrl: (url: string) => boolean;
  setTorch: (enabled: boolean) => boolean;
  setVolume: (percent: number) => void;
  setAlarm: (hour: number, minute: number, label: string) => void;
  showIsland: (mode: string, text: string) => void;
  speak?: (text: string) => void;
  startBackgroundService: () => void;
}

export function getNativeBridge(): VikuAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { VikuAndroid?: VikuAndroidBridge };
  return w.VikuAndroid || null;
}

export function autoLaunchUrl(url?: string) {
  if (!url) return;
  const bridge = getNativeBridge();
  if (bridge) {
    bridge.openUrl(url);
    return;
  }
  // Direct auto-dial / SMS on Android browsers without extra tap
  if (url.startsWith('tel:') || url.startsWith('sms:') || url.startsWith('mailto:')) {
    window.location.assign(url);
  }
}
