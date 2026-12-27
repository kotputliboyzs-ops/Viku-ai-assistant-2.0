import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ExternalLink,
  History,
  Mic,
  MicOff,
  Send,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ControlsPanel } from './components/ControlsPanel';
import { DynamicIsland } from './components/DynamicIsland';
import { HistoryPanel } from './components/HistoryPanel';
import { PhoneStage } from './components/PhoneStage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { VikuOrb } from './components/VikuOrb';
import { APP_MAP, INITIAL_DEVICE_STATE, QUICK_COMMANDS } from './data/apps';
import { useAudioLevel } from './hooks/useAudioLevel';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useVikuSpeech } from './hooks/useVikuSpeech';
import {
  AppId,
  ConversationEntry,
  DeviceState,
  IslandMode,
  SettingKey,
  VikuActionCall,
  VikuAlarm,
  VikuApiResponse,
  VikuContact,
  VikuNote,
  VikuNotificationItem,
  VikuPhase,
  VikuTimer,
  VikuVoiceId,
  WorkspaceTab,
} from './types/viku';
import { matchFastCommand } from './utils/fastCommands';
import { runLocalAssistant } from './utils/localAssistant';
import { musicEngine } from './utils/musicEngine';
import { autoLaunchUrl, getNativeBridge, isAndroidApk } from './utils/nativeBridge';

const STORAGE_KEY = 'viku_state_v3';

const VOICE_OPTIONS: Array<{ id: VikuVoiceId; label: string; sample: string }> = [
  { id: 'Zephyr', label: 'Siri Soft', sample: 'Haan, bolo! Main sun rahi hoon, kya kaam hai?' },
  { id: 'Kore', label: 'Warm Friend', sample: 'Hey! Main Viku hoon, batao aaj kya help karoon?' },
  { id: 'Puck', label: 'Casual Male', sample: 'Bolo yaar, song chalaun ya koi app kholun?' },
  { id: 'Charon', label: 'Deep Calm', sample: 'Hello, Viku ready hai. Bas command do.' },
];

interface SavedState {
  device: DeviceState;
  contacts: VikuContact[];
  history: ConversationEntry[];
  alarms: VikuAlarm[];
  notes: VikuNote[];
  language: 'Hinglish' | 'Hindi' | 'English';
  voiceReply: boolean;
  neuralVoice: boolean;
  voiceId: VikuVoiceId;
  wakeWordEnabled: boolean;
}

function loadSaved(): Partial<SavedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<SavedState>;
  } catch {
    return {};
  }
}

function playChime(type: 'wake' | 'done' | 'alarm') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (type === 'wake') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.12);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (type === 'done') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(660, now + 0.18);
      osc.frequency.setValueAtTime(880, now + 0.36);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.start(now);
      osc.stop(now + 0.74);
    }
    window.setTimeout(() => ctx.close().catch(() => {}), 820);
  } catch {
    // ignore autoplay restriction
  }
}

export default function App() {
  const initial = useMemo(() => loadSaved(), []);
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('assistant');
  const [phase, setPhase] = useState<VikuPhase>('idle');
  const [language, setLanguage] = useState<'Hinglish' | 'Hindi' | 'English'>(
    initial.language || 'Hinglish'
  );
  const [wakeWordEnabled, setWakeWordEnabled] = useState(initial.wakeWordEnabled ?? false);
  const [voiceReply, setVoiceReply] = useState(initial.voiceReply ?? true);
  // Default to warm, human Siri-like Gemini 3.8 TTS voice
  const [neuralVoice, setNeuralVoice] = useState(initial.neuralVoice ?? true);
  const [voiceId, setVoiceId] = useState<VikuVoiceId>(initial.voiceId || 'Zephyr');
  const [notifEnabled, setNotifEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [device, setDevice] = useState<DeviceState>(
    initial.device ? { ...INITIAL_DEVICE_STATE, ...initial.device, activeApp: null, nowPlaying: null } : INITIAL_DEVICE_STATE
  );
  const [contacts, setContacts] = useState<VikuContact[]>(initial.contacts || []);
  const [history, setHistory] = useState<ConversationEntry[]>(initial.history || []);
  const [timers, setTimers] = useState<VikuTimer[]>([]);
  const [alarms, setAlarms] = useState<VikuAlarm[]>(initial.alarms || []);
  const [notes, setNotes] = useState<VikuNote[]>(initial.notes || []);
  const [notifications, setNotifications] = useState<VikuNotificationItem[]>([]);

  const [inputText, setInputText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [lastAction, setLastAction] = useState<VikuActionCall | null>(null);
  const [actionBannerVisible, setActionBannerVisible] = useState(false);
  const [notifBannerVisible, setNotifBannerVisible] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const actionTimerRef = useRef<number | null>(null);
  const notifTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Persist user data locally
  useEffect(() => {
    try {
      const payload: SavedState = {
        device,
        contacts,
        history: history.slice(-60),
        alarms,
        notes,
        language,
        voiceReply,
        neuralVoice,
        voiceId,
        wakeWordEnabled,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota error
    }
  }, [device, contacts, history, alarms, notes, language, voiceReply, neuralVoice, voiceId, wakeWordEnabled]);

  // Keep music engine volume synced
  useEffect(() => {
    musicEngine.setVolume(device.volume);
  }, [device.volume]);

  // Sync saved contacts & live battery level with native Android APK
  useEffect(() => {
    const native = getNativeBridge();
    if (!native) return;
    try {
      native.syncContacts?.(JSON.stringify(contacts.map((c) => ({ name: c.name, phone: c.phone }))));
    } catch {
      // ignore
    }
  }, [contacts]);

  useEffect(() => {
    const native = getNativeBridge();
    const pct = native?.getBatteryPercent?.();
    if (typeof pct === 'number' && pct >= 0 && pct <= 100) {
      setDevice((d) => ({ ...d, battery: pct }));
    }
  }, []);

  useEffect(() => {
    getNativeBridge()?.setVoicePersona?.(voiceId, language);
  }, [voiceId, language]);

  const handleToggleMusic = useCallback(() => {
    setDevice((d) => {
      if (d.nowPlaying?.isPlaying) {
        musicEngine.pause();
        return { ...d, nowPlaying: { ...d.nowPlaying, isPlaying: false } };
      }
      const track = musicEngine.start(d.nowPlaying?.title, d.volume);
      return { ...d, nowPlaying: track };
    });
  }, []);

  const handleNextTrack = useCallback(() => {
    const track = musicEngine.next();
    setDevice((d) => ({ ...d, nowPlaying: track }));
  }, []);

  // Update Android Lock Screen / Notification MediaSession controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      ms.metadata = new MediaMetadata({
        title: device.nowPlaying?.title || (wakeWordEnabled ? 'Hey Viku active' : 'Viku Assistant'),
        artist: device.nowPlaying?.artist || 'Tap or say Hey Viku',
        album: 'Viku',
        artwork: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      });
      ms.setActionHandler('play', () => handleToggleMusic());
      ms.setActionHandler('pause', () => handleToggleMusic());
      ms.setActionHandler('nexttrack', () => handleNextTrack());
    } catch {
      // ignore unsupported MediaSession actions
    }
  }, [device.nowPlaying, handleNextTrack, handleToggleMusic, wakeWordEnabled]);

  const pushNotification = useCallback(
    async (title: string, body: string, opts?: { launchUrl?: string; appId?: AppId }) => {
      const item: VikuNotificationItem = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        timestamp: Date.now(),
        launchUrl: opts?.launchUrl,
        appId: opts?.appId,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 12));
      setNotifBannerVisible(true);
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
      notifTimerRef.current = window.setTimeout(() => setNotifBannerVisible(false), 4500);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            await reg.showNotification(title, {
              body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag: 'viku-assistant',
            });
          } else {
            new Notification(title, { body, icon: '/pwa-192x192.png' });
          }
        } catch {
          // ignore if blocked
        }
      }
    },
    []
  );

  // Live countdown timer tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setTimers((prev) => {
        if (!prev.some((t) => t.isRunning && t.remainingSeconds > 0)) return prev;
        return prev.map((t) => {
          if (!t.isRunning || t.remainingSeconds <= 0) return t;
          const next = t.remainingSeconds - 1;
          if (next === 0) {
            playChime('alarm');
            pushNotification('Timer finished', `${t.label} is complete!`);
            return { ...t, remainingSeconds: 0, isRunning: false };
          }
          return { ...t, remainingSeconds: next };
        });
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pushNotification]);

  // Keep screen awake during active wake-word session
  useEffect(() => {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };

    const requestLock = () => {
      if (wakeWordEnabled && document.visibilityState === 'visible' && nav.wakeLock) {
        nav.wakeLock
          .request('screen')
          .then((lock) => {
            wakeLockRef.current = lock;
          })
          .catch(() => {});
      }
    };

    if (wakeWordEnabled) {
      requestLock();
      document.addEventListener('visibilitychange', requestLock);
    } else if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }

    return () => {
      document.removeEventListener('visibilitychange', requestLock);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [wakeWordEnabled]);

  const stopSpeaking = useCallback(() => {
    getNativeBridge()?.stopSpeaking?.();
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speechRef = useRef<{ pauseForSpeech: (p: boolean) => void }>({
    pauseForSpeech: () => {},
  });

  const speakResponse = useCallback(
    async (text: string, overrideVoice?: VikuVoiceId) => {
      if (!voiceReply && !overrideVoice) {
        setPhase('idle');
        return;
      }
      if (!text.trim()) {
        setPhase('idle');
        return;
      }

      stopSpeaking();
      speechRef.current.pauseForSpeech(true);
      setPhase('speaking');

      const finish = () => {
        speechRef.current.pauseForSpeech(false);
        setPhase((cur) => (cur === 'speaking' ? 'idle' : cur));
      };

      const browserSpeak = () => {
        const native = getNativeBridge();
        if (native?.speak) {
          native.setVoicePersona?.(overrideVoice || voiceId, language);
          native.speak(text);
          // Exact speak_done event ends 'speaking' phase; safety cap prevents stuck UI
          window.setTimeout(finish, Math.max(2500, Math.min(9000, text.length * 95)));
          return;
        }
        if (!('speechSynthesis' in window)) {
          finish();
          return;
        }
        const utter = new SpeechSynthesisUtterance(text);
        const targetLang = language === 'Hindi' ? 'hi-IN' : language === 'English' ? 'en-US' : 'en-IN';
        utter.lang = targetLang;
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => /natural|neural|neerja|swara|samantha|google.*hindi|rishi|veena/i.test(v.name)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.toLowerCase())) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en-in'));
        if (preferred) utter.voice = preferred;
        utter.rate = 0.99;
        utter.pitch = 1.03;
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      };

      const isBundledApk = window.location.hostname === 'appassets.androidplatform.net';
      if (!isBundledApk && (neuralVoice || overrideVoice)) {
        const chosenVoice = overrideVoice || voiceId;
        const langCode = language === 'Hindi' ? 'hi-IN' : language === 'English' ? 'en-US' : 'en-IN';
        const cacheKey = `${chosenVoice}|${langCode}|${text.trim().toLowerCase()}`;

        const playDataUrl = async (dataUrl: string) => {
          const audio = new Audio(dataUrl);
          activeAudioRef.current = audio;
          audio.onended = finish;
          audio.onerror = () => {
            activeAudioRef.current = null;
            browserSpeak();
          };
          await audio.play();
        };

        const cachedUrl = ttsCacheRef.current.get(cacheKey);
        if (cachedUrl) {
          try {
            await playDataUrl(cachedUrl);
            return;
          } catch {
            // fall through to refetch/fallback
          }
        }

        try {
          const resp = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              voice: chosenVoice,
              language: langCode,
            }),
          });
          if (!resp.ok) throw new Error('TTS unavailable');
          const data = (await resp.json()) as { audioBase64?: string; mimeType?: string };
          if (!data.audioBase64) throw new Error('Empty audio');

          const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          if (text.length <= 100) {
            if (ttsCacheRef.current.size > 40) {
              const firstKey = ttsCacheRef.current.keys().next().value;
              if (firstKey) ttsCacheRef.current.delete(firstKey);
            }
            ttsCacheRef.current.set(cacheKey, dataUrl);
          }
          await playDataUrl(dataUrl);
          return;
        } catch {
          browserSpeak();
          return;
        }
      }

      browserSpeak();
    },
    [language, neuralVoice, stopSpeaking, voiceId, voiceReply]
  );

  const applyActions = useCallback(
    (actions: VikuActionCall[]) => {
      if (!actions.length) return;
      const primary = actions[0];
      const native = getNativeBridge();
      setLastAction(primary);
      setActionBannerVisible(true);
      if (actionTimerRef.current) window.clearTimeout(actionTimerRef.current);
      actionTimerRef.current = window.setTimeout(() => setActionBannerVisible(false), 6500);

      for (const act of actions) {
        switch (act.name) {
          case 'open_app': {
            const appId = String(act.args.appId || 'chrome').toLowerCase() as AppId;
            if (APP_MAP[appId]) {
              setDevice((d) => ({ ...d, activeApp: appId }));
            }
            if (native) {
              native.openApp(appId, act.launchUrl || APP_MAP[appId]?.webUrl || '');
              native.showIsland('speaking', act.summary);
            }
            pushNotification(`Opening ${act.args.appName || appId}`, act.summary, {
              launchUrl: act.launchUrl,
              appId: APP_MAP[appId] ? appId : undefined,
            });
            break;
          }
          case 'toggle_setting': {
            const key = String(act.args.setting || 'wifi') as SettingKey;
            const enabled = Boolean(act.args.enabled);
            setDevice((d) => ({ ...d, [key]: enabled }));
            if (native && key === 'torch') {
              native.setTorch(enabled);
            }
            pushNotification('Setting updated', act.summary);
            break;
          }
          case 'adjust_level': {
            const target = act.args.target === 'brightness' ? 'brightness' : 'volume';
            const value = Math.max(0, Math.min(100, Math.round(Number(act.args.value ?? 50))));
            setDevice((d) => ({ ...d, [target]: value }));
            if (native && target === 'volume') {
              native.setVolume(value);
            }
            pushNotification('Level adjusted', act.summary);
            break;
          }
          case 'set_timer': {
            const seconds = Math.max(5, Math.round(Number(act.args.seconds ?? 60)));
            const label = String(act.args.label || 'Timer');
            setTimers((prev) =>
              [
                {
                  id: `t-${Date.now()}`,
                  label,
                  totalSeconds: seconds,
                  remainingSeconds: seconds,
                  isRunning: true,
                  createdAt: Date.now(),
                },
                ...prev,
              ].slice(0, 5)
            );
            native?.showIsland('speaking', act.summary);
            pushNotification('Timer started', act.summary);
            break;
          }
          case 'set_alarm': {
            const time = String(act.args.time || '07:00');
            const label = String(act.args.label || 'Alarm');
            setAlarms((prev) => [
              { id: `a-${Date.now()}`, time, label, enabled: true },
              ...prev,
            ]);
            if (native) {
              const [hStr, mStr] = time.split(':');
              native.setAlarm(Number(hStr) || 7, Number(mStr) || 0, label);
              native.showIsland('speaking', `Alarm ${time}`);
            }
            pushNotification('Alarm set', `${time} · ${label}`);
            break;
          }
          case 'send_message': {
            autoLaunchUrl(act.launchUrl);
            pushNotification('Message ready', act.summary, { launchUrl: act.launchUrl });
            break;
          }
          case 'make_call': {
            const num = String(act.args.number || '');
            if (native && num) {
              native.makeCall(num);
              native.showIsland('speaking', act.summary);
            } else {
              autoLaunchUrl(act.launchUrl);
            }
            pushNotification('Call', act.summary, { launchUrl: act.launchUrl });
            break;
          }
          case 'play_music': {
            const action = String(act.args.action || 'play');
            const query = String(act.args.query || '');
            if (action === 'pause') {
              musicEngine.pause();
              setDevice((d) => ({
                ...d,
                nowPlaying: d.nowPlaying ? { ...d.nowPlaying, isPlaying: false } : null,
              }));
            } else if (action === 'next') {
              const track = musicEngine.next();
              setDevice((d) => ({ ...d, nowPlaying: track }));
            } else {
              const track = musicEngine.start(query || undefined, device.volume);
              setDevice((d) => ({ ...d, nowPlaying: track }));
            }
            native?.showIsland('speaking', act.summary);
            pushNotification('Music', act.summary, { launchUrl: act.launchUrl });
            break;
          }
          case 'take_note': {
            const title = String(act.args.title || 'Quick Note');
            const content = String(act.args.content || '');
            setNotes((prev) => [
              { id: `note-${Date.now()}`, title, content, createdAt: Date.now() },
              ...prev,
            ]);
            pushNotification('Note saved', title);
            break;
          }
          case 'search_web': {
            if (native && act.launchUrl) {
              native.openUrl(act.launchUrl);
            }
            pushNotification('Search ready', act.summary, { launchUrl: act.launchUrl });
            break;
          }
          default:
            break;
        }
      }
    },
    [device.volume, pushNotification]
  );

  const sendCommand = useCallback(
    async (rawText: string, source: 'voice' | 'text' | 'quick' = 'voice') => {
      const cmd = rawText.trim();
      if (!cmd) return;

      stopSpeaking();
      setToastError(null);
      setLiveTranscript(cmd);

      const userEntry: ConversationEntry = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: cmd,
        timestamp: Date.now(),
        source,
      };
      setHistory((prev) => [...prev, userEntry]);

      // 1. Inside bundled offline APK: run full Siri-style local Hinglish brain FIRST
      //    (includes real Android phonebook lookup + NO forced Google redirect!)
      if (isAndroidApk() || window.location.hostname === 'appassets.androidplatform.net') {
        const localRes = runLocalAssistant(cmd, contacts, language);
        setLastReply(localRes.reply);
        setHistory((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: localRes.reply,
            timestamp: Date.now(),
            actions: localRes.actions,
          },
        ]);
        if (localRes.actions.some((a) => a.name !== 'none')) {
          playChime('done');
          setPhase('acting');
          applyActions(localRes.actions);
        } else {
          setLastAction(localRes.actions[0] || null);
        }
        setLiveTranscript('');
        speakResponse(localRes.speakText || localRes.reply);
        return;
      }

      // 2. Web/PWA: Instant local execution (<10ms) for standard Siri device commands
      const fastResult = matchFastCommand(cmd, contacts, language);
      if (fastResult) {
        setLastReply(fastResult.reply);
        setHistory((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: fastResult.reply,
            timestamp: Date.now(),
            actions: fastResult.actions,
          },
        ]);
        playChime('done');
        setPhase('acting');
        applyActions(fastResult.actions);
        setLiveTranscript('');
        speakResponse(fastResult.speakText);
        return;
      }

      // 3. Ultra-fast single-pass Gemini call for natural / complex requests
      setPhase('thinking');
      try {
        const res = await fetch('/api/viku', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            command: cmd,
            history: history.slice(-4).map((h) => ({ role: h.role, text: h.text })),
            deviceState: {
              ...device,
              activeTimers: timers.length,
              activeAlarms: alarms.filter((a) => a.enabled).length,
            },
            contacts: contacts.map((c) => ({ name: c.name, phone: c.phone })),
            language,
          }),
        });

        const data = (await res.json()) as VikuApiResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Server error (${res.status})`);
        }

        setHistory((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply,
            timestamp: Date.now(),
            actions: data.actions,
          },
        ]);
        setLastReply(data.reply);

        if (data.actions && data.actions.length > 0) {
          playChime('done');
          setPhase('acting');
          applyActions(data.actions);
        }

        setLiveTranscript('');
        await speakResponse(data.speakText || data.reply);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Could not reach Viku server.';
        setToastError(msg);
        setPhase('error');
        setHistory((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: Date.now(),
            error: true,
          },
        ]);
        window.setTimeout(() => setPhase('idle'), 2400);
      }
    },
    [alarms, applyActions, contacts, device, history, language, speakResponse, stopSpeaking, timers.length]
  );

  const handleWakeDetected = useCallback(() => {
    playChime('wake');
    setPhase('wake');
    setLiveTranscript('Hey Viku...');
  }, []);

  const speech = useVikuSpeech({
    language,
    wakeWordEnabled,
    onCommand: (text) => sendCommand(text, 'voice'),
    onWakeDetected: handleWakeDetected,
    onSpeakDone: () => setPhase((cur) => (cur === 'speaking' ? 'idle' : cur)),
  });

  speechRef.current = { pauseForSpeech: speech.pauseForSpeech };

  const audioLevel = useAudioLevel(
    speech.isListening && (phase === 'listening' || phase === 'wake')
  );

  useEffect(() => {
    if (speech.interimText) {
      setLiveTranscript(speech.interimText);
      if (phase === 'idle' || phase === 'wake') setPhase('listening');
    }
  }, [phase, speech.interimText]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('listen') === '1') {
      playChime('wake');
      setPhase('listening');
      speech.startManualListen();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOrbTap = useCallback(() => {
    stopSpeaking();
    if (phase === 'listening') {
      speech.stopListening();
      setPhase('idle');
      return;
    }
    playChime('wake');
    setToastError(null);
    setLiveTranscript('');
    setPhase('listening');
    speech.startManualListen();
  }, [phase, speech, stopSpeaking]);

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setToastError('Notifications are not supported on this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    const ok = perm === 'granted';
    setNotifEnabled(ok);
    if (ok) {
      pushNotification('Viku active', 'Notifications enabled. Say "Hey Viku" anytime.');
    }
  };

  const activeTimer = useMemo(
    () => timers.find((t) => t.isRunning) || timers.find((t) => t.remainingSeconds > 0) || null,
    [timers]
  );

  const islandMode: IslandMode = useMemo(() => {
    if (phase === 'listening' || phase === 'wake') return 'listening';
    if (phase === 'thinking') return 'thinking';
    if (phase === 'speaking') return 'speaking';
    if (phase === 'acting' || (actionBannerVisible && lastAction)) return 'action';
    if (notifBannerVisible && notifications[0]) return 'notification';
    if (activeTimer) return 'timer';
    if (device.nowPlaying) return 'music';
    return 'compact';
  }, [
    actionBannerVisible,
    activeTimer,
    device.nowPlaying,
    lastAction,
    notifBannerVisible,
    notifications,
    phase,
  ]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const cmd = inputText;
    setInputText('');
    sendCommand(cmd, 'text');
  };

  const phaseLabel =
    phase === 'wake'
      ? 'Viku heard you'
      : phase === 'listening'
      ? 'Listening...'
      : phase === 'thinking'
      ? 'Thinking...'
      : phase === 'acting'
      ? 'Done'
      : phase === 'speaking'
      ? 'Speaking...'
      : phase === 'error'
      ? 'Try again'
      : wakeWordEnabled
      ? 'Listening for "Hey Viku"'
      : 'Tap orb or say Hey Viku';

  const isEdgeActive =
    phase === 'wake' ||
    phase === 'listening' ||
    phase === 'thinking' ||
    phase === 'speaking' ||
    phase === 'acting';

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'assistant', label: 'Assistant', icon: Mic },
    { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
    { id: 'history', label: 'History', icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#06070B] text-[#F5F7FA] relative overflow-x-hidden">
      {/* Siri-style animated rainbow screen-edge glow */}
      <div
        className={`lg:hidden pointer-events-none fixed inset-0 z-40 transition-opacity duration-300 ${
          isEdgeActive ? 'opacity-100 viku-siri-edge' : 'opacity-0'
        }`}
      />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 bg-[#06070B]/88 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('assistant');
            }}
            className="font-display text-xl font-semibold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Viku
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'text-white'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleOrbTap}
              className="ml-2 inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="h-3.5 w-3.5" />
              <span>{phase === 'listening' ? 'Stop' : 'Speak'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Live Dynamic Island */}
      <div className="lg:hidden sticky top-16 z-30 px-3 pt-2 pb-1 pointer-events-none">
        <DynamicIsland
          compact
          phase={phase}
          mode={islandMode}
          audioLevel={audioLevel}
          transcript={liveTranscript}
          reply={lastReply}
          lastAction={lastAction}
          activeTimer={activeTimer}
          nowPlaying={device.nowPlaying}
          latestNotification={notifications[0] || null}
          onTapIsland={handleOrbTap}
          onToggleTimer={() => {
            if (!activeTimer) return;
            setTimers((prev) =>
              prev.map((t) =>
                t.id === activeTimer.id ? { ...t, isRunning: !t.isRunning } : t
              )
            );
          }}
          onDismissTimer={() => {
            if (!activeTimer) return;
            setTimers((prev) => prev.filter((t) => t.id !== activeTimer.id));
          }}
          onToggleMusic={handleToggleMusic}
          onNextTrack={handleNextTrack}
          onDismissNotification={() => setNotifBannerVisible(false)}
        />
      </div>

      {/* Main Content */}
      <main id="top" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-4 lg:pt-10 pb-28 lg:pb-14">
        {!isOnline && (
          <div className="mb-6 rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-200">
            Offline mode — quick local controls still work.
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Desktop Left Column: Interactive Android Phone Stage */}
          <div className="hidden lg:block lg:col-span-5 sticky top-24">
            <PhoneStage
              phase={phase}
              islandMode={islandMode}
              audioLevel={audioLevel}
              transcript={liveTranscript}
              reply={lastReply}
              lastAction={lastAction}
              device={device}
              activeTimer={activeTimer}
              notifications={notifications}
              wakeWordEnabled={wakeWordEnabled}
              onTapIsland={handleOrbTap}
              onToggleSetting={(key) => {
                setDevice((d) => ({ ...d, [key]: !d[key] }));
                pushNotification('Setting toggled', `${key.toUpperCase()} updated`);
              }}
              onOpenApp={(appId) => {
                const app = APP_MAP[appId];
                setDevice((d) => ({ ...d, activeApp: appId }));
                setLastAction({
                  name: 'open_app',
                  args: { appId, appName: app.name },
                  launchUrl: app.webUrl || undefined,
                  launchLabel: app.webUrl ? `Open ${app.name}` : undefined,
                  summary: `Opened ${app.name}`,
                });
              }}
              onCloseApp={() => setDevice((d) => ({ ...d, activeApp: null }))}
              onToggleTimer={() => {
                if (!activeTimer) return;
                setTimers((prev) =>
                  prev.map((t) =>
                    t.id === activeTimer.id ? { ...t, isRunning: !t.isRunning } : t
                  )
                );
              }}
              onDismissTimer={() => {
                if (!activeTimer) return;
                setTimers((prev) => prev.filter((t) => t.id !== activeTimer.id));
              }}
              onToggleMusic={handleToggleMusic}
              onNextTrack={handleNextTrack}
              onClearNotification={(id) =>
                setNotifications((prev) => prev.filter((n) => n.id !== id))
              }
            />
          </div>

          {/* Right Column / Mobile Primary Canvas */}
          <div className="lg:col-span-7 space-y-8">
            {activeTab === 'assistant' && (
              <>
                <section className="flex flex-col items-center lg:items-start text-center lg:text-left">
                  <div className="flex flex-col lg:flex-row items-center gap-4 lg:gap-8 w-full">
                    <div className="shrink-0">
                      <VikuOrb
                        phase={phase}
                        audioLevel={audioLevel}
                        size={148}
                        onClick={handleOrbTap}
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-2.5">
                      <p className="text-xs font-medium text-sky-300/90 tracking-wide">
                        {phaseLabel}
                      </p>
                      <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-white [text-wrap:balance]">
                        Bolo &ldquo;Hey Viku&rdquo;, kaam ho jayega
                      </h1>
                      <p className="text-xs sm:text-sm text-white/60 leading-relaxed max-w-xl">
                        Apps kholo, songs bajao, calls lagao, alarms, math, jokes — sab bina app se bahar gaye.
                      </p>

                      <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setWakeWordEnabled((v) => !v)}
                          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer min-h-[40px] ${
                            wakeWordEnabled
                              ? 'bg-sky-500/20 border border-sky-400/50 text-sky-200'
                              : 'bg-white/[0.06] border border-white/[0.1] text-white/80 hover:bg-white/[0.12]'
                          }`}
                        >
                          {wakeWordEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                          <span>{wakeWordEnabled ? 'Hey Viku: On' : 'Enable Hey Viku'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleEnableNotifications}
                          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer min-h-[40px] ${
                            notifEnabled
                              ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                              : 'bg-white/[0.06] border border-white/[0.1] text-white/80 hover:bg-white/[0.12]'
                          }`}
                        >
                          <Bell className="h-3.5 w-3.5" />
                          <span>{notifEnabled ? 'Notifications On' : 'Notifications'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setVoiceReply((v) => !v)}
                          className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium bg-white/[0.06] border border-white/[0.1] text-white/75 hover:text-white cursor-pointer min-h-[40px]"
                          aria-label="Toggle spoken reply"
                        >
                          {voiceReply ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                          <span>{voiceReply ? 'Voice On' : 'Muted'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {(toastError || speech.speechError) && (
                  <div className="rounded-2xl bg-rose-500/12 border border-rose-400/35 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
                    <span>{toastError || speech.speechError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setToastError(null);
                        speech.setSpeechError(null);
                      }}
                      className="text-rose-200/70 hover:text-white cursor-pointer shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <section className="space-y-3">
                  <form
                    onSubmit={handleTextSubmit}
                    className="flex items-center gap-2 rounded-2xl bg-[#0E1118] border border-white/[0.1] p-2 focus-within:border-violet-400/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={handleOrbTap}
                      aria-label="Speak command"
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                        phase === 'listening'
                          ? 'bg-gradient-to-tr from-blue-500 via-violet-500 to-rose-400 text-white'
                          : 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12]'
                      }`}
                    >
                      <Mic className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder='Bolo ya likho: "song chala", "call Rahul", "YouTube open kr"...'
                      className="flex-1 bg-transparent px-2 text-sm text-white placeholder:text-white/35 focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!inputText.trim() || phase === 'thinking'}
                      className="flex h-11 px-4 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white text-xs font-semibold text-[#06070B] hover:bg-white/90 disabled:opacity-35 transition cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Send</span>
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04]">
                      {(['Hinglish', 'Hindi', 'English'] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setLanguage(lang)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                            language === lang
                              ? 'bg-white text-[#06070B]'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>

                    {isAndroidApk() ? (
                      <button
                        type="button"
                        onClick={() => getNativeBridge()?.openVoiceSettings?.()}
                        className="text-sky-300/85 hover:text-sky-200 underline underline-offset-4 transition-colors cursor-pointer"
                      >
                        HD Voice Settings
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setNeuralVoice((v) => !v)}
                        className="text-white/50 hover:text-white/85 transition-colors cursor-pointer"
                      >
                        Voice mode: {neuralVoice ? 'Human HD' : 'Device Fast'}
                      </button>
                    )}
                  </div>

                  {/* Human voice persona picker with 1-tap preview */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {VOICE_OPTIONS.map((opt) => {
                      const active = voiceId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setVoiceId(opt.id);
                            setNeuralVoice(true);
                            setVoiceReply(true);
                            setLastReply(opt.sample);
                            speakResponse(opt.sample, opt.id);
                          }}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                            active
                              ? 'bg-violet-500/25 border border-violet-400/55 text-violet-100'
                              : 'bg-white/[0.04] border border-white/[0.08] text-white/60 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {(lastReply || lastAction) && (
                  <section className="rounded-2xl bg-[#0D1017] border border-white/[0.09] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-white/45">
                      <span className="text-violet-300 font-medium">Viku</span>
                      {lastAction && <span>{lastAction.summary}</span>}
                    </div>
                    <p className="text-base text-white/95 leading-relaxed">{lastReply}</p>
                    {lastAction?.launchUrl && (
                      <a
                        href={lastAction.launchUrl}
                        target={lastAction.launchUrl.startsWith('tel:') || lastAction.launchUrl.startsWith('sms:') ? undefined : '_blank'}
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#06070B] hover:bg-white/90 transition"
                      >
                        <span>{lastAction.launchLabel || 'Open'}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </section>
                )}

                <section className="space-y-3.5 pt-2 border-t border-white/[0.07]">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-base font-semibold text-white">
                      Quick Commands
                    </h2>
                    <span className="text-xs text-white/45">Instant response</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {QUICK_COMMANDS.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => sendCommand(q.command, 'quick')}
                        disabled={phase === 'thinking'}
                        className="group rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 text-left hover:bg-white/[0.07] hover:border-white/[0.14] active:scale-[0.98] transition cursor-pointer disabled:opacity-50 min-h-[72px] flex flex-col justify-between"
                      >
                        <span className="text-xs font-medium text-white/90 group-hover:text-white leading-snug">
                          {q.label}
                        </span>
                        <span className="text-[11px] text-white/40">{q.hint}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {activeTab === 'controls' && (
              <ControlsPanel
                device={device}
                contacts={contacts}
                timers={timers}
                alarms={alarms}
                notes={notes}
                onToggleSetting={(key) => {
                  setDevice((d) => ({ ...d, [key]: !d[key] }));
                  pushNotification('Setting updated', `${key.toUpperCase()} toggled`);
                }}
                onAdjustLevel={(target, value) =>
                  setDevice((d) => ({ ...d, [target]: value }))
                }
                onAddContact={(name, phone) => {
                  setContacts((prev) => [
                    { id: `c-${Date.now()}`, name, phone },
                    ...prev,
                  ]);
                  pushNotification('Contact saved', `${name} · ${phone}`);
                }}
                onDeleteContact={(id) =>
                  setContacts((prev) => prev.filter((c) => c.id !== id))
                }
                onToggleTimer={(id) =>
                  setTimers((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, isRunning: !t.isRunning } : t))
                  )
                }
                onDeleteTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
                onToggleAlarm={(id) =>
                  setAlarms((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
                  )
                }
                onDeleteAlarm={(id) => setAlarms((prev) => prev.filter((a) => a.id !== id))}
                onDeleteNote={(id) => setNotes((prev) => prev.filter((n) => n.id !== id))}
              />
            )}

            {activeTab === 'history' && (
              <HistoryPanel
                entries={history}
                onReplayCommand={(cmd) => {
                  setActiveTab('assistant');
                  sendCommand(cmd, 'quick');
                }}
                onClear={() => setHistory([])}
              />
            )}
          </div>
        </div>
      </main>

      {/* Mobile Bottom Thumb-Zone Tab Bar (3 crisp tabs) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#080A10]/94 backdrop-blur-xl border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-white/45'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
