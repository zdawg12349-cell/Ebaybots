import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import { onToast, type Toast } from '../../store/game';
import { cx } from '../format';

const ICON = { info: Info, success: CheckCircle2, warn: AlertTriangle, error: XCircle };
const TONE = {
  info: 'text-sky-600 dark:text-sky-300',
  success: 'text-bb-green',
  warn: 'text-amber-600 dark:text-amber-300',
  error: 'text-bb-red',
};

export function Toaster() {
  const [items, setItems] = useState<(Toast & { leaving?: boolean })[]>([]);
  const nav = useNavigate();
  useEffect(
    () =>
      onToast((t) => {
        setItems((xs) => [t, ...xs.filter((x) => !(x.title === t.title && x.body === t.body))].slice(0, 4));
        setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), t.kind === 'error' || t.kind === 'warn' ? 6500 : 4500);
      }),
    [],
  );
  const dismiss = (id: number) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 left-3 z-[90] flex flex-col items-end gap-2 sm:left-auto" aria-live="polite" aria-relevant="additions">
      {items.map((t) => {
        const I = ICON[t.kind];
        return (
          <div key={t.id} role="status" className="animate-slide-up pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-2xl">
            <I size={20} className={cx('mt-0.5 shrink-0', TONE[t.kind])} aria-hidden />
            <button
              className={cx('min-w-0 flex-1 text-left', !t.link && 'cursor-default')}
              onClick={() => {
                if (t.link) {
                  nav(t.link);
                  dismiss(t.id);
                }
              }}
            >
              <div className="text-sm font-semibold text-fg">{t.title}</div>
              {t.body && <div className="mt-0.5 line-clamp-2 text-xs text-fg-2">{t.body}</div>}
              {t.link && <div className="mt-1 text-xs font-semibold text-bb-teal">View</div>}
            </button>
            <button onClick={() => dismiss(t.id)} className="rounded-full p-1 text-fg-3 hover:bg-surface-3 hover:text-fg" aria-label="Dismiss notification">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
