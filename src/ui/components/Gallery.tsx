import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X, Expand, ZoomIn } from 'lucide-react';
import type { PhotoDesc } from '../../images/photos';
import { photoKey } from '../../images/photos';
import { ANGLE_LABEL } from '../../render/spec';
import { ItemImage, usePhoto } from './ItemImage';
import { useScrollLock } from '../hooks';
import { cx } from '../format';

function caption(d: PhotoDesc, i: number, n: number): string {
  if (d.kind === 'stock') return `Stock photo · ${i + 1} of ${n}`;
  if (d.kind === 'upload') return `Seller photo · ${i + 1} of ${n}`;
  return `${ANGLE_LABEL[d.spec.angle]} · ${i + 1} of ${n}`;
}

/** Main image with hover zoom (desktop), thumbnails, keyboard nav and a full-screen lightbox. */
export function Gallery({ photos, title, localOnly }: { photos: PhotoDesc[]; title: string; localOnly?: boolean }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState(false);
  const n = photos.length;
  useEffect(() => setI(0), [photos.map(photoKey).join('|')]);
  const cur = photos[Math.min(i, n - 1)];
  const go = (d: number) => setI((x) => (x + d + n) % n);
  return (
    <div className="flex flex-col-reverse gap-3 md:flex-row">
      {n > 1 && (
        <div className="scrollbar-none flex gap-2 overflow-x-auto md:max-h-[560px] md:flex-col md:overflow-y-auto" role="tablist" aria-label="Photos">
          {photos.map((p, k) => (
            <button
              key={photoKey(p) + k}
              role="tab"
              aria-selected={k === i}
              aria-label={caption(p, k, n)}
              onClick={() => setI(k)}
              onMouseEnter={() => setI(k)}
              className={cx(
                'relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition',
                k === i ? 'border-bb-ink dark:border-white' : 'border-transparent opacity-80 hover:opacity-100',
              )}
            >
              <ItemImage desc={p} alt="" size="full" className="h-full w-full" localOnly={localOnly} priority={2} />
            </button>
          ))}
        </div>
      )}
      <div className="relative min-w-0 flex-1">
        <ZoomImage desc={cur} alt={`${title} — ${caption(cur, i, n)}`} onOpen={() => setBox(true)} localOnly={localOnly} />
        {n > 1 && (
          <>
            <button
              onClick={() => go(-1)}
              className="absolute top-1/2 left-3 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-bb-ink shadow-lg hover:bg-white"
              aria-label="Previous photo"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              onClick={() => go(1)}
              className="absolute top-1/2 right-3 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-bb-ink shadow-lg hover:bg-white"
              aria-label="Next photo"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">{caption(cur, i, n)}</div>
        <button
          onClick={() => setBox(true)}
          className="absolute top-3 right-3 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-bb-ink shadow-lg hover:bg-white"
          aria-label="Open full-screen gallery"
        >
          <Expand size={18} />
        </button>
      </div>
      {box && <Lightbox photos={photos} index={i} onIndex={setI} onClose={() => setBox(false)} title={title} localOnly={localOnly} />}
    </div>
  );
}

function ZoomImage({ desc, alt, onOpen, localOnly }: { desc: PhotoDesc; alt: string; onOpen: () => void; localOnly?: boolean }) {
  const p = usePhoto(desc, 'full', { localOnly, priority: 3 });
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };
  return (
    <div
      ref={ref}
      className="group relative aspect-square cursor-zoom-in overflow-hidden rounded-3xl bg-surface-3"
      onMouseMove={onMove}
      onMouseLeave={() => setZoom(null)}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      aria-label={`${alt}. Open full screen`}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
    >
      {!p.url && !p.failed && <div className="skeleton absolute inset-0" />}
      {p.url && <img src={p.url} alt={alt} referrerPolicy="no-referrer" onError={p.onError} className="absolute inset-0 h-full w-full object-contain" draggable={false} />}
      {p.url && zoom && (
        <div
          className="pointer-events-none absolute inset-0 hidden bg-no-repeat md:block"
          style={{ backgroundImage: `url("${p.url}")`, backgroundSize: '220%', backgroundPosition: `${zoom.x}% ${zoom.y}%`, backgroundColor: 'var(--surface-3)' }}
          aria-hidden
        />
      )}
      {p.url && !zoom && (
        <span className="pointer-events-none absolute right-3 bottom-3 hidden items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100 md:inline-flex">
          <ZoomIn size={13} /> Hover to zoom
        </span>
      )}
      {p.credit && (
        <a
          href={p.credit.page}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 left-3 max-w-[70%] truncate rounded-full bg-black/45 px-2.5 py-1 text-[10px] text-white/90 hover:bg-black/60"
          title={`${p.credit.title} — ${p.credit.artist}${p.credit.license ? ` (${p.credit.license})` : ''}, via Wikimedia Commons`}
        >
          Photo: {p.credit.artist || 'Wikimedia Commons'}
          {p.credit.license ? ` · ${p.credit.license}` : ''}
        </a>
      )}
    </div>
  );
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  title,
  localOnly,
}: {
  photos: PhotoDesc[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  title: string;
  localOnly?: boolean;
}) {
  useScrollLock(true);
  const n = photos.length;
  const [scale, setScale] = useState(1);
  const closeRef = useRef<HTMLButtonElement>(null);
  // latest props in a ref, so the key handler and the initial focus are set up once, not on every render
  const live = useRef({ index, n, onClose, onIndex });
  live.current = { index, n, onClose, onIndex };
  useEffect(() => {
    closeRef.current?.focus();
    const h = (e: KeyboardEvent) => {
      const { index, n, onClose, onIndex } = live.current;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % n);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + n) % n);
      if (e.key === '+' || e.key === '=') setScale((s) => Math.min(3, s + 0.5));
      if (e.key === '-') setScale((s) => Math.max(1, s - 0.5));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => setScale(1), [index]);
  const cur = photos[index];
  const p = usePhoto(cur, 'full', { localOnly, priority: 3 });
  return createPortal(
    <div className="animate-fade fixed inset-0 z-[95] flex flex-col bg-black/95 text-white" role="dialog" aria-modal="true" aria-label={`Photo gallery: ${title}`}>
      <div className="flex items-center justify-between px-4 py-3">
        <span className="truncate pr-4 text-sm text-white/80">
          {title} · {caption(cur, index, n)}
        </span>
        <div className="flex items-center gap-2">
          <button className="rounded-full px-3 py-1.5 text-sm hover:bg-white/10" onClick={() => setScale((s) => (s > 1 ? 1 : 2))} aria-label={scale > 1 ? 'Zoom out' : 'Zoom in'}>
            {scale > 1 ? 'Zoom out' : 'Zoom in'}
          </button>
          <button ref={closeRef} onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Close gallery">
            <X size={22} />
          </button>
        </div>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-auto" onClick={onClose}>
        {!p.url && !p.failed && <div className="h-16 w-16 animate-spin rounded-full border-4 border-white/20 border-t-white" />}
        {p.url && (
          <img
            src={p.url}
            alt={`${title} — ${caption(cur, index, n)}`}
            referrerPolicy="no-referrer"
            onError={p.onError}
            onClick={(e) => {
              e.stopPropagation();
              setScale((s) => (s > 1 ? 1 : 2));
            }}
            className={cx('max-h-full max-w-full object-contain transition-transform duration-200', scale > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in')}
            style={{ transform: `scale(${scale})` }}
          />
        )}
        {n > 1 && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onIndex((index - 1 + n) % n);
              }}
              className="absolute top-1/2 left-4 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              aria-label="Previous photo"
            >
              <ChevronLeft size={26} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onIndex((index + 1) % n);
              }}
              className="absolute top-1/2 right-4 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              aria-label="Next photo"
            >
              <ChevronRight size={26} />
            </button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="scrollbar-none flex justify-center gap-2 overflow-x-auto px-4 py-3">
          {photos.map((ph, k) => (
            <button
              key={photoKey(ph) + k}
              onClick={() => onIndex(k)}
              className={cx('h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2', k === index ? 'border-white' : 'border-transparent opacity-60 hover:opacity-100')}
              aria-label={caption(ph, k, n)}
              aria-current={k === index || undefined}
            >
              <ItemImage desc={ph} alt="" size="full" className="h-full w-full" localOnly={localOnly} />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
