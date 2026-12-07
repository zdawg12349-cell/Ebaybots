import { useEffect, useId, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X, Star, ChevronLeft, ChevronRight, Loader2, Info, ShieldCheck, Award, ChevronDown } from 'lucide-react';
import { cx, timeLeft, money } from '../format';
import { useScrollLock } from '../hooks';
import { useNow } from '../../store/clock';

/* ───────────────────────── Modal ───────────────────────── */

export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  footer,
  labelledBy,
  hideClose,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  footer?: ReactNode;
  labelledBy?: string;
  hideClose?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useScrollLock(open);
  // Callers usually pass an inline onClose, which is a new function on every render, and the
  // game clock re-renders pages every tick. Keeping it in a ref lets the focus effect below run
  // only when the dialog opens or closes, so it never pulls the cursor out of a field mid-typing.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => [...(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((x) => !x.hasAttribute('disabled'));
    const timer = setTimeout(() => {
      // never steal focus from a field the player has already clicked into
      if (el?.contains(document.activeElement)) return;
      const auto = el?.querySelector<HTMLElement>('[data-autofocus]');
      (auto ?? focusables()[0] ?? el)?.focus();
    }, 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
      if (e.key === 'Tab') {
        const f = focusables();
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  const w = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    full: 'max-w-6xl',
  }[size];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <div className="animate-fade absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? (title ? titleId : undefined)}
        tabIndex={-1}
        className={cx('animate-slide-up relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-2xl outline-none sm:m-4 sm:rounded-3xl', w)}
      >
        {(title || !hideClose) && (
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
            <h2 id={titleId} className="text-lg font-bold text-fg">
              {title}
            </h2>
            {!hideClose && (
              <button onClick={onClose} className="rounded-full p-1.5 text-fg-3 hover:bg-surface-3 hover:text-fg" aria-label="Close dialog">
                <X size={20} />
              </button>
            )}
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ───────────────────────── Tabs ───────────────────────── */

/**
 * A row of tabs. Follows the WAI-ARIA tabs pattern: only the selected tab is in the Tab
 * order, and the arrow keys (plus Home/End) move between tabs and select them.
 */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (next === null || tabs.length === 0) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    onChange(t.id);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${CSS.escape(t.id)}"]`)?.focus();
  };
  return (
    <div role="tablist" className={cx('scrollbar-none flex gap-1 overflow-x-auto border-b border-line', className)} onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          data-tab={t.id}
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={cx(
            '-mb-px shrink-0 border-b-2 px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition',
            value === t.id ? 'border-bb-teal text-fg' : 'border-transparent text-fg-3 hover:text-fg',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className={cx('ml-1.5 rounded-full px-1.5 py-0.5 text-[11px]', value === t.id ? 'bg-bb-teal-600 text-white' : 'bg-surface-3 text-fg-2')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────── Stars ───────────────────────── */

export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-0.5', className)} aria-label={`${value.toFixed(1)} out of 5 stars`} role="img">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-fg-3/40" strokeWidth={1.5} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star size={size} className="fill-bb-yellow text-bb-yellow" strokeWidth={1.5} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function StarInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const id = useId();
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const v = Math.min(5, Math.max(1, value + d));
    onChange(v);
    (e.currentTarget.querySelector(`[data-star="${v}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div className="flex items-center justify-between gap-3 sm:justify-start">
      <span id={id} className="min-w-36 text-sm text-fg-2">
        {label}
      </span>
      <div className="flex items-center gap-0.5" role="radiogroup" aria-labelledby={id} onKeyDown={onKey}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            data-star={i}
            tabIndex={value === i ? 0 : -1}
            aria-checked={value === i}
            aria-label={`${i} star${i > 1 ? 's' : ''}`}
            onClick={() => onChange(i)}
            className="rounded p-0.5"
          >
            <Star size={20} className={cx(i <= value ? 'fill-bb-yellow text-bb-yellow' : 'text-fg-3/50')} strokeWidth={1.5} />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── misc ───────────────────────── */

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cx('animate-spin', className)} aria-hidden />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-lg', className)} aria-hidden />;
}

/** `page`: the empty state is the whole page, so its title is the page's h1. */
export function EmptyState({ icon, title, body, action, page }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; page?: boolean }) {
  const H = page ? 'h1' : 'h3';
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      {icon && <div className="mb-3 rounded-full bg-surface-3 p-4 text-fg-3">{icon}</div>}
      <H className="text-base font-bold text-fg">{title}</H>
      {body && <p className="mt-1 max-w-md text-sm text-fg-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Countdown({ end, className, compact }: { end: number; className?: string; compact?: boolean }) {
  const now = useNow(1000);
  const ms = end - now;
  const urgent = ms > 0 && ms < 60000;
  const soon = ms > 0 && ms < 5 * 60000;
  return (
    <span className={cx('tabular-nums', urgent ? 'font-bold text-bb-red' : soon ? 'font-semibold text-bb-orange' : '', className)} aria-live={urgent ? 'polite' : 'off'}>
      {ms <= 0 ? 'Ended' : compact ? timeLeft(ms) : `${timeLeft(ms)} left`}
    </span>
  );
}

export function Toggle({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; id?: string }) {
  const autoId = useId();
  const tid = id ?? autoId;
  return (
    <label htmlFor={tid} className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-semibold text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-fg-3">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={tid} type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-11 rounded-full bg-surface-3 transition peer-checked:bg-bb-teal-600 peer-focus-visible:ring-2 peer-focus-visible:ring-bb-teal/40" />
        <span className="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

/**
 * A labelled form field. When `htmlFor` names the control, the control is marked
 * aria-invalid while there's an error, and the error (or the hint) is linked to it with
 * aria-describedby, so screen readers read it out when the field gets focus. Any
 * aria-describedby the control already has is kept.
 */
export function Field({ label, error, hint, children, htmlFor, className }: { label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; className?: string }) {
  const msgId = htmlFor ? `${htmlFor}-msg` : undefined;
  const hasMsg = !!error || (hint !== undefined && hint !== null && hint !== false);
  useEffect(() => {
    const el = htmlFor ? document.getElementById(htmlFor) : null;
    if (!el || !msgId) return;
    const own = (el.getAttribute('aria-describedby') ?? '').split(' ').filter((t) => t && t !== msgId);
    el.setAttribute('aria-describedby', [...own, ...(hasMsg ? [msgId] : [])].join(' '));
    if (!el.getAttribute('aria-describedby')) el.removeAttribute('aria-describedby');
    if (error) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
  }, [htmlFor, msgId, hasMsg, error]);
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={msgId} className="mt-1 text-xs font-medium text-bb-red" role="alert">
          {error}
        </p>
      ) : hasMsg ? (
        <p id={msgId} className="mt-1 text-xs text-fg-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  const nums: (number | '…')[] = [];
  const add = (n: number) => nums[nums.length - 1] !== n && nums.push(n);
  add(1);
  if (page > 3) nums.push('…');
  for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i++) add(i);
  if (page < pages - 2) nums.push('…');
  add(pages);
  return (
    <nav className="flex items-center justify-center gap-1" aria-label="Pagination">
      <button className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
        <ChevronLeft size={16} />
      </button>
      {nums.map((n, i) =>
        n === '…' ? (
          <span key={`e${i}`} className="px-2 text-fg-3">
            …
          </span>
        ) : (
          <button
            key={n}
            onClick={() => onPage(n)}
            aria-current={n === page ? 'page' : undefined}
            className={cx('h-9 min-w-9 rounded-full px-2 text-sm font-semibold', n === page ? 'bg-bb-ink text-white dark:bg-white dark:text-bb-ink' : 'text-fg-2 hover:bg-surface-3')}
          >
            {n}
          </button>
        ),
      )}
      <button className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="scrollbar-none overflow-x-auto text-xs text-fg-3">
      <ol className="flex items-center gap-1 whitespace-nowrap">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={12} aria-hidden />}
            {it.to ? (
              <Link to={it.to} className="hover:text-fg hover:underline">
                {it.label}
              </Link>
            ) : (
              <span className="text-fg-2" aria-current="page">
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function InfoTip({ text, className }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={cx('relative inline-flex', className)}>
      <button
        type="button"
        className="text-fg-3 hover:text-fg"
        aria-label={text}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <Info size={14} />
      </button>
      {open && (
        <span role="tooltip" className="animate-fade absolute bottom-full left-1/2 z-50 mb-2 w-56 -translate-x-1/2 rounded-lg bg-bb-ink px-3 py-2 text-xs font-normal text-white shadow-lg">
          {text}
        </span>
      )}
    </span>
  );
}

export function TopRatedBadge({ small }: { small?: boolean }) {
  return (
    <span className={cx('badge bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20 dark:text-violet-200', small && 'px-1 text-[10px]')} title="Top Rated Seller: fast shipping, great service">
      <Award size={small ? 11 : 12} /> Top Rated
    </span>
  );
}

export function TopRatedPlusBadge({ small }: { small?: boolean }) {
  return (
    <span
      className={cx('badge bg-bb-violet text-white dark:bg-violet-200 dark:text-violet-950', small && 'px-1 text-[10px]')}
      title="Top Rated Plus: a Top Rated seller with fast handling and 30-day returns"
    >
      <Award size={small ? 11 : 12} /> Top Rated Plus
    </span>
  );
}

export function AuthBadge({ small }: { small?: boolean }) {
  return (
    <span
      className={cx('badge bg-bb-teal-50 text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal-100', small && 'px-1 text-[10px]')}
      title="Authenticity Guarantee: verified by independent authenticators"
    >
      <ShieldCheck size={small ? 11 : 12} /> Authenticity Guarantee
    </span>
  );
}

export function Money({ v, className, cents = true }: { v: number; className?: string; cents?: boolean }) {
  return <span className={cx('tabular-nums', className)}>{money(v, { cents })}</span>;
}

export function Disclosure({ title, children, defaultOpen = false, className }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={cx('border-b border-line', className)}>
      <button className="flex w-full items-center justify-between py-3 text-left text-sm font-bold text-fg" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {title}
        <ChevronDown size={16} className={cx('transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="pb-3">
          {children}
        </div>
      )}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-fg-2">{children}</kbd>;
}

/** A thin progress bar. `label` names it for screen readers; `valueText` reads out the value in words (e.g. "3 of 10"). */
export function Progress({ value, label, valueText, className, color = 'bg-bb-teal-600' }: { value: number; label: string; valueText?: string; className?: string; color?: string }) {
  const pctValue = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      className={cx('h-2 overflow-hidden rounded-full bg-surface-3', className)}
      role="progressbar"
      aria-label={label}
      aria-valuenow={pctValue}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={valueText}
    >
      <div className={cx('h-full rounded-full transition-all duration-500', color)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-3 flex items-end justify-between gap-4">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SimNotice({ className }: { className?: string }) {
  return <p className={cx('text-xs text-fg-3', className)}>BotBay is a simulation: every buyer and seller is a bot and all money is fake.</p>;
}
