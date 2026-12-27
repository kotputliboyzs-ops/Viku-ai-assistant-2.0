import React, { useEffect, useRef } from 'react';
import { VikuPhase } from '../types/viku';

interface VikuOrbProps {
  phase: VikuPhase;
  audioLevel: number;
  size?: number;
  onClick?: () => void;
  ariaLabel?: string;
}

const RIBBON_PALETTES: Record<VikuPhase, Array<[number, number, number]>> = {
  idle: [
    [96, 165, 250],
    [139, 92, 246],
    [244, 114, 182],
    [56, 189, 248],
  ],
  wake: [
    [56, 189, 248],
    [167, 139, 250],
    [244, 114, 182],
    [251, 146, 60],
  ],
  listening: [
    [59, 130, 246],
    [168, 85, 247],
    [236, 72, 153],
    [251, 146, 60],
  ],
  thinking: [
    [99, 102, 241],
    [192, 132, 252],
    [34, 211, 238],
    [244, 114, 182],
  ],
  acting: [
    [52, 211, 153],
    [56, 189, 248],
    [167, 139, 250],
    [96, 165, 250],
  ],
  speaking: [
    [56, 189, 248],
    [192, 132, 252],
    [244, 114, 182],
    [251, 191, 36],
  ],
  error: [
    [248, 113, 113],
    [251, 146, 60],
    [244, 63, 94],
    [239, 68, 68],
  ],
};

const VikuOrbInner: React.FC<VikuOrbProps> = ({
  phase,
  audioLevel,
  size = 168,
  onClick,
  ariaLabel = 'Activate Viku voice assistant',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<VikuPhase>(phase);
  const levelRef = useRef(audioLevel);

  phaseRef.current = phase;
  levelRef.current = audioLevel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let t = 0;
    let smoothedLevel = 0;

    const render = () => {
      const p = phaseRef.current;
      const targetLvl =
        p === 'listening'
          ? Math.max(0.22, levelRef.current * 1.15)
          : p === 'speaking'
          ? 0.35 + Math.abs(Math.sin(t * 7.2)) * 0.42
          : p === 'thinking'
          ? 0.34
          : p === 'wake' || p === 'acting'
          ? 0.5
          : 0.08;

      smoothedLevel += (targetLvl - smoothedLevel) * 0.14;
      const speed =
        p === 'thinking' ? 0.048 : p === 'listening' ? 0.036 : p === 'speaking' ? 0.042 : 0.014;
      t += prefersReduced ? 0.002 : speed;

      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.31;

      ctx.clearRect(0, 0, size, size);

      // Soft ambient halo
      const haloColors = RIBBON_PALETTES[p];
      const halo = ctx.createRadialGradient(cx, cy, baseR * 0.15, cx, cy, size * 0.49);
      const [hr, hg, hb] = haloColors[1];
      halo.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, ${0.22 + smoothedLevel * 0.25})`);
      halo.addColorStop(0.55, `rgba(${haloColors[0][0]}, ${haloColors[0][1]}, ${haloColors[0][2]}, ${0.08 + smoothedLevel * 0.1})`);
      halo.addColorStop(1, 'rgba(6, 7, 11, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

      // Glassy dark inner core
      const coreGrad = ctx.createRadialGradient(cx - baseR * 0.25, cy - baseR * 0.3, 2, cx, cy, baseR * 1.05);
      coreGrad.addColorStop(0, 'rgba(28, 32, 48, 0.92)');
      coreGrad.addColorStop(0.7, 'rgba(10, 12, 20, 0.96)');
      coreGrad.addColorStop(1, 'rgba(6, 7, 11, 1)');
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.88 + smoothedLevel * 0.1), 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      // Additive iridescent Siri ribbons
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      for (let i = 0; i < 4; i++) {
        const [r, g, b] = haloColors[i];
        const amp = (size * 0.032) + smoothedLevel * (size * 0.068);
        const phaseOffset = i * 1.57;
        const rot = t * (i % 2 === 0 ? 1 : -0.82) + i * 0.7;

        ctx.beginPath();
        const steps = 96;
        for (let s = 0; s <= steps; s++) {
          const theta = (s / steps) * Math.PI * 2;
          const wave =
            Math.sin(theta * (2 + (i % 2)) + rot * 2.1 + phaseOffset) * amp * 0.72 +
            Math.cos(theta * 3 - rot * 1.6) * amp * 0.44;
          const rad = baseR * (0.94 + smoothedLevel * 0.12) + wave;
          const x = cx + Math.cos(theta) * rad;
          const y = cy + Math.sin(theta) * rad;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();

        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.55 + smoothedLevel * 0.35})`;
        ctx.lineWidth = Math.max(2.2, size * 0.025 + smoothedLevel * size * 0.015);
        ctx.stroke();

        // Thin bright specular highlight
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.22 + smoothedLevel * 0.24})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Inner luminous ring flash when speaking / acting
      const innerR = baseR * (0.38 + smoothedLevel * 0.14);
      const innerGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, innerR * 1.6);
      innerGlow.addColorStop(0, `rgba(255, 255, 255, ${0.14 + smoothedLevel * 0.26})`);
      innerGlow.addColorStop(0.5, `rgba(${haloColors[0][0]}, ${haloColors[0][1]}, ${haloColors[0][2]}, ${0.16 + smoothedLevel * 0.2})`);
      innerGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = innerGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      style={{ width: size, height: size }}
      className="group relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 active:scale-[0.96] transition-transform cursor-pointer will-change-transform"
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block rounded-full"
      />
    </button>
  );
};

export const VikuOrb = React.memo(VikuOrbInner);
