import { createStore, get, set, del, clear, entries, setMany, type UseStore } from 'idb-keyval';
import type { StoreApi, UseBoundStore } from 'zustand';

/**
 * Local-only persistence. Every piece of player state is written to IndexedDB in this
 * browser and nowhere else. Nothing is ever sent over the network.
 */

const SCHEMA_VERSION = 1;

let kv: UseStore | null = null;
let photos: UseStore | null = null;

function kvStore(): UseStore {
  if (!kv) kv = createStore('botbay-state', 'kv');
  return kv;
}
function photoStore(): UseStore {
  if (!photos) photos = createStore('botbay-photos', 'photos');
  return photos;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Set once the player erases their data, so nothing in memory can be written back. */
let disabled = false;
const pending = new Map<string, unknown>();
/** Writes that have started but not yet committed. A page closing mid-write would lose them. */
const inflight = new Map<string, { data: unknown; t: number }>();

const LS_PREFIX = 'botbay-pending:';

type Envelope<T> = { v: number; data: T; t?: number };

function readLsPending<T>(key: string): Envelope<T> | undefined {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as Envelope<T>) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Thrown when a save exists but can't be read. Boot stops instead of starting a fresh game,
 * because a fresh game would autosave over the player's real one.
 */
export class SaveReadError extends Error {}

const PREV = ':prev';

/**
 * Load a saved value. Returns undefined only when nothing was ever saved under `key`.
 * On every successful load the save is also copied to `key:prev`, a safety copy from the
 * start of this session that is used if the main copy ever goes missing.
 */
export async function loadKey<T>(key: string): Promise<T | undefined> {
  let raw: Envelope<T> | undefined;
  let prev: Envelope<T> | undefined;
  try {
    [raw, prev] = await Promise.all([get<Envelope<T>>(key, kvStore()), get<Envelope<T>>(key + PREV, kvStore())]);
  } catch (e) {
    console.warn('[persist] load failed', key, e);
    throw new SaveReadError('Your save couldn’t be read just now. Nothing was changed or overwritten: reload the page to try again.');
  }
  if (raw && raw.v > SCHEMA_VERSION) {
    // saved by a newer build (another tab already updated); never downgrade or overwrite it
    throw new SaveReadError('Your save was made by a newer version of BotBay. Reload the page to get the update.');
  }
  // A snapshot written synchronously while the page was closing wins if it is newer
  const ls = readLsPending<T>(key);
  let best: Envelope<T> | undefined = raw?.v === SCHEMA_VERSION ? raw : undefined;
  if (ls && ls.v === SCHEMA_VERSION && (!best || (ls.t ?? 0) > (best.t ?? 0))) best = ls;
  if (!best && prev?.v === SCHEMA_VERSION) best = prev;
  if (!best) return undefined;
  if (best !== raw) await saveKey(key, best.data, best.t);
  try {
    await set(key + PREV, { v: SCHEMA_VERSION, data: best.data, t: best.t }, kvStore());
  } catch {
    /* the safety copy is best-effort */
  }
  return best.data;
}

export async function saveKey<T>(key: string, data: T, t = Date.now()): Promise<void> {
  if (disabled) return;
  const prev = inflight.get(key);
  if (!prev || prev.t <= t) inflight.set(key, { data, t });
  try {
    await set(key, { v: SCHEMA_VERSION, data, t }, kvStore());
    if (disabled) return;
    const ls = readLsPending(key);
    if (ls && (ls.t ?? 0) <= t) localStorage.removeItem(LS_PREFIX + key);
  } catch (e) {
    console.warn('[persist] save failed', key, e);
  } finally {
    if (inflight.get(key)?.t === t) inflight.delete(key);
  }
}

/** Throttled save: writes at most once every `ms` with the latest data (never starves). */
export function saveKeyDebounced<T>(key: string, data: T, ms = 400): void {
  if (disabled) return;
  pending.set(key, data);
  if (timers.has(key)) return;
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      const d = pending.get(key);
      pending.delete(key);
      void saveKey(key, d);
    }, ms),
  );
}

/**
 * Flush all pending debounced writes immediately (used on page hide). IndexedDB writes may
 * not finish while a page is being torn down, so a synchronous localStorage snapshot is
 * written first and reconciled on the next load. Still local to this browser only.
 */
export function flushPending(): void {
  if (disabled) return;
  const t = Date.now();
  // anything not yet safely committed: queued (debounced) writes, and writes still in flight
  const keys = new Set<string>([...timers.keys(), ...inflight.keys()]);
  for (const key of keys) {
    const tm = timers.get(key);
    if (tm) clearTimeout(tm);
    const data = pending.has(key) ? pending.get(key) : inflight.get(key)!.data;
    try {
      localStorage.setItem(LS_PREFIX + key, JSON.stringify({ v: SCHEMA_VERSION, data, t }));
    } catch {
      /* quota or non-serialisable: fall back to IndexedDB only */
    }
    void saveKey(key, data, t);
  }
  timers.clear();
  pending.clear();
}

export async function savePhoto(id: string, blob: Blob): Promise<void> {
  await set(id, blob, photoStore());
}
export async function loadPhoto(id: string): Promise<Blob | undefined> {
  return get<Blob>(id, photoStore());
}
export async function deletePhoto(id: string): Promise<void> {
  await del(id, photoStore());
}

/**
 * Delete the session-start safety copy of `key`, so data the player chose to forget (saved
 * checkout details) doesn't live on in it. The next load makes a fresh copy.
 */
export async function dropSafetyCopy(key: string): Promise<void> {
  try {
    await del(key + PREV, kvStore());
  } catch {
    /* ignore */
  }
}

/** Every stored photo (the player's listing photos, studio shots and inspection screenshots). */
export async function allPhotos(): Promise<[string, Blob][]> {
  return (await entries<string, Blob>(photoStore())).filter(([, b]) => b instanceof Blob);
}
export async function putPhotos(list: [string, Blob][]): Promise<void> {
  if (list.length) await setMany(list, photoStore());
}

/**
 * Ask the browser to keep BotBay's data even when the device runs low on space. Without this
 * Chrome may quietly evict a site's storage, which on small-disk laptops (Chromebooks) can
 * happen. Chrome grants it automatically for sites that are bookmarked, installed, or used often.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function wipeEverything(): Promise<void> {
  disabled = true;
  for (const [, tm] of timers) clearTimeout(tm);
  timers.clear();
  pending.clear();
  inflight.clear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(LS_PREFIX)) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
  await clear(kvStore());
  await clear(photoStore());
}

type Persistable<S> = UseBoundStore<StoreApi<S>>;

/**
 * Wire a zustand store to IndexedDB. `pick` chooses which slice to persist (functions are
 * never persisted). Returns a hydrate function to call once at boot.
 */
export function persistStore<S extends object, P extends object>(
  key: string,
  store: Persistable<S>,
  pick: (s: S) => P,
  merge?: (saved: P) => Partial<S>,
  debounceMs = 600,
): { hydrate: () => Promise<void> } {
  let hydrated = false;
  store.subscribe((s) => {
    if (!hydrated) return;
    saveKeyDebounced(key, pick(s), debounceMs);
  });
  return {
    hydrate: async () => {
      const data = await loadKey<P>(key);
      if (data) store.setState(merge ? merge(data) : (data as unknown as Partial<S>));
      hydrated = true;
    },
  };
}

/** Deep-merge saved data over defaults so newly added fields get default values. */
export function mergeDefaults<T>(defaults: T, saved: unknown): T {
  if (saved === undefined || saved === null) return defaults;
  if (Array.isArray(defaults) || typeof defaults !== 'object' || defaults === null) return saved as T;
  if (typeof saved !== 'object' || Array.isArray(saved)) return defaults;
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
  for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
    const d = (defaults as Record<string, unknown>)[k];
    out[k] = d !== undefined && typeof d === 'object' && d !== null && !Array.isArray(d) ? mergeDefaults(d, v) : v;
  }
  return out as T;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPending);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPending();
  });
}
