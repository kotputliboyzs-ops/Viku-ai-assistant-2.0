import { useCallback, useEffect, useRef, useState } from 'react';
import { getNativeBridge, NativeSpeechEvent } from '../utils/nativeBridge';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface UseVikuSpeechOptions {
  language: 'Hinglish' | 'Hindi' | 'English';
  wakeWordEnabled: boolean;
  onCommand: (text: string) => void;
  onWakeDetected: () => void;
  onSpeakDone?: () => void;
}

const WAKE_REGEX = /(?:\b(?:hey|hay|he|hi|ok|okay|hello|sun|suno|oye|a)?\s*(?:viku|vicku|vikku|viko|veku|biku|weku|vicky|vee\s*ku|bi\s*ku|vi\s*ku)\b|(?:हे|है|ओके|सुन|सुनो|अरे)?\s*(?:विकू|विकु|वीकू|वीकु|बिकू))[,:\s]*/i;

export function useVikuSpeech({
  language,
  wakeWordEnabled,
  onCommand,
  onWakeDetected,
  onSpeakDone,
}: UseVikuSpeechOptions) {
  const [supported, setSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const manualActiveRef = useRef(false);
  const wakeArmedRef = useRef(false);
  const wakeEnabledRef = useRef(wakeWordEnabled);
  const onCommandRef = useRef(onCommand);
  const onWakeRef = useRef(onWakeDetected);
  const onSpeakDoneRef = useRef(onSpeakDone);
  const pausedForSpeakingRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);

  wakeEnabledRef.current = wakeWordEnabled;
  onCommandRef.current = onCommand;
  onWakeRef.current = onWakeDetected;
  onSpeakDoneRef.current = onSpeakDone;

  const langCode = language === 'Hindi' ? 'hi-IN' : language === 'English' ? 'en-US' : 'en-IN';

  const getCtor = useCallback(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  }, []);

  // Bridge native Android SpeechRecognizer events (SINGLE mic owner — zero conflict!)
  useEffect(() => {
    const native = getNativeBridge();
    if (!native) {
      if (!getCtor()) setSupported(false);
      return;
    }

    setSupported(true);
    const w = window as unknown as {
      __vikuNativeEvent?: (ev: NativeSpeechEvent) => void;
      __vikuNativeRms?: number;
    };

    w.__vikuNativeEvent = (ev: NativeSpeechEvent) => {
      if (!ev) return;
      if (ev.type === 'rms') {
        w.__vikuNativeRms = typeof ev.level === 'number' ? ev.level : 0;
        return;
      }
      if (ev.type === 'wake') {
        setSpeechError(null);
        setIsListening(true);
        setInterimText('Haan, bolo...');
        onWakeRef.current();
        return;
      }
      if (ev.type === 'state') {
        if (ev.value === 'listening') {
          setSpeechError(null);
          setIsListening(true);
        } else if (ev.value === 'idle') {
          setIsListening(false);
          setInterimText('');
          w.__vikuNativeRms = 0;
        }
        return;
      }
      if (ev.type === 'partial') {
        setIsListening(true);
        setInterimText(ev.value || '');
        return;
      }
      if (ev.type === 'command') {
        const text = (ev.value || '').trim();
        setIsListening(false);
        setInterimText('');
        w.__vikuNativeRms = 0;
        if (text) onCommandRef.current(text);
        return;
      }
      if (ev.type === 'error') {
        setIsListening(false);
        setInterimText('');
        w.__vikuNativeRms = 0;
        if (ev.value) setSpeechError(ev.value);
        return;
      }
      if (ev.type === 'speak_done') {
        onSpeakDoneRef.current?.();
      }
    };

    return () => {
      delete w.__vikuNativeEvent;
    };
  }, [getCtor]);

  const clearRestart = () => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  };

  const stopAll = useCallback(() => {
    const native = getNativeBridge();
    if (native?.stopListening) {
      native.stopListening();
      setIsListening(false);
      setInterimText('');
      return;
    }
    clearRestart();
    manualActiveRef.current = false;
    wakeArmedRef.current = false;
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  const startSession = useCallback(
    (mode: 'manual' | 'wake') => {
      const native = getNativeBridge();
      if (native) {
        if (mode === 'manual' && native.startManualListen) {
          setSpeechError(null);
          setIsListening(true);
          native.startManualListen();
        }
        return;
      }

      const Ctor = getCtor();
      if (!Ctor) {
        setSupported(false);
        setSpeechError('Voice recognition is not supported on this browser. Please type your command below.');
        return;
      }

      clearRestart();
      setSpeechError(null);
      if (recRef.current) {
        try {
          recRef.current.onend = null;
          recRef.current.abort();
        } catch {
          // ignore
        }
        recRef.current = null;
      }

      const rec = new Ctor();
      rec.lang = langCode;
      rec.continuous = mode === 'wake';
      rec.interimResults = true;

      manualActiveRef.current = mode === 'manual';

      rec.onresult = (e: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalChunk = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const t = res[0]?.transcript || '';
          if (res.isFinal) finalChunk += t;
          else interim += t;
        }

        const combined = (finalChunk || interim).trim();

        if (mode === 'manual') {
          setInterimText(combined);
          if (finalChunk.trim()) {
            const cleaned = finalChunk.replace(WAKE_REGEX, '').trim() || finalChunk.trim();
            manualActiveRef.current = false;
            setIsListening(false);
            setInterimText('');
            onCommandRef.current(cleaned);
          }
          return;
        }

        const hasWake = WAKE_REGEX.test(combined);
        if (hasWake && !wakeArmedRef.current) {
          wakeArmedRef.current = true;
          onWakeRef.current();
        }

        if (wakeArmedRef.current) {
          const afterWake = combined.replace(WAKE_REGEX, '').trim();
          setInterimText(afterWake || 'Listening...');
        }

        if (finalChunk.trim()) {
          if (WAKE_REGEX.test(finalChunk)) {
            const after = finalChunk.replace(WAKE_REGEX, '').trim();
            if (after.length >= 2) {
              wakeArmedRef.current = false;
              setInterimText('');
              onCommandRef.current(after);
            }
          } else if (wakeArmedRef.current) {
            wakeArmedRef.current = false;
            setInterimText('');
            onCommandRef.current(finalChunk.trim());
          }
        }
      };

      rec.onerror = (e: SpeechRecognitionErrorEventLike) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          setSpeechError('Microphone permission denied. Allow mic access in browser settings.');
          manualActiveRef.current = false;
          setIsListening(false);
          return;
        }
        if (e.error !== 'no-speech' && e.error !== 'aborted') {
          setSpeechError(`Mic issue: ${e.error}`);
        }
      };

      rec.onend = () => {
        recRef.current = null;
        if (mode === 'manual') {
          manualActiveRef.current = false;
          setIsListening(false);
          if (wakeEnabledRef.current && !pausedForSpeakingRef.current) {
            restartTimerRef.current = window.setTimeout(() => startSession('wake'), 320);
          }
          return;
        }

        if (wakeEnabledRef.current && !pausedForSpeakingRef.current && !manualActiveRef.current) {
          restartTimerRef.current = window.setTimeout(() => startSession('wake'), 350);
        } else {
          setIsListening(false);
        }
      };

      try {
        rec.start();
        recRef.current = rec;
        setIsListening(true);
      } catch {
        setIsListening(false);
      }
    },
    [getCtor, langCode]
  );

  // Sync continuous wake-word toggle
  useEffect(() => {
    const native = getNativeBridge();
    if (native) {
      native.setWakeWordEnabled?.(wakeWordEnabled);
      if (wakeWordEnabled) native.startBackgroundService?.();
      return;
    }

    if (wakeWordEnabled) {
      if (!manualActiveRef.current && !pausedForSpeakingRef.current) {
        startSession('wake');
      }
    } else if (!manualActiveRef.current) {
      stopAll();
    }
    return () => {
      clearRestart();
    };
  }, [wakeWordEnabled, langCode, startSession, stopAll]);

  const startManualListen = useCallback(() => {
    startSession('manual');
  }, [startSession]);

  const pauseForSpeech = useCallback(
    (paused: boolean) => {
      pausedForSpeakingRef.current = paused;
      if (getNativeBridge()) return; // Native service handles TTS/mic handoff itself!
      if (paused) {
        if (recRef.current) {
          try {
            recRef.current.onend = null;
            recRef.current.abort();
          } catch {
            // ignore
          }
          recRef.current = null;
        }
        setIsListening(false);
      } else if (wakeEnabledRef.current && !manualActiveRef.current) {
        restartTimerRef.current = window.setTimeout(() => startSession('wake'), 320);
      }
    },
    [startSession]
  );

  return {
    supported,
    isListening,
    interimText,
    speechError,
    setSpeechError,
    startManualListen,
    stopListening: stopAll,
    pauseForSpeech,
  };
}
