import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarCheck,
  ExternalLink,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AIStudioPanel } from './components/AIStudioPanel';
import { AssistantExtrasPanel } from './components/AssistantExtrasPanel';
import { ControlsPanel } from './components/ControlsPanel';
import { DynamicIsland } from './components/DynamicIsland';
import { HistoryPanel } from './components/HistoryPanel';
import { PhoneStage } from './components/PhoneStage';
import { PlannerPanel } from './components/PlannerPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { VikuOrb } from './components/VikuOrb';
import { APP_MAP, INITIAL_DEVICE_STATE, QUICK_COMMANDS } from './data/apps';
import { useAudioLevel } from './hooks/useAudioLevel';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useVikuSpeech } from './hooks/useVikuSpeech';
import {
  AppId,
  AssistantPersonality,
  CalendarEvent,
  ConversationEntry,
  ConversationMode,
  CustomRoutine,
  DeviceState,
  ExpenseItem,
  IslandMode,
  MemoryItem,
  PrivacyPrefs,
  PrivateNoteItem,
  SettingKey,
  SmartDevice,
  TaskItem,
  ThemeMode,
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

const STORAGE_KEY = 'viku_state_v4';

const DEFAULT_SMART_DEVICES: SmartDevice[] = [
  { id: 'sd-1', name: 'Living Room Light', room: 'Living Room', type: 'light', on: true },
  { id: 'sd-2', name: 'Bedroom AC', room: 'Bedroom', type: 'ac', on: false, value: 24 },
  { id: 'sd-3', name: 'Ceiling Fan', room: 'Living Room', type: 'fan', on: true },
  { id: 'sd-4', name: 'Desk Plug', room: 'Office', type: 'plug', on: false },
  { id: 'sd-5', name: 'Main Door Lock', room: 'Entry', type: 'lock', on: true },
];

const DEFAULT_ROUTINES: CustomRoutine[] = [
  {
    id: 'rt-morning',
    name: 'Morning Briefing',
    triggerPhrase: 'good morning routine',
    steps: ['Wi-Fi on karo', 'Torch off karo', 'Brightness 80%'],
    enabled: true,
  },
  {
    id: 'rt-night',
    name: 'Night Mode',
    triggerPhrase: 'good night routine',
    steps: ['DND on karo', 'Brightness 20%', 'Subah 7 baje ka alarm laga do'],
    enabled: true,
  },
];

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
  privateNotes: PrivateNoteItem[];
  tasks: TaskItem[];
  events: CalendarEvent[];
  expenses: ExpenseItem[];
  smartDevices: SmartDevice[];
  routines: CustomRoutine[];
  memory: MemoryItem[];
  personality: AssistantPersonality;
  theme: ThemeMode;
  privacy: PrivacyPrefs;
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

function pickBestHumanVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: string,
  voiceId: VikuVoiceId
): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined;
  const wantMale = voiceId === 'Puck' || voiceId === 'Charon';
  const langLower = targetLang.toLowerCase();
  const baseLang = langLower.split('-')[0];

  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -999;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    let score = 0;

    if (vLang === langLower) score += 45;
    else if (vLang.startsWith(baseLang)) score += 28;
    else if (vLang.startsWith('en-in')) score += 24;
    else if (vLang.startsWith('hi')) score += 20;
    else if (vLang.startsWith('en-')) score += 8;

    // Strongly favor neural/natural/online/Apple/Google HD voices
    if (/natural|neural|wavenet|chirp|online/.test(name)) score += 60;
    if (/microsoft\s+(neerja|swara|prabhat|madhur|aria|jenny|ava|guy|ryan)/.test(name)) score += 45;
    if (/google\s+(हिन्दी|hindi|uk english female|us english|indian)/.test(name)) score += 35;
    if (/(samantha|karen|moira|lekha|veena|rishi|daniel|tessa|serena|siri)/.test(name)) score += 35;
    if (/enhanced|premium/.test(name)) score += 30;
    if (/espeak|mbrola|festival|compact/.test(name)) score -= 80;

    // Soft gender match
    const looksMale = /\b(male|prabhat|madhur|rishi|guy|ryan|daniel|david|mark|alex)\b/.test(name);
    const looksFemale = /\b(female|neerja|swara|lekha|veena|samantha|aria|jenny|ava|karen|moira|tessa|serena)\b/.test(name);
    if (wantMale && looksMale) score += 16;
    if (!wantMale && looksFemale) score += 16;

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

function schedulePcm16(
  ctx: AudioContext,
  bytes: Uint8Array,
  sampleRate: number,
  startAt: number,
  activeSources: Set<AudioBufferSourceNode>
): { nextStartAt: number; lastNode: AudioBufferSourceNode | null } {
  const sampleCount = Math.floor(bytes.byteLength / 2);
  if (sampleCount <= 0) return { nextStartAt: startAt, lastNode: null };
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  const when = Math.max(ctx.currentTime + 0.015, startAt);
  activeSources.add(source);
  source.onended = () => {
    activeSources.delete(source);
  };
  source.start(when);
  return { nextStartAt: when + buffer.duration, lastNode: source };
}

export default function App() {
  const initial = useMemo(() => loadSaved(), []);
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('assistant');
  const [convoMode, setConvoMode] = useState<ConversationMode>('voice');
  const [theme, setTheme] = useState<ThemeMode>(initial.theme || 'dark');
  const [personality, setPersonality] = useState<AssistantPersonality>(initial.personality || 'Friendly');
  const [privacy, setPrivacy] = useState<PrivacyPrefs>(
    initial.privacy || { confirmSensitiveActions: true, saveHistory: true, allowMemory: true }
  );
  const [phase, setPhase] = useState<VikuPhase>('idle');
  const [language, setLanguage] = useState<'Hinglish' | 'Hindi' | 'English'>(
    initial.language || 'Hinglish'
  );
  const [wakeWordEnabled, setWakeWordEnabled] = useState(
    initial.wakeWordEnabled ?? isAndroidApk()
  );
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
  const [privateNotes, setPrivateNotes] = useState<PrivateNoteItem[]>(initial.privateNotes || []);
  const [tasks, setTasks] = useState<TaskItem[]>(initial.tasks || []);
  const [events, setEvents] = useState<CalendarEvent[]>(initial.events || []);
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initial.expenses || []);
  const [smartDevices, setSmartDevices] = useState<SmartDevice[]>(initial.smartDevices || DEFAULT_SMART_DEVICES);
  const [routines, setRoutines] = useState<CustomRoutine[]>(initial.routines || DEFAULT_ROUTINES);
  const [memory, setMemory] = useState<MemoryItem[]>(initial.memory || []);
  const [pendingConfirm, setPendingConfirm] = useState<VikuActionCall | null>(null);
  const [notifications, setNotifications] = useState<VikuNotificationItem[]>([]);

  const [inputText, setInputText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [lastAction, setLastAction] = useState<VikuActionCall | null>(null);
  const [actionBannerVisible, setActionBannerVisible] = useState(false);
  const [notifBannerVisible, setNotifBannerVisible] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);

  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pcmSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const ttsStreamAbortRef = useRef<AbortController | null>(null);
  const pcmCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsCooldownUntilRef = useRef<number>(0);
  const speakTokenRef = useRef<number>(0);
  const actionTimerRef = useRef<number | null>(null);
  const notifTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const sendCommandRef = useRef<(rawText: string, source?: 'voice' | 'text' | 'quick', skipRoutine?: boolean) => void>(() => {});

  // Sync Dark / Light theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Preload browser speech voices immediately so fallback never picks a blank/robotic default
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.getVoices();
    const handleVoices = () => window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', handleVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', handleVoices);
    };
  }, []);

  // Auto-scroll chat thread to newest message
  useEffect(() => {
    if (activeTab === 'assistant' && convoMode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTab, convoMode, history.length]);

  // Persist user data locally
  useEffect(() => {
    try {
      const payload: SavedState = {
        device,
        contacts,
        history: privacy.saveHistory ? history.slice(-80) : [],
        alarms,
        notes,
        privateNotes,
        tasks,
        events,
        expenses,
        smartDevices,
        routines,
        memory,
        personality,
        theme,
        privacy,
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
  }, [
    device,
    contacts,
    history,
    alarms,
    notes,
    privateNotes,
    tasks,
    events,
    expenses,
    smartDevices,
    routines,
    memory,
    personality,
    theme,
    privacy,
    language,
    voiceReply,
    neuralVoice,
    voiceId,
    wakeWordEnabled,
  ]);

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
    speakTokenRef.current += 1;
    getNativeBridge()?.stopSpeaking?.();
    if (ttsStreamAbortRef.current) {
      ttsStreamAbortRef.current.abort();
      ttsStreamAbortRef.current = null;
    }
    for (const src of pcmSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    pcmSourcesRef.current.clear();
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

  const getAudioContext = useCallback((): AudioContext | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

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
      const token = speakTokenRef.current;
      speechRef.current.pauseForSpeech(true);
      setPhase('speaking');

      const finish = () => {
        if (speakTokenRef.current !== token) return;
        speechRef.current.pauseForSpeech(false);
        setPhase((cur) => (cur === 'speaking' ? 'idle' : cur));
      };

      const browserSpeak = () => {
        if (speakTokenRef.current !== token) return;
        const native = getNativeBridge();
        if (native?.speak) {
          native.setVoicePersona?.(overrideVoice || voiceId, language);
          native.speak(text);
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
        const chosenVoice = pickBestHumanVoice(
          window.speechSynthesis.getVoices(),
          targetLang,
          overrideVoice || voiceId
        );
        if (chosenVoice) utter.voice = chosenVoice;
        utter.rate = 0.96;
        utter.pitch = 1.0;
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      };

      const isBundledApk = window.location.hostname === 'appassets.androidplatform.net';
      if (!isBundledApk && (neuralVoice || overrideVoice)) {
        const chosenVoice = overrideVoice || voiceId;
        const langCode = language === 'Hindi' ? 'hi-IN' : language === 'English' ? 'en-US' : 'en-IN';
        const cacheKey = `${chosenVoice}|${langCode}|${text.trim().toLowerCase()}`;

        const playCachedPcm = (pcm: Uint8Array) => {
          const ctx = getAudioContext();
          if (!ctx) {
            browserSpeak();
            return;
          }
          const { lastNode } = schedulePcm16(ctx, pcm, 24000, ctx.currentTime + 0.015, pcmSourcesRef.current);
          if (lastNode) {
            lastNode.onended = () => {
              pcmSourcesRef.current.delete(lastNode);
              finish();
            };
          } else {
            finish();
          }
        };

        const cachedPcm = pcmCacheRef.current.get(cacheKey);
        if (cachedPcm) {
          playCachedPcm(cachedPcm);
          return;
        }

        const cachedUrl = ttsCacheRef.current.get(cacheKey);
        if (cachedUrl) {
          try {
            const audio = new Audio(cachedUrl);
            activeAudioRef.current = audio;
            audio.onended = finish;
            audio.onerror = () => {
              activeAudioRef.current = null;
              browserSpeak();
            };
            await audio.play();
            return;
          } catch {
            // fall through to streaming
          }
        }

        if (Date.now() < ttsCooldownUntilRef.current) {
          browserSpeak();
          return;
        }

        const abortController = new AbortController();
        ttsStreamAbortRef.current = abortController;

        try {
          const resp = await fetch('/api/tts/stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: abortController.signal,
            body: JSON.stringify({
              text,
              voice: chosenVoice,
              language: langCode,
            }),
          });

          if (speakTokenRef.current !== token) return;

          const contentType = (resp.headers.get('content-type') || '').toLowerCase();
          if (!resp.ok || contentType.includes('application/json')) {
            const data = (await resp.json().catch(() => ({}))) as {
              retryAfterSec?: number;
            };
            if (data.retryAfterSec && data.retryAfterSec > 0) {
              ttsCooldownUntilRef.current = Date.now() + Math.min(18, data.retryAfterSec) * 1000;
            }
            browserSpeak();
            return;
          }

          // Progressive low-latency PCM 24kHz playback
          const ctx = getAudioContext();
          const reader = resp.body?.getReader();
          if (!ctx || !reader) {
            browserSpeak();
            return;
          }

          let nextStartAt = ctx.currentTime + 0.03;
          let lastNode: AudioBufferSourceNode | null = null;
          let carry: Uint8Array | null = null;
          const allChunks: Uint8Array[] = [];
          let totalBytes = 0;

          while (true) {
            const { done, value } = await reader.read();
            if (speakTokenRef.current !== token) return;
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            let combined = value;
            if (carry && carry.byteLength > 0) {
              combined = new Uint8Array(carry.byteLength + value.byteLength);
              combined.set(carry, 0);
              combined.set(value, carry.byteLength);
              carry = null;
            }

            const usableLen = combined.byteLength - (combined.byteLength % 2);
            if (usableLen < combined.byteLength) {
              carry = combined.slice(usableLen);
            }

            if (usableLen > 0) {
              const slice = combined.subarray(0, usableLen);
              allChunks.push(slice.slice());
              totalBytes += usableLen;
              const scheduled = schedulePcm16(ctx, slice, 24000, nextStartAt, pcmSourcesRef.current);
              nextStartAt = scheduled.nextStartAt;
              if (scheduled.lastNode) lastNode = scheduled.lastNode;
            }
          }

          if (text.length <= 180 && totalBytes > 0) {
            const merged = new Uint8Array(totalBytes);
            let offset = 0;
            for (const c of allChunks) {
              merged.set(c, offset);
              offset += c.byteLength;
            }
            if (pcmCacheRef.current.size > 60) {
              const firstKey = pcmCacheRef.current.keys().next().value;
              if (firstKey) pcmCacheRef.current.delete(firstKey);
            }
            pcmCacheRef.current.set(cacheKey, merged);
          }

          if (lastNode) {
            lastNode.onended = () => {
              pcmSourcesRef.current.delete(lastNode!);
              finish();
            };
          } else {
            browserSpeak();
          }
          return;
        } catch (err: unknown) {
          if ((err as { name?: string })?.name === 'AbortError' || speakTokenRef.current !== token) {
            return;
          }
          browserSpeak();
          return;
        } finally {
          if (ttsStreamAbortRef.current === abortController) {
            ttsStreamAbortRef.current = null;
          }
        }
      }

      browserSpeak();
    },
    [getAudioContext, language, neuralVoice, stopSpeaking, voiceId, voiceReply]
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
            if (privacy.confirmSensitiveActions && !act.args.__confirmed) {
              setPendingConfirm(act);
              break;
            }
            autoLaunchUrl(act.launchUrl);
            pushNotification('Message ready', act.summary, { launchUrl: act.launchUrl });
            break;
          }
          case 'make_call': {
            if (privacy.confirmSensitiveActions && !act.args.__confirmed && act.launchUrl) {
              setPendingConfirm(act);
              break;
            }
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
          case 'add_task': {
            const title = String(act.args.title || 'New Task');
            const p = String(act.args.priority || 'medium') as 'low' | 'medium' | 'high';
            setTasks((prev) => [
              {
                id: `tk-${Date.now()}`,
                title,
                priority: ['low', 'medium', 'high'].includes(p) ? p : 'medium',
                due: typeof act.args.date === 'string' ? act.args.date : undefined,
                done: false,
                createdAt: Date.now(),
              },
              ...prev,
            ]);
            pushNotification('Task added', title);
            break;
          }
          case 'add_event': {
            const title = String(act.args.title || 'Event');
            const date = String(act.args.date || new Date().toISOString().slice(0, 10));
            const time = String(act.args.time || '10:00');
            const k = String(act.args.kind || 'event') as CalendarEvent['kind'];
            setEvents((prev) => [
              {
                id: `ev-${Date.now()}`,
                title,
                date,
                time,
                kind: ['event', 'birthday', 'reminder'].includes(k) ? k : 'event',
              },
              ...prev,
            ]);
            pushNotification('Event added', `${title} · ${date}`);
            break;
          }
          case 'add_expense': {
            const label = String(act.args.label || 'Expense');
            const amount = Math.max(1, Number(act.args.amount || 0));
            const cat = String(act.args.category || 'Other') as ExpenseItem['category'];
            setExpenses((prev) => [
              {
                id: `ex-${Date.now()}`,
                label,
                amount,
                currency: '₹',
                category: ['Food', 'Travel', 'Bills', 'Shopping', 'Health', 'Other'].includes(cat) ? cat : 'Other',
                date: new Date().toISOString().slice(0, 10),
              },
              ...prev,
            ]);
            pushNotification('Expense logged', `₹${amount} · ${label}`);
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
    [device.volume, privacy.confirmSensitiveActions, pushNotification]
  );

  const sendCommand = useCallback(
    async (
      rawText: string,
      source: 'voice' | 'text' | 'quick' = 'voice',
      skipRoutine = false
    ) => {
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

      // 0. Check custom multi-step voice routines
      if (!skipRoutine) {
        const lower = cmd.toLowerCase();
        const matchedRoutine = routines.find(
          (r) =>
            r.enabled &&
            r.triggerPhrase.trim().length > 0 &&
            lower.includes(r.triggerPhrase.trim().toLowerCase())
        );
        if (matchedRoutine && matchedRoutine.steps.length > 0) {
          const msg = `Running "${matchedRoutine.name}" (${matchedRoutine.steps.length} steps).`;
          setLastReply(msg);
          setHistory((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: msg,
              timestamp: Date.now(),
            },
          ]);
          playChime('done');
          setPhase('acting');
          setLiveTranscript('');
          speakResponse(msg);
          matchedRoutine.steps.forEach((step, idx) => {
            window.setTimeout(
              () => sendCommandRef.current(step, 'quick', true),
              (idx + 1) * 750
            );
          });
          return;
        }
      }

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
            memory: privacy.allowMemory ? memory.map((m) => ({ key: m.key, value: m.value })) : [],
            personality,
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
        void speakResponse(data.speakText || data.reply);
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
    [
      alarms,
      applyActions,
      contacts,
      device,
      history,
      language,
      memory,
      personality,
      privacy.allowMemory,
      routines,
      speakResponse,
      stopSpeaking,
      timers.length,
    ]
  );

  sendCommandRef.current = sendCommand;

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
    { id: 'planner', label: 'Planner', icon: CalendarCheck },
    { id: 'studio', label: 'AI Studio', icon: Sparkles },
    { id: 'controls', label: 'Controls', icon: SlidersHorizontal },
    { id: 'history', label: 'History', icon: History },
  ];

  const handleRunRoutine = (rt: CustomRoutine) => {
    setActiveTab('assistant');
    rt.steps.forEach((step, idx) => {
      window.setTimeout(() => sendCommandRef.current(step, 'quick', true), idx * 750);
    });
  };

  return (
    <div className="min-h-screen bg-[var(--viku-bg)] text-[var(--viku-fg)] relative overflow-x-hidden transition-colors duration-200">
      {/* Siri-style animated rainbow screen-edge glow */}
      <div
        className={`lg:hidden pointer-events-none fixed inset-0 z-40 transition-opacity duration-300 ${
          isEdgeActive ? 'opacity-100 viku-siri-edge' : 'opacity-0'
        }`}
      />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 bg-[var(--viku-bg)]/88 backdrop-blur-xl border-b border-[var(--viku-border)]">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('assistant');
            }}
            className="font-display text-xl font-semibold tracking-tight whitespace-nowrap shrink-0"
          >
            Viku
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'opacity-100 font-semibold'
                    : 'opacity-55 hover:opacity-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle dark or light theme"
              className="viku-soft h-9 w-9 rounded-full inline-flex items-center justify-center hover:opacity-80 transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-indigo-600" />}
            </button>
            <PWAInstallButton />
            {phase === 'speaking' ? (
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setPhase('idle');
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 text-white px-3.5 py-2 text-xs font-medium hover:bg-rose-400 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOrbTap}
                className="viku-soft inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium hover:opacity-85 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{phase === 'listening' ? 'Stop' : 'Speak'}</span>
              </button>
            )}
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
          <div className="mb-6 rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-200">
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
              <div className="space-y-6">
                {/* Mode switcher: Voice Orb vs Chat Thread */}
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-full viku-soft">
                    <button
                      type="button"
                      onClick={() => setConvoMode('voice')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                        convoMode === 'voice'
                          ? 'bg-[var(--viku-fg)] text-[var(--viku-bg)] shadow-sm'
                          : 'text-[var(--viku-muted)] hover:text-[var(--viku-fg)]'
                      }`}
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>Voice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConvoMode('chat')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                        convoMode === 'chat'
                          ? 'bg-[var(--viku-fg)] text-[var(--viku-bg)] shadow-sm'
                          : 'text-[var(--viku-muted)] hover:text-[var(--viku-fg)]'
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Chat</span>
                    </button>
                  </div>

                  <span className="text-[11px] text-[var(--viku-muted)]">
                    {personality} mode · {language}
                  </span>
                </div>

                {convoMode === 'voice' ? (
                  <section className="flex flex-col items-center lg:items-start text-center lg:text-left">
                    <div className="flex flex-col lg:flex-row items-center gap-4 lg:gap-8 w-full">
                      <div className="shrink-0 flex flex-col items-center gap-2.5">
                        <VikuOrb
                          phase={phase}
                          audioLevel={audioLevel}
                          size={148}
                          onClick={handleOrbTap}
                        />
                        {phase === 'speaking' && (
                          <button
                            type="button"
                            onClick={() => {
                              stopSpeaking();
                              setPhase('idle');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 text-white px-3.5 py-1.5 text-[11px] font-medium hover:bg-rose-400 transition cursor-pointer shadow-sm"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop Speaking</span>
                          </button>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-2.5">
                        <p className="text-xs font-medium text-sky-500 dark:text-sky-300/90 tracking-wide">
                          {phaseLabel}
                        </p>
                        <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--viku-fg)] [text-wrap:balance]">
                          Bolo &ldquo;Hey Viku&rdquo;, kaam ho jayega
                        </h1>
                        <p className="text-xs sm:text-sm text-[var(--viku-muted)] leading-relaxed max-w-xl">
                          Apps kholo, songs bajao, calls lagao, tasks, expenses, weather, AI writer — sab ek jagah.
                        </p>

                        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setWakeWordEnabled((v) => !v)}
                            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer min-h-[40px] ${
                              wakeWordEnabled
                                ? 'bg-sky-500/20 border border-sky-400/50 text-sky-700 dark:text-sky-200'
                                : 'viku-soft text-[var(--viku-fg)] hover:opacity-85'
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
                                ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-700 dark:text-emerald-200'
                                : 'viku-soft text-[var(--viku-fg)] hover:opacity-85'
                            }`}
                          >
                            <Bell className="h-3.5 w-3.5" />
                            <span>{notifEnabled ? 'Notifications On' : 'Notifications'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setVoiceReply((v) => !v)}
                            className="viku-soft inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-[var(--viku-fg)] hover:opacity-85 cursor-pointer min-h-[40px]"
                            aria-label="Toggle spoken reply"
                          >
                            {voiceReply ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                            <span>{voiceReply ? 'Voice On' : 'Muted'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="viku-card rounded-3xl p-4 sm:p-5 flex flex-col h-[380px] sm:h-[430px]">
                    <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--viku-border)]">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${phase === 'thinking' || phase === 'listening' ? 'bg-sky-400 animate-pulse' : 'bg-emerald-400'}`} />
                        <span className="text-sm font-semibold text-[var(--viku-fg)]">Viku Chat</span>
                      </div>
                      <span className="text-[11px] text-[var(--viku-muted)]">{phaseLabel}</span>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                      {history.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center px-4">
                          <MessageSquare className="h-8 w-8 text-[var(--viku-muted)] opacity-50 mb-2" />
                          <p className="text-sm font-medium text-[var(--viku-fg)]">Start a conversation</p>
                          <p className="text-xs text-[var(--viku-muted)] mt-1 max-w-xs">
                            Type or speak in Hindi, English, or Hinglish — ask questions, add tasks, log expenses, or trigger routines.
                          </p>
                        </div>
                      ) : (
                        history.map((msg) => {
                          const isUser = msg.role === 'user';
                          const time = new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                                  msg.error
                                    ? 'bg-rose-500/15 border border-rose-400/35 text-rose-700 dark:text-rose-200'
                                    : isUser
                                    ? 'bg-gradient-to-tr from-sky-600 to-violet-600 text-white'
                                    : 'viku-soft text-[var(--viku-fg)]'
                                }`}
                              >
                                <p>{msg.text}</p>
                                {msg.actions && msg.actions.some((a) => a.launchUrl) && (
                                  <div className="flex flex-wrap gap-2 mt-2 pt-2 border-t border-white/15">
                                    {msg.actions
                                      .filter((a) => a.launchUrl)
                                      .map((a, i) => (
                                        <a
                                          key={i}
                                          href={a.launchUrl}
                                          target={a.launchUrl?.startsWith('tel:') || a.launchUrl?.startsWith('sms:') ? undefined : '_blank'}
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 rounded-full bg-white/90 text-[#06070B] px-3 py-1 text-[11px] font-semibold"
                                        >
                                          <span>{a.launchLabel || 'Open'}</span>
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      ))}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-[var(--viku-muted)]">
                                <span className="font-mono-num">{time}</span>
                                {!isUser && !msg.error && (
                                  <button
                                    type="button"
                                    onClick={() => speakResponse(msg.text)}
                                    className="inline-flex items-center gap-1 hover:text-[var(--viku-fg)] cursor-pointer"
                                  >
                                    <Volume2 className="h-3 w-3" />
                                    <span>Speak</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      {phase === 'thinking' && (
                        <div className="flex items-start">
                          <div className="viku-soft rounded-2xl px-4 py-2.5 text-xs text-[var(--viku-muted)] animate-pulse">
                            Viku is thinking...
                          </div>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                  </section>
                )}

                {(toastError || speech.speechError) && (
                  <div className="rounded-2xl bg-rose-500/12 border border-rose-400/35 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
                    <span>{toastError || speech.speechError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setToastError(null);
                        speech.setSpeechError(null);
                      }}
                      className="opacity-75 hover:opacity-100 cursor-pointer shrink-0 font-medium"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <section className="space-y-3">
                  <form
                    onSubmit={handleTextSubmit}
                    className="viku-card flex items-center gap-2 rounded-2xl p-2 focus-within:border-violet-400/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={handleOrbTap}
                      aria-label="Speak command"
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                        phase === 'listening'
                          ? 'bg-gradient-to-tr from-blue-500 via-violet-500 to-rose-400 text-white'
                          : 'viku-soft text-[var(--viku-fg)] hover:opacity-80'
                      }`}
                    >
                      <Mic className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder='Bolo ya likho: "song chala", "add task gym", "500 lunch expense"...'
                      className="flex-1 bg-transparent px-2 text-sm text-[var(--viku-fg)] placeholder:text-[var(--viku-muted)] focus:outline-none min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!inputText.trim() || phase === 'thinking'}
                      className="flex h-11 px-4 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--viku-fg)] text-xs font-semibold text-[var(--viku-bg)] hover:opacity-90 disabled:opacity-35 transition cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Send</span>
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-1 p-1 rounded-xl viku-soft">
                      {(['Hinglish', 'Hindi', 'English'] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setLanguage(lang)}
                          className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                            language === lang
                              ? 'bg-[var(--viku-fg)] text-[var(--viku-bg)]'
                              : 'text-[var(--viku-muted)] hover:text-[var(--viku-fg)]'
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
                        className="text-sky-600 dark:text-sky-300/85 hover:underline underline-offset-4 transition-colors cursor-pointer"
                      >
                        HD Voice Settings
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setNeuralVoice((v) => !v)}
                        className="text-[var(--viku-muted)] hover:text-[var(--viku-fg)] transition-colors cursor-pointer"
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
                              ? 'bg-violet-500/20 border border-violet-400/55 text-violet-700 dark:text-violet-100'
                              : 'viku-soft text-[var(--viku-muted)] hover:text-[var(--viku-fg)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {convoMode === 'voice' && (lastReply || lastAction) && (
                  <section className="viku-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--viku-muted)]">
                      <span className="text-violet-600 dark:text-violet-300 font-medium">Viku</span>
                      {lastAction && <span>{lastAction.summary}</span>}
                    </div>
                    <p className="text-base text-[var(--viku-fg)] leading-relaxed">{lastReply}</p>
                    {lastAction?.launchUrl && (
                      <a
                        href={lastAction.launchUrl}
                        target={lastAction.launchUrl.startsWith('tel:') || lastAction.launchUrl.startsWith('sms:') ? undefined : '_blank'}
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--viku-fg)] px-4 py-2 text-xs font-semibold text-[var(--viku-bg)] hover:opacity-90 transition"
                      >
                        <span>{lastAction.launchLabel || 'Open'}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </section>
                )}

                <section className="space-y-3.5 pt-2 border-t border-[var(--viku-border)]">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-display text-base font-semibold text-[var(--viku-fg)]">
                      Quick Commands
                    </h2>
                    <span className="text-xs text-[var(--viku-muted)]">Instant response</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {QUICK_COMMANDS.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => sendCommand(q.command, 'quick')}
                        disabled={phase === 'thinking'}
                        className="group viku-card rounded-2xl p-3.5 text-left hover:opacity-90 active:scale-[0.98] transition cursor-pointer disabled:opacity-50 min-h-[72px] flex flex-col justify-between"
                      >
                        <span className="text-xs font-medium text-[var(--viku-fg)] leading-snug">
                          {q.label}
                        </span>
                        <span className="text-[11px] text-[var(--viku-muted)]">{q.hint}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'planner' && (
              <PlannerPanel
                tasks={tasks}
                events={events}
                expenses={expenses}
                privateNotes={privateNotes}
                onAddTask={(title, priority, due) =>
                  setTasks((prev) => [{ id: `tk-${Date.now()}`, title, priority, due, done: false, createdAt: Date.now() }, ...prev])
                }
                onToggleTask={(id) =>
                  setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
                }
                onDeleteTask={(id) => setTasks((prev) => prev.filter((t) => t.id !== id))}
                onAddEvent={(ev) =>
                  setEvents((prev) => [{ id: `ev-${Date.now()}`, ...ev }, ...prev])
                }
                onDeleteEvent={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
                onAddExpense={(exp) =>
                  setExpenses((prev) => [{ id: `ex-${Date.now()}`, ...exp }, ...prev])
                }
                onDeleteExpense={(id) => setExpenses((prev) => prev.filter((e) => e.id !== id))}
                onAddPrivateNote={(note) => setPrivateNotes((prev) => [note, ...prev])}
                onDeletePrivateNote={(id) => setPrivateNotes((prev) => prev.filter((n) => n.id !== id))}
              />
            )}

            {activeTab === 'studio' && (
              <AIStudioPanel
                language={language}
                onSpeakText={(txt) => speakResponse(txt)}
              />
            )}

            {activeTab === 'controls' && (
              <div className="space-y-8">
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

                <AssistantExtrasPanel
                  contacts={contacts}
                  smartDevices={smartDevices}
                  routines={routines}
                  memory={memory}
                  personality={personality}
                  privacy={privacy}
                  onToggleEmergency={(id) =>
                    setContacts((prev) =>
                      prev.map((c) => (c.id === id ? { ...c, emergency: !c.emergency } : c))
                    )
                  }
                  onToggleSmartDevice={(id) =>
                    setSmartDevices((prev) =>
                      prev.map((d) => (d.id === id ? { ...d, on: !d.on } : d))
                    )
                  }
                  onSetSmartDeviceValue={(id, value) =>
                    setSmartDevices((prev) =>
                      prev.map((d) => (d.id === id ? { ...d, value } : d))
                    )
                  }
                  onAddRoutine={(rt) =>
                    setRoutines((prev) => [{ id: `rt-${Date.now()}`, ...rt }, ...prev])
                  }
                  onDeleteRoutine={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
                  onRunRoutine={handleRunRoutine}
                  onAddMemory={(key, value) =>
                    setMemory((prev) => [{ id: `m-${Date.now()}`, key, value, updatedAt: Date.now() }, ...prev])
                  }
                  onDeleteMemory={(id) => setMemory((prev) => prev.filter((m) => m.id !== id))}
                  onSetPersonality={setPersonality}
                  onSetPrivacy={(next) => setPrivacy((p) => ({ ...p, ...next }))}
                  onClearAllData={() => {
                    localStorage.removeItem(STORAGE_KEY);
                    setHistory([]);
                    setNotes([]);
                    setPrivateNotes([]);
                    setTasks([]);
                    setEvents([]);
                    setExpenses([]);
                    setMemory([]);
                    setContacts([]);
                    pushNotification('Data cleared', 'All local Viku records were deleted.');
                  }}
                />
              </div>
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

      {/* Sensitive Action Permission & Confirmation Card */}
      {pendingConfirm && (
        <div className="fixed inset-x-4 bottom-20 md:bottom-6 md:left-auto md:right-6 md:max-w-sm z-50 viku-card rounded-2xl p-4 shadow-2xl space-y-3 border border-amber-400/50">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Confirm Sensitive Action</p>
              <p className="text-xs opacity-70 mt-0.5">{pendingConfirm.summary}</p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="viku-soft px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const confirmed: VikuActionCall = {
                  ...pendingConfirm,
                  args: { ...pendingConfirm.args, __confirmed: true },
                };
                setPendingConfirm(null);
                applyActions([confirmed]);
              }}
              className="px-4 py-1.5 rounded-full bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-400 cursor-pointer"
            >
              Allow & Execute
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Tab Bar (5 crisp tabs) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--viku-bg)]/94 backdrop-blur-xl border-t border-[var(--viku-border)] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-sky-400' : 'opacity-50'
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
