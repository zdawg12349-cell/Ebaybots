import { useEffect, useRef, useState } from 'react';
import { cx } from '../format';

/**
 * N separate digit boxes: auto-advance, backspace to the previous box, arrow keys,
 * and pasting a whole code into any box.
 */
export function CodeInput({
  length = 5,
  onChange,
  onComplete,
  disabled,
  invalid,
  autoFocus = true,
  label = 'Verification code',
}: {
  length?: number;
  onChange?: (code: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const [vals, setVals] = useState<string[]>(() => Array(length).fill(''));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const done = useRef(false);
  useEffect(() => {
    if (autoFocus) setTimeout(() => refs.current[0]?.focus(), 40);
  }, [autoFocus]);
  const commit = (next: string[]) => {
    setVals(next);
    const code = next.join('');
    onChange?.(code);
    if (code.length === length && /^\d+$/.test(code)) {
      if (!done.current) {
        done.current = true;
        onComplete?.(code);
      }
    } else done.current = false;
  };
  const fill = (from: number, digits: string) => {
    const next = [...vals];
    let i = from;
    for (const d of digits) {
      if (i >= length) break;
      next[i++] = d;
    }
    commit(next);
    refs.current[Math.min(i, length - 1)]?.focus();
  };
  return (
    <div className="flex justify-center gap-2 sm:gap-3" role="group" aria-label={label}>
      {vals.map((v, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={v}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          aria-label={`Digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          className={cx(
            'h-14 w-11 rounded-xl border-2 bg-surface text-center text-2xl font-bold tabular-nums transition outline-none focus:border-bb-teal focus:ring-4 focus:ring-bb-teal/15 sm:h-16 sm:w-14',
            invalid ? 'border-bb-red' : v ? 'border-fg-3' : 'border-line',
          )}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '');
            if (d.length > 1) return fill(i, d);
            const next = [...vals];
            next[i] = d;
            commit(next);
            if (d && i < length - 1) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !vals[i] && i > 0) {
              e.preventDefault();
              const next = [...vals];
              next[i - 1] = '';
              commit(next);
              refs.current[i - 1]?.focus();
            } else if (e.key === 'ArrowLeft' && i > 0) {
              e.preventDefault();
              refs.current[i - 1]?.focus();
            } else if (e.key === 'ArrowRight' && i < length - 1) {
              e.preventDefault();
              refs.current[i + 1]?.focus();
            }
          }}
          onPaste={(e) => {
            const d = e.clipboardData.getData('text').replace(/\D/g, '');
            if (!d) return;
            e.preventDefault();
            fill(d.length >= length ? 0 : i, d.slice(0, length));
          }}
        />
      ))}
    </div>
  );
}
