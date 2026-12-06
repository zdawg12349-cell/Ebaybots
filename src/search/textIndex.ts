import { getCatalog } from '../catalog';

/**
 * Token index over the 16k item types with prefix + typo-tolerant (Damerau–Levenshtein)
 * matching. Listings are found through their item type, so searching 30k+ listings is
 * an item-type lookup plus one linear filter pass.
 */

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'with', 'for', 'in', 'on', 'by', 'to', 'w', '-', '&']);

const LEAF_SYNONYMS: Record<string, string[]> = {
  phones: ['phone', 'smartphone', 'cell', 'mobile', 'cellphone'],
  tvs: ['tv', 'television', 'oled', 'smart tv', '4k'],
  cameras: ['camera', 'photo', 'mirrorless', 'dslr'],
  lenses: ['lens', 'glass', 'camera lens'],
  headphones: ['headphones', 'headset', 'cans', 'audio'],
  earbuds: ['earbuds', 'earphones', 'buds', 'wireless'],
  speakers: ['speaker', 'bluetooth speaker', 'soundbar', 'audio'],
  smartwatches: ['smartwatch', 'watch', 'fitness tracker', 'wearable'],
  drones: ['drone', 'quadcopter', 'uav'],
  laptops: ['laptop', 'notebook', 'computer', 'pc'],
  tablets: ['tablet', 'ereader', 'e-reader', 'pad'],
  gpus: ['gpu', 'graphics card', 'video card', 'graphics'],
  monitors: ['monitor', 'display', 'screen'],
  keyboards: ['keyboard', 'mechanical'],
  mice: ['mouse', 'mice', 'gaming mouse'],
  consoles: ['console', 'game console', 'gaming', 'video game console'],
  handhelds: ['handheld', 'portable console'],
  controllers: ['controller', 'gamepad', 'joystick', 'pad'],
  games: ['game', 'video game', 'games'],
  'retro-games': ['retro', 'cartridge', 'cart', 'vintage game', 'game'],
  'tcg-singles': ['card', 'cards', 'tcg', 'trading card', 'holo', 'graded', 'slab'],
  'sports-cards': ['card', 'cards', 'sports card', 'rookie', 'graded', 'slab', 'rc'],
  'sealed-tcg': ['booster', 'box', 'sealed', 'tcg', 'packs'],
  'action-figures': ['figure', 'action figure', 'toy'],
  comics: ['comic', 'comics', 'comic book'],
  'vinyl-figures': ['vinyl figure', 'figure', 'collectible'],
  'mens-sneakers': ['sneakers', 'shoes', 'kicks', 'trainers', 'mens'],
  'womens-sneakers': ['sneakers', 'shoes', 'kicks', 'trainers', 'womens'],
  hoodies: ['hoodie', 'sweatshirt', 'sweater', 'pullover'],
  jackets: ['jacket', 'coat', 'outerwear'],
  tshirts: ['tshirt', 't-shirt', 'tee', 'shirt'],
  pants: ['pants', 'jeans', 'trousers', 'denim'],
  handbags: ['handbag', 'purse', 'bag', 'designer', 'luxury'],
  backpacks: ['backpack', 'bag', 'rucksack'],
  sunglasses: ['sunglasses', 'shades', 'glasses'],
  'luxury-watches': ['watch', 'luxury watch', 'automatic', 'wristwatch', 'timepiece'],
  'everyday-watches': ['watch', 'wristwatch', 'quartz'],
  rings: ['ring', 'diamond', 'engagement', 'jewelry'],
  necklaces: ['necklace', 'pendant', 'chain', 'jewelry'],
  'coffee-makers': ['coffee', 'espresso', 'coffee maker', 'brewer'],
  blenders: ['blender', 'mixer', 'kitchen'],
  'air-fryers': ['air fryer', 'fryer', 'kitchen'],
  lamps: ['lamp', 'light', 'lighting'],
  vases: ['vase', 'decor', 'pottery'],
  cookware: ['pan', 'skillet', 'cookware', 'pot'],
  'wall-clocks': ['clock', 'wall clock'],
  'power-tools': ['drill', 'power tool', 'cordless', 'tool'],
  'hand-tools': ['tool', 'wrench', 'hammer', 'pliers', 'hand tool'],
  measuring: ['meter', 'multimeter', 'tester', 'tool'],
  wheels: ['wheel', 'rim', 'rims', 'wheels'],
  brakes: ['brake', 'brakes', 'rotor', 'pads'],
  'auto-lighting': ['headlight', 'taillight', 'lights', 'led'],
  'car-audio': ['car audio', 'stereo', 'receiver', 'subwoofer', 'amp'],
  balls: ['ball', 'basketball', 'soccer', 'football'],
  rackets: ['racket', 'racquet', 'paddle', 'tennis', 'pickleball'],
  weights: ['dumbbell', 'weights', 'kettlebell', 'gym'],
  skateboards: ['skateboard', 'longboard', 'deck', 'board'],
  'building-sets': ['building set', 'bricks', 'blocks', 'building blocks', 'set'],
  plush: ['plush', 'stuffed animal', 'teddy', 'soft toy'],
  'robot-toys': ['robot', 'toy', 'robot toy'],
  'rc-vehicles': ['rc', 'rc car', 'remote control', 'truck'],
  'board-games': ['board game', 'game', 'tabletop'],
  'electric-guitars': ['guitar', 'electric guitar', 'axe'],
  'acoustic-guitars': ['guitar', 'acoustic'],
  'bass-guitars': ['bass', 'bass guitar'],
  synths: ['synth', 'synthesizer', 'keyboard', 'piano', 'midi'],
  pedals: ['pedal', 'effects', 'fx', 'stompbox'],
  microphones: ['mic', 'microphone'],
  books: ['book', 'novel', 'hardcover'],
  vinyl: ['vinyl', 'record', 'lp', 'album'],
  movies: ['movie', 'film', 'bluray', 'blu-ray', 'dvd', '4k'],
  paintings: ['painting', 'art', 'original', 'canvas'],
  prints: ['print', 'poster', 'art'],
  photography: ['photo', 'photograph', 'print', 'art'],
  fragrances: ['perfume', 'fragrance', 'cologne', 'scent'],
  skincare: ['skincare', 'serum', 'cream', 'moisturizer'],
  supplements: ['vitamin', 'supplement', 'protein'],
  'hair-tools': ['hair dryer', 'dryer', 'blow dryer'],
  'pet-beds': ['dog bed', 'cat bed', 'pet bed', 'bed'],
  'pet-toys': ['dog toy', 'cat toy', 'pet toy'],
  'pet-feeders': ['feeder', 'fountain', 'pet'],
  'test-equipment': ['oscilloscope', 'test equipment', 'lab'],
  'pos-printers': ['printer', 'label printer', 'pos', 'scanner'],
  generators: ['generator', 'power station', 'solar'],
  'us-coins': ['coin', 'silver dollar', 'coins', 'numismatic'],
  'world-coins': ['coin', 'coins', 'bullion'],
  bullion: ['bullion', 'gold', 'silver', 'bar'],
  'paper-money': ['banknote', 'note', 'currency', 'bill'],
  'antique-clocks': ['antique', 'clock', 'vintage'],
  'antique-vases': ['antique', 'vase', 'pottery', 'porcelain'],
  'antique-books': ['antique', 'book', 'rare book'],
  'antique-cameras': ['vintage camera', 'camera', 'antique'],
};

export function tokenize(s: string): string[] {
  const norm = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’"]/g, '')
    .replace(/[^a-z0-9.$/]+/g, ' ')
    .replace(/(\d)\.(?!\d)/g, '$1')
    .replace(/\//g, ' ');
  const out: string[] = [];
  for (const t of norm.split(' ')) {
    if (!t || STOP.has(t)) continue;
    out.push(t.replace(/^\.+|\.+$/g, ''));
  }
  return out.filter(Boolean);
}

/**
 * Per category, the phrases a shopper would type: the category noun followed by one of its
 * best-stocked brands ("headphones bassline") or one of the words that recur most in its model
 * names ("headphones wireless", "headphones studio").
 */
function leafPhrases(c: ReturnType<typeof getCatalog>): [string, string][] {
  const out: [string, string][] = [];
  for (const leafId of c.leafIds) {
    const ids = c.byLeaf.get(leafId) ?? [];
    if (!ids.length) continue;
    const noun = (LEAF_SYNONYMS[leafId]?.[0] ?? c.categories.get(leafId)!.name).toLowerCase();
    // skip words that just restate the category ("smartwatch watch", "earbuds buds")
    const nounToks = new Set([noun, ...(LEAF_SYNONYMS[leafId] ?? []), c.categories.get(leafId)!.name].flatMap((x) => tokenize(x)));
    const brands = new Map<string, number>();
    const words = new Map<string, number>();
    const brandToks = new Set<string>();
    for (const id of ids) {
      const it = c.items[id];
      brands.set(it.brand, (brands.get(it.brand) ?? 0) + 1);
      for (const t of tokenize(it.brand)) brandToks.add(t);
    }
    for (const id of ids) {
      const seenHere = new Set<string>();
      for (const t of tokenize(c.items[id].model)) {
        if (t.length < 3 || /\d/.test(t) || brandToks.has(t) || nounToks.has(t) || seenHere.has(t)) continue;
        seenHere.add(t);
        words.set(t, (words.get(t) ?? 0) + 1);
      }
    }
    const top = <T>(m: Map<T, number>, n: number) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k]) => k);
    for (const b of top(brands, 3)) out.push([`${noun} ${b.toLowerCase()}`, leafId]);
    // only words shared by several models: they describe a kind of product, not one model
    for (const w of top(words, 3)) if ((words.get(w) ?? 0) >= Math.max(3, ids.length * 0.04)) out.push([`${noun} ${w}`, leafId]);
  }
  return out;
}

export interface TextIndex {
  vocab: string[];
  postings: Map<string, Int32Array>;
  /** suggestions for autocomplete */
  suggestions: { text: string; lower: string; cat: string; weight: number; kind: 'model' | 'brand' | 'category' }[];
}

let _index: TextIndex | null = null;

export function getTextIndex(): TextIndex {
  if (_index) return _index;
  const c = getCatalog();
  const tmp = new Map<string, number[]>();
  const add = (tok: string, id: number) => {
    let arr = tmp.get(tok);
    if (!arr) tmp.set(tok, (arr = []));
    if (arr[arr.length - 1] !== id) arr.push(id);
  };
  const leafTokens = new Map<string, string[]>();
  for (const leafId of c.leafIds) {
    const leaf = c.categories.get(leafId)!;
    const top = c.categories.get(leaf.parentId!)!;
    const toks = new Set<string>([...tokenize(leaf.name), ...tokenize(top.name)]);
    for (const syn of LEAF_SYNONYMS[leafId] ?? []) for (const t of tokenize(syn)) toks.add(t);
    leafTokens.set(leafId, [...toks]);
  }
  for (const it of c.items) {
    const toks = new Set<string>(tokenize(it.name));
    for (const t of tokenize(it.brand)) toks.add(t);
    for (const [, v] of it.variant) for (const t of tokenize(v)) toks.add(t);
    for (const t of leafTokens.get(it.categoryId) ?? []) toks.add(t);
    toks.add(String(it.year));
    for (const t of toks) add(t, it.id);
  }
  const postings = new Map<string, Int32Array>();
  for (const [k, v] of tmp) postings.set(k, Int32Array.from(v));
  const vocab = [...postings.keys()].sort();

  // autocomplete suggestions
  const sug: TextIndex['suggestions'] = [];
  const seen = new Set<string>();
  for (const [group, ids] of c.byGroup) {
    const it = c.items[ids[0]];
    const leafSpec = c.leafSpec.get(it.categoryId)!;
    let text: string;
    if (leafSpec.title) text = it.name.replace(/\s+(Size|US|W)\s.*$/, '');
    else text = `${it.brand} ${it.model}`;
    text = text.length > 70 ? text.slice(0, 70) : text;
    const lower = text.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    sug.push({ text, lower, cat: it.categoryId, weight: it.demand + 0.2, kind: 'model' });
    void group;
  }
  const brandCat = new Map<string, string>();
  for (const it of c.items) if (!brandCat.has(it.brand)) brandCat.set(it.brand, it.categoryId);
  for (const [b, cat] of brandCat) sug.push({ text: b, lower: b.toLowerCase(), cat, weight: 1.4, kind: 'brand' });
  for (const leafId of c.leafIds) {
    const leaf = c.categories.get(leafId)!;
    sug.push({ text: leaf.name, lower: leaf.name.toLowerCase(), cat: leafId, weight: 1.6, kind: 'category' });
    for (const syn of LEAF_SYNONYMS[leafId] ?? []) {
      if (seen.has(syn)) continue;
      seen.add(syn);
      sug.push({ text: syn, lower: syn, cat: leafId, weight: 1.5, kind: 'category' });
    }
  }
  // query phrases people type: "headphones wireless", "headphones bassline"…
  for (const [phrase, cat] of leafPhrases(c)) {
    if (seen.has(phrase)) continue;
    seen.add(phrase);
    sug.push({ text: phrase, lower: phrase, cat, weight: 1.45, kind: 'model' });
  }
  _index = { vocab, postings, suggestions: sug };
  return _index;
}

/** Optimal-string-alignment distance with an early exit when > max. */
export function editDistance(a: string, b: string, max: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let cur = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2;
    prev2 = prev;
    prev = cur;
    cur = t;
  }
  return prev[lb];
}

export interface TokenMatch {
  token: string;
  matches: { vocab: string; score: number }[];
  corrected: string | null;
}

const matchCache = new Map<string, TokenMatch>();

export function matchToken(tok: string, allowPrefix: boolean): TokenMatch {
  const key = `${tok}|${allowPrefix ? 1 : 0}`;
  const hit = matchCache.get(key);
  if (hit) return hit;
  const idx = getTextIndex();
  const matches: { vocab: string; score: number }[] = [];
  let corrected: string | null = null;
  if (idx.postings.has(tok)) matches.push({ vocab: tok, score: 1 });
  const numeric = /^\d+$/.test(tok);
  if (allowPrefix && tok.length >= 2) {
    // binary search the sorted vocab for the prefix range
    let lo = 0;
    let hi = idx.vocab.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (idx.vocab[mid] < tok) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < idx.vocab.length && idx.vocab[i].startsWith(tok); i++) {
      if (idx.vocab[i] !== tok) matches.push({ vocab: idx.vocab[i], score: 0.82 });
      if (matches.length > 60) break;
    }
  }
  if (!matches.length && !numeric && tok.length >= 4) {
    const max = tok.length >= 8 ? 2 : 1;
    let best = 99;
    for (const v of idx.vocab) {
      if (Math.abs(v.length - tok.length) > max) continue;
      if (v[0] !== tok[0] && v[v.length - 1] !== tok[tok.length - 1]) continue;
      const d = editDistance(tok, v, max);
      if (d <= max) {
        matches.push({ vocab: v, score: d === 1 ? 0.7 : 0.55 });
        if (d < best || (d === best && (idx.postings.get(v)?.length ?? 0) > (idx.postings.get(corrected ?? '')?.length ?? 0))) {
          best = d;
          corrected = v;
        }
      }
    }
  }
  const res = { token: tok, matches, corrected };
  if (matchCache.size > 5000) matchCache.clear();
  matchCache.set(key, res);
  return res;
}

/**
 * Score item types for a query. Returns item id → score. AND semantics across tokens,
 * falling back to "most tokens matched" when nothing matches all of them.
 */
export function scoreItems(tokens: string[]): { scores: Map<number, number>; corrected: string | null; partial: boolean } {
  if (!tokens.length) return { scores: new Map(), corrected: null, partial: false };
  const idx = getTextIndex();
  const perToken: Map<number, number>[] = [];
  const correctedParts: string[] = [];
  let anyCorrection = false;
  tokens.forEach((tok, i) => {
    const m = matchToken(tok, i === tokens.length - 1 || tok.length >= 3);
    if (m.corrected && !m.matches.some((x) => x.score >= 0.82)) {
      anyCorrection = true;
      correctedParts.push(m.corrected);
    } else correctedParts.push(tok);
    const map = new Map<number, number>();
    for (const { vocab, score } of m.matches) {
      const ids = idx.postings.get(vocab);
      if (!ids) continue;
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k];
        const prev = map.get(id);
        if (prev === undefined || prev < score) map.set(id, score);
      }
    }
    perToken.push(map);
  });
  // AND
  perToken.sort((a, b) => a.size - b.size);
  const scores = new Map<number, number>();
  const first = perToken[0];
  for (const [id, s0] of first) {
    let s = s0;
    let ok = true;
    for (let i = 1; i < perToken.length; i++) {
      const v = perToken[i].get(id);
      if (v === undefined) {
        ok = false;
        break;
      }
      s += v;
    }
    if (ok) scores.set(id, s);
  }
  let partial = false;
  if (!scores.size && perToken.length > 1) {
    partial = true;
    const counts = new Map<number, number>();
    for (const m of perToken) for (const [id, s] of m) counts.set(id, (counts.get(id) ?? 0) + s);
    const need = Math.max(1, Math.ceil(perToken.length / 2));
    for (const [id, s] of counts) if (s >= need * 0.8) scores.set(id, s);
  }
  return { scores, corrected: anyCorrection ? correctedParts.join(' ') : null, partial };
}

export function autocomplete(q: string, limit = 8): TextIndex['suggestions'] {
  const lower = q.trim().toLowerCase();
  if (lower.length < 1) return [];
  const idx = getTextIndex();
  const words = lower.split(/\s+/);
  const scored: { s: TextIndex['suggestions'][number]; score: number }[] = [];
  for (const s of idx.suggestions) {
    let score = 0;
    if (s.lower.startsWith(lower)) score = 3;
    else if (s.lower.includes(' ' + lower)) score = 2.2;
    else if (words.every((w) => s.lower.includes(w))) score = 1.5;
    if (score) scored.push({ s, score: score + s.weight * 0.4 - s.text.length * 0.004 });
  }
  if (scored.length < 3 && lower.length >= 4) {
    // typo-tolerant fallback via the token matcher
    const toks = tokenize(lower);
    const fixed = toks.map((t) => matchToken(t, true).corrected ?? t).join(' ');
    if (fixed !== toks.join(' ')) {
      for (const s of idx.suggestions) if (s.lower.startsWith(fixed) || s.lower.includes(' ' + fixed)) scored.push({ s, score: 1 + s.weight * 0.3 });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const out: TextIndex['suggestions'] = [];
  const seen = new Set<string>();
  for (const x of scored) {
    if (seen.has(x.s.lower)) continue;
    seen.add(x.s.lower);
    out.push(x.s);
    if (out.length >= limit) break;
  }
  return out;
}
