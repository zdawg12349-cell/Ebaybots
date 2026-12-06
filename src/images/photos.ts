import type { Condition } from '../catalog/types';
import { getBot } from '../bots/botGen';
import { hashInts } from '../lib/rng';
import type { Listing } from '../sim/types';
import type { InventoryItem, Purchase } from '../store/types';
import { ANGLE_ORDER, type Angle, type RenderSpec } from '../render/spec';

/*
 * What each listing's photo gallery shows.
 *  - stock: the catalog photo (Wikimedia Commons when available, else a clean studio render)
 *  - render: the seller's own photo of THIS unit. Honest sellers' photos show the true wear;
 *    scammers reuse photos of a pristine unit, shoot in dim light, or (sometimes) give
 *    themselves away by photographing the knockoff/wrong model they actually ship.
 *  - upload: a photo the player added in the sell flow (IndexedDB blob)
 */

export type PhotoDesc = { kind: 'stock'; itemId: number } | { kind: 'render'; spec: Omit<RenderSpec, 'size'> } | { kind: 'upload'; id: string };

export type PhotoSize = 'card' | 'full';
export const PHOTO_PX: Record<PhotoSize, number> = { card: 480, full: 1100 };

const usedLike = (c: Condition) => c === 'USED' || c === 'FAIR' || c === 'PARTS' || c === 'LIKE_NEW';

function styleFor(L: Listing): RenderSpec['style'] {
  const b = getBot(L.sellerId);
  const p = b?.personality;
  if (L.vague || p === 'scammer' || p === 'sketchy') return 'dim';
  if (p === 'premium') return 'studio';
  return hashInts(L.descSeed, 3) % 2 ? 'home' : 'studio';
}

/** The seller's photos: angles of the unit as they chose to show it. */
function sellerShots(L: Listing): PhotoDesc[] {
  const n = Math.min(L.photos, 5);
  if (n <= 0) return [];
  const t = L.truth;
  let itemId = L.itemId;
  let condition: Condition = L.condition;
  let scam = null as RenderSpec['scam'];
  let broken = L.condition === 'PARTS';
  const tell = hashInts(L.descSeed, 0x7e11) % 100;
  if (!t.scam) {
    // honest sellers (and honestly mistaken ones) photograph the real thing
    condition = t.condition;
    broken = t.broken && L.condition === 'PARTS';
  } else if (t.scam === 'knockoff' && tell < 30) {
    scam = 'knockoff'; // the photos show the fake: sloppy logo, off colors
  } else if (t.scam === 'wrong_model' && tell < 25 && t.wrongItemId != null) {
    itemId = t.wrongItemId; // photos of the wrong model
  }
  const unit = usedLike(condition) ? L.descSeed % 6 : 0;
  const style = styleFor(L);
  const film = condition === 'NEW_IN_BOX';
  const angles: Angle[] = ANGLE_ORDER.slice(0, n);
  return angles.map((angle) => ({
    kind: 'render' as const,
    spec: { itemId, condition, scam, broken, film, unit, angle, style, aspect: style === 'dim' ? 0.85 : 1 },
  }));
}

export function listingPhotos(L: Listing): PhotoDesc[] {
  if (L.kind === 'user') {
    const ids = (L as Listing & { photoIds?: string[] }).photoIds ?? [];
    if (ids.length) return ids.map((id) => ({ kind: 'upload' as const, id }));
    return [{ kind: 'stock', itemId: L.itemId }];
  }
  const shots = sellerShots(L);
  if (L.stockPhoto || !shots.length) return [{ kind: 'stock', itemId: L.itemId }, ...shots];
  return shots;
}

export function coverPhoto(L: Listing): PhotoDesc {
  return listingPhotos(L)[0];
}

export function stockDesc(itemId: number): PhotoDesc {
  return { kind: 'stock', itemId };
}

/** Clean studio render used as the stock photo when no web image is available. */
export function stockRenderSpec(itemId: number): Omit<RenderSpec, 'size'> {
  return { itemId, condition: 'NEW_OTHER', unit: 0, angle: 'hero', style: 'studio' };
}

/** A purchased unit as it really is (inventory thumbnails, unboxing previews). */
export function truthPhoto(p: Pick<Purchase, 'itemId' | 'truth'> | InventoryItem, angle: Angle = 'hero'): PhotoDesc {
  const t = 'truth' in p ? p.truth : { condition: p.condition, scam: p.scam, wrongItemId: p.wrongItemId, broken: p.broken };
  const itemId = t.wrongItemId ?? p.itemId;
  if (t.scam === 'bricks') return { kind: 'render', spec: { itemId, condition: 'USED', contents: 'bricks', unit: 0, angle, style: 'studio' } };
  if (t.scam === 'empty' || t.scam === 'printout') return { kind: 'stock', itemId };
  return {
    kind: 'render',
    spec: { itemId, condition: t.condition, scam: t.scam === 'knockoff' ? 'knockoff' : null, broken: t.broken, unit: hashInts(itemId, 5) % 6, angle, style: 'studio' },
  };
}

export function photoKey(d: PhotoDesc): string {
  if (d.kind === 'stock') return `s${d.itemId}`;
  if (d.kind === 'upload') return `u${d.id}`;
  const s = d.spec;
  return `r${s.itemId}:${s.condition}:${s.angle}:${s.unit}:${s.style}:${s.scam ?? ''}:${s.contents ?? ''}`;
}
