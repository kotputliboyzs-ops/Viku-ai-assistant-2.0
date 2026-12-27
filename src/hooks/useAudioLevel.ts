import { useEffect, useRef, useState } from 'react';
import { isAndroidApk } from '../utils/nativeBridge';

export function useAudioLevel(active: boolean) {
  const [level, setLevel] = useState(0);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }

    // Inside Android APK: NEVER grab getUserMedia() — it conflicts with native SpeechRecognizer!
    // Read live RMS level pushed by native Android SpeechRecognizer instead.
    if (isAndroidApk()) {
      const w = window as unknown as { __vikuNativeRms?: number };
      const id = window.setInterval(() => {
        const rms = typeof w.__vikuNativeRms === 'number' ? w.__vikuNativeRms : 0;
        setLevel(Math.max(0, Math.min(1, rms)));
      }, 60);
      return () => {
        window.clearInterval(id);
        setLevel(0);
      };
    }

    let cancelled = false;

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        ctxRef.current = ctx;

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          setLevel(Math.min(1, avg / 95));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setLevel(0);
      }
    }

    start();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (ctxRef.current && ctxRef.current.state !== 'closed') {
        ctxRef.current.close().catch(() => {});
      }
      streamRef.current = null;
      ctxRef.current = null;
    };
  }, [active]);

  return level;
}
