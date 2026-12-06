import { useEffect, useRef } from 'react';
import { useGame } from '../../store/game';

/** A self-contained canvas confetti burst (no dependencies). Skipped with reduced motion. */
export function Confetti({ run, duration = 2600 }: { run: boolean; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useGame((s) => s.settings.reducedMotion);
  useEffect(() => {
    if (!run || reduced || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    };
    resize();
    addEventListener('resize', resize);
    const colors = ['#0e9a87', '#e8590c', '#3b82f6', '#eab308', '#a855f7', '#ef4444', '#22c55e'];
    const parts = Array.from({ length: 180 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const a = (fromLeft ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.9;
      const v = (9 + Math.random() * 11) * dpr;
      return {
        x: (fromLeft ? 0.08 : 0.92) * c.width,
        y: c.height * 0.72,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        w: (6 + Math.random() * 6) * dpr,
        h: (3 + Math.random() * 5) * dpr,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[i % colors.length],
        circle: Math.random() < 0.25,
      };
    });
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const el = t - t0;
      ctx.clearRect(0, 0, c.width, c.height);
      const fade = el > duration - 600 ? Math.max(0, (duration - el) / 600) : 1;
      for (const p of parts) {
        p.vy += 0.32 * dpr;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.h * 0.7, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
        ctx.restore();
      }
      if (el < duration) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, c.width, c.height);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
    };
  }, [run, reduced, duration]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[90] h-full w-full" />;
}

/** The animated SVG checkmark used after payment / successful actions. */
export function SuccessCheck({ size = 96 }: { size?: number }) {
  return (
    <svg className="check-wrap" width={size} height={size} viewBox="0 0 52 52" role="img" aria-label="Success">
      <circle className="check-circle" cx="26" cy="26" r="25" fill="none" stroke="var(--color-bb-green, #16a34a)" strokeWidth="2.5" />
      <path className="check-tick" fill="none" stroke="var(--color-bb-green, #16a34a)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" d="M14.1 27.2l7.1 7.2 16.7-16.8" />
    </svg>
  );
}
