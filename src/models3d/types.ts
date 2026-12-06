import type { Rng } from '../lib/rng';
import type { ItemType, ModelRecipe } from '../catalog/types';
import type { Kit } from './kit';

export interface BuildCtx {
  k: Kit;
  item: ItemType;
  rc: ModelRecipe;
  /** real dimensions in meters (x = width, y = height, z = depth) */
  W: number;
  H: number;
  D: number;
  r: Rng;
  /** display = opened/posed for photos; packed = folded/closed to fit its box */
  pose: 'display' | 'packed';
  screenOn: boolean;
  /** 0..1 cracked glass amount */
  cracked: number;
}

export type Builder = (c: BuildCtx) => void;
