import { createStore, get, set, type UseStore } from 'idb-keyval';
import { getCategory, getItem } from '../catalog';
import { hashInts } from '../lib/rng';

/*
 * Stock photos from Wikimedia Commons (freely licensed), looked up once per leaf category
 * and cached in IndexedDB. Only the category search term is ever sent — never any player
 * data. Requests run one at a time with spacing, and failures back off. If nothing usable
 * is found (or the player turns web photos off) the app falls back to studio renders.
 */

export interface WebImage {
  thumb: string;
  full: string;
  page: string;
  title: string;
  artist: string;
  license: string;
  w: number;
  h: number;
}

interface Entry {
  at: number;
  images: WebImage[];
}

const API = 'https://commons.wikimedia.org/w/api.php';
const TTL = 30 * 86400000;
const EMPTY_TTL = 3 * 86400000;
const SPACING = 1100;

/** Hand-tuned Commons search terms per leaf (what a stock product photo would show). */
const QUERY: Record<string, string> = {
  phones: 'smartphone',
  tvs: 'television',
  cameras: 'digital camera',
  lenses: 'camera lens',
  headphones: 'headphones',
  earbuds: 'earbuds',
  speakers: 'bluetooth speaker',
  smartwatches: 'smartwatch',
  drones: 'drone',
  laptops: 'laptop',
  tablets: 'tablet',
  gpus: 'graphics card',
  monitors: 'computer monitor',
  keyboards: 'keyboard',
  mice: 'computer mouse',
  consoles: 'game console',
  handhelds: 'handheld',
  controllers: 'gamepad',
  games: 'cartridge',
  'retro-games': 'cartridge',
  'tcg-singles': 'trading card',
  'sports-cards': 'baseball card',
  'sealed-tcg': 'booster',
  'action-figures': 'action figure',
  comics: 'comic book',
  'vinyl-figures': 'vinyl figure',
  'mens-sneakers': 'sneakers',
  'womens-sneakers': 'sneakers',
  hoodies: 'hoodie',
  jackets: 'jacket',
  tshirts: 't-shirt',
  pants: 'jeans',
  handbags: 'handbag',
  backpacks: 'backpack',
  sunglasses: 'sunglasses',
  'luxury-watches': 'wristwatch',
  'everyday-watches': 'wristwatch',
  rings: 'ring',
  necklaces: 'necklace',
  'coffee-makers': 'espresso machine',
  blenders: 'blender',
  'air-fryers': 'air fryer',
  lamps: 'lamp',
  vases: 'vase',
  cookware: 'frying pan',
  'wall-clocks': 'wall clock',
  'power-tools': 'drill',
  'hand-tools': 'wrench',
  measuring: 'multimeter',
  wheels: 'alloy wheel',
  brakes: 'brake disc',
  'auto-lighting': 'headlight',
  'car-audio': 'car stereo',
  balls: 'basketball',
  rackets: 'tennis racket',
  weights: 'dumbbell',
  skateboards: 'skateboard',
  'building-sets': 'building blocks',
  plush: 'teddy bear',
  'robot-toys': 'toy robot',
  'rc-vehicles': 'rc car',
  'board-games': 'board game',
  'electric-guitars': 'electric guitar',
  'acoustic-guitars': 'acoustic guitar',
  'bass-guitars': 'bass guitar',
  synths: 'synthesizer',
  pedals: 'guitar effects pedal',
  microphones: 'microphone',
  books: 'book',
  vinyl: 'vinyl record',
  movies: 'dvd',
  paintings: 'painting',
  prints: 'print',
  photography: 'photograph',
  fragrances: 'perfume',
  skincare: 'cosmetics',
  supplements: 'vitamins',
  'hair-tools': 'hair dryer',
  'pet-beds': 'dog bed',
  'pet-toys': 'dog toy',
  'pet-feeders': 'pet bowl',
  'test-equipment': 'oscilloscope',
  'pos-printers': 'receipt printer',
  generators: 'generator',
  'us-coins': 'coin',
  'world-coins': 'coin',
  bullion: 'gold bar',
  'paper-money': 'banknote',
  'antique-clocks': 'clock',
  'antique-vases': 'vase',
  'antique-books': 'old book',
  'antique-cameras': 'camera',
};

const BAD = /\b(logo|icon|map|diagram|chart|flag|coat of arms|svg|drawing|sketch|schematic|screenshot|poster for|sign|graffiti|stamp|seal|portrait of|selfie|crowd|protest|street|building|church)\b/i;

let kv: UseStore | null = null;
function store(): UseStore {
  if (!kv) kv = createStore('botbay-web', 'images');
  return kv;
}

const memo = new Map<string, WebImage[] | null>();
const inflight = new Map<string, Promise<WebImage[] | null>>();
const backoffUntil = new Map<string, number>();
let lastRequest = 0;
let chain: Promise<unknown> = Promise.resolve();
let globalPause = 0;

/*
 * While a checkout page is open, no lookup may start: checkout pages make no network requests
 * at all. Lookups that were queued elsewhere wait here and resume once the player leaves.
 */
let held = false;
let release: (() => void) | null = null;
let heldUntil: Promise<void> = Promise.resolve();
export function holdNetwork(on: boolean): void {
  if (on === held) return;
  held = on;
  if (on) heldUntil = new Promise((r) => (release = r));
  else {
    release?.();
    release = null;
  }
}

function strip(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

async function fetchLeaf(leafId: string, plain = false): Promise<WebImage[]> {
  const leaf = getCategory(leafId);
  const term = QUERY[leafId] ?? leaf?.name ?? leafId;
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: plain ? `${term} filetype:bitmap` : `intitle:"${term}" filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '30',
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName',
    iiurlwidth: '960',
  });
  const wait = Math.max(0, lastRequest + SPACING - Date.now(), globalPause - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  while (held) await heldUntil;
  lastRequest = Date.now();
  const res = await fetch(`${API}?${params}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (res.status === 429) {
    globalPause = Date.now() + 60000;
    throw new Error('rate limited');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title: string;
          index?: number;
          imageinfo?: {
            url: string;
            thumburl?: string;
            descriptionurl: string;
            width: number;
            height: number;
            mime: string;
            extmetadata?: { Artist?: { value: string }; LicenseShortName?: { value: string } };
          }[];
        }
      >;
    };
  };
  const pages = Object.values(json.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out: WebImage[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || !ii.thumburl) continue;
    if (!/jpe?g|png|webp/.test(ii.mime)) continue;
    if (ii.width < 500 || ii.height < 380) continue;
    const ar = ii.width / ii.height;
    if (ar < 0.6 || ar > 2.0) continue;
    if (BAD.test(p.title)) continue;
    const stem = p.title.slice(5, 30).toLowerCase();
    if (out.some((o) => o.title.slice(0, 25).toLowerCase() === stem)) continue;
    out.push({
      thumb: ii.thumburl,
      full: ii.thumburl,
      page: ii.descriptionurl,
      title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''),
      artist: strip(ii.extmetadata?.Artist?.value ?? 'Unknown'),
      license: strip(ii.extmetadata?.LicenseShortName?.value ?? ''),
      w: ii.width,
      h: ii.height,
    });
    if (out.length >= 14) break;
  }
  return out;
}

/** Stock images for a leaf category (cached). Resolves null while unavailable. */
export function leafImages(leafId: string): Promise<WebImage[] | null> {
  if (memo.has(leafId)) return Promise.resolve(memo.get(leafId)!);
  const existing = inflight.get(leafId);
  if (existing) return existing;
  if ((backoffUntil.get(leafId) ?? 0) > Date.now()) return Promise.resolve(null);
  const p = (async () => {
    try {
      const cached = await get<Entry>(leafId, store());
      if (cached && Date.now() - cached.at < (cached.images.length ? TTL : EMPTY_TTL)) {
        memo.set(leafId, cached.images.length ? cached.images : null);
        return memo.get(leafId)!;
      }
    } catch {
      /* ignore */
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    // serialize network lookups
    const job = chain.then(async () => {
      const first = await fetchLeaf(leafId);
      return first.length >= 3 ? first : [...first, ...(await fetchLeaf(leafId, true))].slice(0, 14);
    });
    chain = job.catch(() => {});
    try {
      const images = await job;
      memo.set(leafId, images.length ? images : null);
      void set(leafId, { at: Date.now(), images } satisfies Entry, store()).catch(() => {});
      return images.length ? images : null;
    } catch {
      backoffUntil.set(leafId, Date.now() + 5 * 60000);
      return null;
    }
  })().finally(() => inflight.delete(leafId));
  inflight.set(leafId, p);
  return p;
}

/** Synchronous peek (for first paint). */
export function peekLeafImages(leafId: string): WebImage[] | null | undefined {
  return memo.get(leafId);
}

/** The deterministic stock photo for an item, if its category has any. */
export function pickStock(images: WebImage[], itemId: number): WebImage {
  const item = getItem(itemId);
  return images[hashInts(item.recipe.seed, 31) % images.length];
}
