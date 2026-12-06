import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { Listing } from '../../sim/types';
import { coverPhoto } from '../../images/photos';
import { ItemImage } from './ItemImage';
import { useMediaQuery } from '../hooks';
import { useGame } from '../../store/game';
import { cx, money } from '../format';

export interface HeroSlide {
  id: string;
  /** short name for the dot controls and screen readers */
  label: string;
  eyebrow: string;
  title: string;
  body: ReactNode;
  /** gradient + text colour classes for the panel */
  tone: string;
  art: ReactNode;
  actions: ReactNode;
  /** a few listings shown as tiles on wide screens */
  picks?: Listing[];
}

const INTERVAL = 7000;

/**
 * The home page's hero carousel. It advances on its own every few seconds but stops while
 * the pointer is over it, while anything in it has keyboard focus, while the tab is hidden,
 * and for people who prefer reduced motion; a pause button stops it for good. Slides can be
 * changed with the arrows, the dots, the arrow keys or a swipe. Off-screen slides are inert,
 * so keyboard and screen-reader users only ever reach the slide that is showing.
 */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false); // the pause button
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  const sysReduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const appReduced = useGame((s) => s.settings.reducedMotion);
  const reduced = sysReduced || appReduced;
  const n = slides.length;
  const go = useCallback((i: number) => setIndex(((i % n) + n) % n), [n]);
  const playing = !paused && !reduced && n > 1;
  const running = playing && !hover && !focusIn && !hidden;

  useEffect(() => {
    const on = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % n), INTERVAL);
    return () => clearTimeout(t);
  }, [running, index, n]);

  // swipe
  const start = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured on BotBay"
      className="relative overflow-hidden rounded-3xl lg:col-span-2"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusIn(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false);
      }}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('input, textarea, select')) return;
        if (e.key === 'ArrowRight') go(index + 1);
        else if (e.key === 'ArrowLeft') go(index - 1);
        else return;
        e.preventDefault();
      }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (start.current = null)}
    >
      <div className={cx('flex h-full', !reduced && 'transition-transform duration-500 ease-out')} style={{ transform: `translateX(-${index * 100}%)` }} aria-live={running ? 'off' : 'polite'}>
        {slides.map((s, i) => (
          <div
            key={s.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${n}: ${s.label}`}
            aria-hidden={i !== index}
            inert={i !== index}
            className={cx('relative flex min-h-[19rem] w-full shrink-0 flex-col justify-between overflow-hidden p-7 pb-16 sm:p-10 sm:pb-16', s.tone)}
          >
            <div className="pointer-events-none absolute -right-8 -bottom-10 text-white/10" aria-hidden>
              {s.art}
            </div>
            <div className="relative z-10 flex gap-6">
              <div className="max-w-lg flex-1">
                <p className="text-sm font-semibold opacity-90">{s.eyebrow}</p>
                <h2 className="mt-2 text-3xl leading-tight font-black tracking-tight sm:text-[2.6rem]">{s.title}</h2>
                <div className="mt-3 opacity-95">{s.body}</div>
                <div className="mt-6 flex flex-wrap gap-3">{s.actions}</div>
              </div>
              {s.picks && s.picks.length > 0 && (
                <ul className="hidden shrink-0 grid-cols-1 gap-2.5 self-center xl:grid" aria-label={`Featured ${s.label.toLowerCase()} listings`}>
                  {s.picks.slice(0, 3).map((L) => (
                    <li key={L.id}>
                      <Link
                        to={`/itm/${L.id}`}
                        className="flex w-56 items-center gap-3 rounded-xl bg-white/95 p-2 text-fg shadow-sm transition hover:bg-white dark:bg-surface-2/95 dark:hover:bg-surface-2"
                      >
                        <ItemImage desc={coverPhoto(L)} alt="" className="h-12 w-12 shrink-0 rounded-lg" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">{L.title}</span>
                          <span className="block text-sm font-bold">{money(L.price)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>

      {n > 1 && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 px-5 pb-4 sm:px-8">
          <div className="flex items-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className="grid h-6 place-items-center px-0.5"
                aria-label={`Show slide ${i + 1}: ${s.label}`}
                aria-current={i === index || undefined}
                onClick={() => go(i)}
              >
                <span className={cx('block h-2 rounded-full bg-white transition-all', i === index ? 'w-6 opacity-100' : 'w-2 opacity-50 hover:opacity-80')} />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {!reduced && (
              <button type="button" className="hero-ctl" aria-label={paused ? 'Play slideshow' : 'Pause slideshow'} onClick={() => setPaused((p) => !p)}>
                {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
              </button>
            )}
            <button type="button" className="hero-ctl" aria-label="Previous slide" onClick={() => go(index - 1)}>
              <ChevronLeft size={17} aria-hidden />
            </button>
            <button type="button" className="hero-ctl" aria-label="Next slide" onClick={() => go(index + 1)}>
              <ChevronRight size={17} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
