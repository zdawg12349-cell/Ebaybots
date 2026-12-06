import { useMemo, useRef, useState } from 'react';
import { Check, RefreshCw, Headphones, Watch, Guitar, Camera, Gamepad2, Smartphone, Footprints, Bike, Laptop, Shirt, Lamp, Coffee, type LucideIcon } from 'lucide-react';
import { cx } from '../format';

/*
 * BotCheck — BotBay's (original, tongue-in-cheek) human-verification widget. Click
 * "I'm not a bot"; if the "risk score" is high you get a quick picture challenge.
 * Entirely local: nothing is sent anywhere.
 */

const ICONS: [string, LucideIcon][] = [
  ['headphones', Headphones],
  ['watches', Watch],
  ['guitars', Guitar],
  ['cameras', Camera],
  ['game controllers', Gamepad2],
  ['phones', Smartphone],
  ['shoes', Footprints],
  ['bikes', Bike],
  ['laptops', Laptop],
  ['shirts', Shirt],
  ['lamps', Lamp],
  ['coffee cups', Coffee],
];

function makeChallenge(seed: number) {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const target = Math.floor(rnd() * ICONS.length);
  const tiles: number[] = [];
  const nTarget = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < 9; i++) tiles.push(-1);
  let placed = 0;
  while (placed < nTarget) {
    const i = Math.floor(rnd() * 9);
    if (tiles[i] === -1) {
      tiles[i] = target;
      placed++;
    }
  }
  for (let i = 0; i < 9; i++) {
    if (tiles[i] !== -1) continue;
    let k = Math.floor(rnd() * ICONS.length);
    if (k === target) k = (k + 1) % ICONS.length;
    tiles[i] = k;
  }
  return { target, tiles, rot: tiles.map(() => Math.floor(rnd() * 40) - 20) };
}

export function BotCheck({ onVerified, verified }: { onVerified: () => void; verified: boolean }) {
  const [state, setState] = useState<'idle' | 'checking' | 'challenge' | 'done'>(verified ? 'done' : 'idle');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [err, setErr] = useState('');
  const moves = useRef(0);
  const ch = useMemo(() => makeChallenge(seed), [seed]);
  const start = () => {
    if (state !== 'idle') return;
    setState('checking');
    setTimeout(() => {
      // lots of natural pointer movement → low risk → instant pass
      if (moves.current > 25 && Math.random() < 0.6) {
        setState('done');
        onVerified();
      } else setState('challenge');
    }, 900);
  };
  const verify = () => {
    const correct = ch.tiles.map((t, i) => (t === ch.target ? i : -1)).filter((i) => i >= 0);
    const ok = correct.length === sel.size && correct.every((i) => sel.has(i));
    if (ok) {
      setState('done');
      onVerified();
    } else {
      setErr('Please try again.');
      setSel(new Set());
      setSeed((x) => x + 7);
    }
  };
  return (
    <div className="w-full max-w-sm rounded-xl border border-line bg-surface-2 p-3 shadow-sm" onPointerMove={() => (moves.current += 1)}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={state === 'done'}
          aria-label="I'm not a bot"
          onClick={start}
          disabled={state === 'done'}
          className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-md border-2 bg-surface transition', state === 'done' ? 'border-bb-green' : 'border-fg-3 hover:border-bb-teal')}
        >
          {state === 'checking' && <span className="h-4 w-4 animate-spin rounded-full border-2 border-bb-teal border-t-transparent" />}
          {state === 'done' && <Check size={18} className="text-bb-green" strokeWidth={3} />}
        </button>
        <span className="flex-1 text-sm font-medium text-fg">{state === 'done' ? 'Verified: you’re a human' : 'I’m not a bot'}</span>
        <span className="text-right text-[9px] leading-tight text-fg-3">
          <span className="block font-bold text-bb-teal">BotCheck</span>
          Privacy · Local only
        </span>
      </div>
      {state === 'challenge' && (
        <div className="animate-fade mt-3 rounded-lg border border-line bg-surface p-2">
          <div className="rounded-md bg-bb-teal-600 px-3 py-2 text-white">
            <div className="text-xs">Select all squares with</div>
            <div className="text-lg leading-tight font-bold">{ICONS[ch.target][0]}</div>
            <div className="text-[11px] text-white/80">Click verify once there are none left.</div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1" role="group" aria-label={`Select all squares with ${ICONS[ch.target][0]}`}>
            {ch.tiles.map((t, i) => {
              const [name, I] = ICONS[t];
              const on = sel.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={name}
                  onClick={() => {
                    setErr('');
                    const n = new Set(sel);
                    if (on) n.delete(i);
                    else n.add(i);
                    setSel(n);
                  }}
                  className={cx('relative grid aspect-square place-items-center rounded bg-gradient-to-br from-surface-3 to-surface-2 transition', on && 'scale-90 ring-2 ring-bb-teal')}
                >
                  <I size={30} className="text-fg-2" style={{ transform: `rotate(${ch.rot[i]}deg)` }} aria-hidden />
                  {on && (
                    <span className="absolute top-1 left-1 grid h-4 w-4 place-items-center rounded-full bg-bb-teal-600 text-white">
                      <Check size={11} strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <button type="button" className="rounded-full p-1.5 text-fg-3 hover:bg-surface-3" onClick={() => (setSeed((x) => x + 13), setSel(new Set()))} aria-label="New challenge">
              <RefreshCw size={16} />
            </button>
            {err && <span className="text-xs font-semibold text-bb-red">{err}</span>}
            <button type="button" className="btn-primary btn-sm" onClick={verify}>
              Verify
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
