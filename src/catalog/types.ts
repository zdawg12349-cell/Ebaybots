export type Family =
  | 'console'
  | 'controller'
  | 'handheld'
  | 'phone'
  | 'tablet'
  | 'laptop'
  | 'screen'
  | 'gpu'
  | 'camera'
  | 'lens'
  | 'headphones'
  | 'earbuds'
  | 'speaker'
  | 'watch'
  | 'sneaker'
  | 'garment'
  | 'bag'
  | 'cardslab'
  | 'coin'
  | 'figure'
  | 'guitar'
  | 'synth'
  | 'pedal'
  | 'book'
  | 'vinyl'
  | 'gamecase'
  | 'drill'
  | 'handtool'
  | 'wheel'
  | 'autopart'
  | 'ball'
  | 'racket'
  | 'dumbbell'
  | 'skateboard'
  | 'appliance'
  | 'lamp'
  | 'vase'
  | 'pan'
  | 'ring'
  | 'necklace'
  | 'frame'
  | 'bottle'
  | 'petbed'
  | 'plush'
  | 'device'
  | 'clock'
  | 'setbox'
  | 'drone'
  | 'sunglasses'
  | 'keyboard'
  | 'mouse';

export type Condition = 'NEW_IN_BOX' | 'NEW_OTHER' | 'LIKE_NEW' | 'USED' | 'FAIR' | 'PARTS';

/** Eligible items selling at or above this price go through the authentication center. */
export const AUTH_THRESHOLD = 150;

export const CONDITIONS: Condition[] = ['NEW_IN_BOX', 'NEW_OTHER', 'LIKE_NEW', 'USED', 'FAIR', 'PARTS'];

export const CONDITION_LABEL: Record<Condition, string> = {
  NEW_IN_BOX: 'New in box',
  NEW_OTHER: 'New (other)',
  LIKE_NEW: 'Like new',
  USED: 'Used',
  FAIR: 'Fair',
  PARTS: 'Not working / For parts only',
};

export const CONDITION_SHORT: Record<Condition, string> = {
  NEW_IN_BOX: 'New',
  NEW_OTHER: 'New (other)',
  LIKE_NEW: 'Like new',
  USED: 'Used',
  FAIR: 'Fair',
  PARTS: 'For parts',
};

export const CONDITION_HELP: Record<Condition, string> = {
  NEW_IN_BOX: 'A brand-new, unused, unopened, undamaged item in its original packaging.',
  NEW_OTHER: 'A new, unused item with absolutely no signs of wear. It may be missing the original packaging or the box may be opened.',
  LIKE_NEW: 'An item that looks as if it was just taken out of the box. Fully working, no visible wear.',
  USED: 'An item that has been used previously. It may show some signs of cosmetic wear but is fully operational.',
  FAIR: 'An item with heavy cosmetic wear: scratches, scuffs, dents or discoloration. Still works as intended.',
  PARTS: 'An item that does not function as intended and is not fully operational. Sold as-is for repair or parts.',
};

/** Fraction of "new" market value each condition is typically worth. */
export const CONDITION_MULT: Record<Condition, number> = {
  NEW_IN_BOX: 1,
  NEW_OTHER: 0.9,
  LIKE_NEW: 0.82,
  USED: 0.66,
  FAIR: 0.5,
  PARTS: 0.24,
};

/** Visual wear intensity (0 pristine → 1 wrecked) used by the 3D wear layers. */
export const CONDITION_WEAR: Record<Condition, number> = {
  NEW_IN_BOX: 0,
  NEW_OTHER: 0.03,
  LIKE_NEW: 0.12,
  USED: 0.4,
  FAIR: 0.68,
  PARTS: 0.92,
};

export const CONDITION_RANK: Record<Condition, number> = {
  NEW_IN_BOX: 5,
  NEW_OTHER: 4,
  LIKE_NEW: 3,
  USED: 2,
  FAIR: 1,
  PARTS: 0,
};

export interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  children: string[];
  icon: string;
  /** Leaf only: the 3D family of items in this category. */
  family?: Family;
}

export interface ModelRecipe {
  family: Family;
  shape: string;
  primary: string;
  secondary: string;
  accent: string;
  /** Free parameters in [0,1) that each family uses to vary its proportions/details. */
  p: [number, number, number, number];
  label: string;
  seed: number;
}

export interface ItemType {
  id: number;
  name: string;
  categoryId: string;
  topId: string;
  brand: string;
  model: string;
  variant: [string, string][];
  msrp: number;
  baseValue: number;
  /** cm: width (x), height (y), depth (z) */
  dims: [number, number, number];
  weight: number;
  fragility: number;
  scamRisk: number;
  demand: number;
  year: number;
  authEligible: boolean;
  recipe: ModelRecipe;
  /** Ids of sibling item types in the same leaf+brand (older/newer models) — used for "wrong model" scams. */
  modelKey: string;
  /** A simple string key used to cluster "similar items". */
  groupKey: string;
}
