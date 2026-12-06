import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { create } from 'zustand';
import { createStore, get, set, del } from 'idb-keyval';
import { loadKey, saveKey, persistStore, SaveReadError } from './persist';

const raw = createStore('botbay-state', 'kv');
const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms));

describe('save safety', () => {
  it('loads what was saved and keeps a safety copy from the start of the session', async () => {
    await saveKey('k1', { coins: 5 });
    expect(await loadKey('k1')).toEqual({ coins: 5 });
    expect((await get('k1:prev', raw))?.data).toEqual({ coins: 5 });
  });

  it('nothing saved yet means a new game', async () => {
    expect(await loadKey('never-saved')).toBeUndefined();
  });

  it('falls back to the safety copy if the main save goes missing, and restores it', async () => {
    await saveKey('k2', { coins: 9 });
    await loadKey('k2');
    await del('k2', raw);
    expect(await loadKey('k2')).toEqual({ coins: 9 });
    expect((await get('k2', raw))?.data).toEqual({ coins: 9 });
  });

  it('refuses a save from a newer version instead of overwriting it', async () => {
    const newer = { v: 99, data: { coins: 1234 }, t: Date.now() };
    await set('k3', newer, raw);
    await expect(loadKey('k3')).rejects.toBeInstanceOf(SaveReadError);

    // a store wired to that key must not start autosaving over it
    const useS = create<{ coins: number }>(() => ({ coins: 0 }));
    const p = persistStore('k3', useS, (s) => s, undefined, 10);
    await expect(p.hydrate()).rejects.toBeInstanceOf(SaveReadError);
    useS.setState({ coins: 1 });
    await tick();
    expect(await get('k3', raw)).toEqual(newer);
  });

  it('autosaves changes once loaded', async () => {
    const useS = create<{ coins: number }>(() => ({ coins: 0 }));
    const p = persistStore('k4', useS, (s) => s, undefined, 10);
    await p.hydrate();
    useS.setState({ coins: 42 });
    await tick();
    expect(await loadKey('k4')).toEqual({ coins: 42 });
  });
});
