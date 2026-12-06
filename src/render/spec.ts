import type { Condition } from '../catalog/types';
import type { ScamType } from '../sim/types';

export type Angle = 'hero' | 'front' | 'side' | 'back' | 'top' | 'detail';
export const ANGLE_ORDER: Angle[] = ['hero', 'front', 'side', 'back', 'detail', 'top'];
export const ANGLE_LABEL: Record<Angle, string> = {
  hero: 'Three-quarter view',
  front: 'Front',
  side: 'Side',
  back: 'Back',
  top: 'Top-down',
  detail: 'Close-up',
};

/** Everything needed to photograph one unit from one angle. */
export interface RenderSpec {
  itemId: number;
  condition: Condition;
  /** extra wear 0..1 on top of the condition */
  wear?: number;
  scam?: ScamType | null;
  broken?: boolean;
  film?: boolean;
  /** what is actually photographed */
  contents?: 'item' | 'bricks';
  /** per-unit variation (scratch layout, angle jitter) */
  unit: number;
  angle: Angle;
  style: 'studio' | 'home' | 'dim';
  /** px width */
  size: number;
  /** height / width */
  aspect?: number;
}

export const RENDER_VERSION = 5;

export function specKey(s: RenderSpec): string {
  return [
    `v${RENDER_VERSION}`,
    s.itemId,
    s.condition,
    s.wear?.toFixed(2) ?? '-',
    s.scam ?? '-',
    s.broken ? 'b' : '-',
    s.film ? 'f' : '-',
    s.contents ?? 'item',
    s.unit,
    s.angle,
    s.style,
    s.size,
    s.aspect ?? 1,
  ].join(':');
}

/** Key for a unit (all angles share one model build). */
export function unitKey(s: RenderSpec): string {
  return specKey({ ...s, angle: 'hero' }).replace(':hero:', ':*:');
}
