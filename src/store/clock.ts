import { create } from 'zustand';
import { useEffect, useState } from 'react';

/** Lightweight, non-persisted store that ticks the UI clock and world version. */
export const useClock = create<{ now: number; worldVersion: number; activeCount: number }>(() => ({
  now: Date.now(),
  worldVersion: 0,
  activeCount: 0,
}));

/** Current sim time, re-rendering at most every `everyMs`. */
export function useNow(everyMs = 1000): number {
  const now = useClock((s) => s.now);
  const [snap, setSnap] = useState(now);
  useEffect(() => {
    if (Math.abs(now - snap) >= everyMs || now < snap) setSnap(now);
  }, [now, snap, everyMs]);
  return snap;
}
