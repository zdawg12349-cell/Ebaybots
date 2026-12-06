import { createStore, get, set, keys, clear, type UseStore } from 'idb-keyval';
import { specKey, unitKey, RENDER_VERSION, type Angle, type RenderSpec } from './spec';

/*
 * Render queue + caches. Components ask for a photo by spec; the service answers from
 * memory, then IndexedDB (blob cache), and only renders what's missing — one unit at a
 * time, newest requests first, skipping anything nobody is waiting for anymore.
 * three.js is loaded lazily the first time a render is actually needed.
 */

type Listener = (url: string | null) => void;

interface Job {
  key: string;
  spec: RenderSpec;
  listeners: Set<Listener>;
  priority: number;
  seq: number;
}

const MEM_MAX = 700;
const IDB_MAX = 3000;
const mem = new Map<string, string>(); // key -> object URL (LRU by insertion order)
const jobs = new Map<string, Job>();
const failed = new Set<string>();
let seq = 0;
let running = false;
let core: typeof import('./renderCore') | null = null;
let coreLoading: Promise<typeof import('./renderCore')> | null = null;
let idb: UseStore | null = null;
let idbChecked = false;
let supported: boolean | null = null;

function store(): UseStore {
  if (!idb) idb = createStore('botbay-renders', 'blobs');
  return idb;
}

async function idbHousekeeping(): Promise<void> {
  if (idbChecked) return;
  idbChecked = true;
  try {
    const ks = await keys(store());
    const stale = ks.some((k) => !String(k).startsWith(`v${RENDER_VERSION}:`));
    if (stale || ks.length > IDB_MAX) await clear(store());
  } catch {
    /* private mode etc. */
  }
}

function remember(key: string, url: string): void {
  if (mem.has(key)) mem.delete(key);
  mem.set(key, url);
  if (mem.size > MEM_MAX) {
    const oldest = mem.keys().next().value as string;
    const u = mem.get(oldest);
    mem.delete(oldest);
    // revoke later so any <img> currently decoding it can finish
    if (u) setTimeout(() => URL.revokeObjectURL(u), 30000);
  }
}

export function cachedRender(spec: RenderSpec): string | null {
  const k = specKey(spec);
  const u = mem.get(k);
  if (u) {
    mem.delete(k);
    mem.set(k, u);
  }
  return u ?? null;
}

export function canRender(): boolean {
  if (supported === null) {
    try {
      const c = document.createElement('canvas');
      supported = !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      supported = false;
    }
  }
  return supported;
}

/**
 * Ask for a photo. The listener is called with an object URL (or null on failure).
 * Returns an unsubscribe function — call it when the image leaves the screen.
 */
export function requestRender(spec: RenderSpec, fn: Listener, priority = 1): () => void {
  const key = specKey(spec);
  const hit = cachedRender(spec);
  if (hit) {
    fn(hit);
    return () => {};
  }
  if (failed.has(key) || !canRender()) {
    fn(null);
    return () => {};
  }
  let job = jobs.get(key);
  if (!job) {
    job = { key, spec, listeners: new Set(), priority, seq: ++seq };
    jobs.set(key, job);
    void lookupIdb(job);
  } else {
    job.priority = Math.max(job.priority, priority);
    job.seq = ++seq;
  }
  job.listeners.add(fn);
  return () => {
    job!.listeners.delete(fn);
  };
}

/** Promise form (used by the sell flow "photograph my item"). */
export function renderOnce(spec: RenderSpec): Promise<Blob | null> {
  return (async () => {
    try {
      const c = await loadCore();
      const [b] = await c.renderUnit(spec, [spec.angle]);
      return b ?? null;
    } catch (e) {
      console.warn('[render] failed', e);
      return null;
    }
  })();
}

export async function renderAngles(spec: Omit<RenderSpec, 'angle'>, angles: Angle[]): Promise<Blob[]> {
  const c = await loadCore();
  return c.renderUnit(spec, angles);
}

async function lookupIdb(job: Job): Promise<void> {
  await idbHousekeeping();
  try {
    const blob = await get<Blob>(job.key, store());
    if (blob) {
      finish(job.key, URL.createObjectURL(blob));
      return;
    }
  } catch {
    /* ignore */
  }
  (job as Job & { ready?: boolean }).ready = true;
  pump();
}

function finish(key: string, url: string | null): void {
  const job = jobs.get(key);
  jobs.delete(key);
  if (url) remember(key, url);
  else failed.add(key);
  job?.listeners.forEach((fn) => fn(url));
}

function loadCore(): Promise<typeof import('./renderCore')> {
  if (core) return Promise.resolve(core);
  if (!coreLoading) coreLoading = import('./renderCore').then((m) => (core = m));
  return coreLoading;
}

function nextJob(): Job | null {
  let best: Job | null = null;
  for (const j of jobs.values()) {
    if (!(j as Job & { ready?: boolean }).ready) continue;
    if (!j.listeners.size) continue;
    if (!best || j.priority > best.priority || (j.priority === best.priority && j.seq > best.seq)) best = j;
  }
  return best;
}

const idle: (cb: () => void) => void =
  typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? (cb) => (window as Window & { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback(cb, { timeout: 120 })
    : (cb) => setTimeout(cb, 16);

function pump(): void {
  if (running) return;
  const job = nextJob();
  if (!job) {
    // drop jobs nobody wants anymore
    for (const [k, j] of jobs) if (!j.listeners.size && (j as Job & { ready?: boolean }).ready) jobs.delete(k);
    return;
  }
  running = true;
  idle(() => void runUnit(job));
}

async function runUnit(first: Job): Promise<void> {
  try {
    const c = await loadCore();
    // batch every waiting angle of the same unit into one model build
    const uk = unitKey(first.spec);
    const batch = [...jobs.values()].filter((j) => (j as Job & { ready?: boolean }).ready && j.listeners.size && unitKey(j.spec) === uk);
    const angles = batch.map((j) => j.spec.angle);
    const blobs = await c.renderUnit(first.spec, angles);
    batch.forEach((j, i) => {
      const b = blobs[i];
      if (!b) return finish(j.key, null);
      finish(j.key, URL.createObjectURL(b));
      void set(j.key, b, store()).catch(() => {});
    });
  } catch (e) {
    console.warn('[render] unit failed', first.spec, e);
    finish(first.key, null);
  } finally {
    running = false;
    pump();
  }
}

/** Debug/testing: how many renders are waiting. */
export function queueSize(): number {
  return [...jobs.values()].filter((j) => j.listeners.size).length;
}
