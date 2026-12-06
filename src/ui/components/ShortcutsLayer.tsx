import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, Kbd } from './ui';

export const SHORTCUTS: [string, string][] = [
  ['/', 'Focus the search box'],
  ['g then h', 'Go home'],
  ['g then c', 'Go to cart'],
  ['g then w', 'Go to Watchlist'],
  ['g then m', 'Go to My BotBay'],
  ['g then s', 'Sell an item'],
  ['g then n', 'Notifications'],
  ['g then i', 'Inventory'],
  ['?', 'Show keyboard shortcuts'],
  ['Esc', 'Close dialogs and menus'],
  ['← →', 'Browse photos in a gallery / lightbox'],
  ['Space', 'Unboxing: next step'],
  ['S', 'Unboxing: skip to the inspection'],
  ['F', 'Unboxing: flashlight'],
  ['M', 'Unboxing: mute sounds'],
  ['P', 'Unboxing: take a screenshot of the inspection'],
];

const GO: Record<string, string> = { h: '/', c: '/cart', w: '/my/watchlist', m: '/my', s: '/sell', n: '/my/notifications', i: '/my/inventory', b: '/my/bids' };

export function ShortcutsLayer() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const gAt = useRef(0);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        setOpen(true);
        return;
      }
      if (e.key === 'g') {
        gAt.current = Date.now();
        return;
      }
      if (Date.now() - gAt.current < 1200 && GO[e.key]) {
        gAt.current = 0;
        nav(GO[e.key]);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [nav]);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard shortcuts" size="sm">
      <ul className="divide-y divide-line">
        {SHORTCUTS.map(([k, d]) => (
          <li key={k} className="flex items-center justify-between py-2 text-sm">
            <span className="text-fg-2">{d}</span>
            <span className="flex gap-1">
              {k.split(' then ').map((x) => (
                <Kbd key={x}>{x}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
