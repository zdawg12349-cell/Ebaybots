import { getItem, CONDITION_SHORT } from '../catalog';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { fairValue, round2 } from '../pricing/market';
import { GRADER, GRADABLE_CATEGORIES, GRADE_TIME, gradeMult, gradeName, gradeOdds, gradeTag, type GradeSpeed } from '../pricing/grades';
import { useGame, simNow, addLedger, notify, money, gameSalt } from '../store/game';
import type { InventoryItem } from '../store/types';
import { listableBlocker } from './sell';

/*
 * Grading, like the card/coin/comic grading services collectors use: send an item from your
 * inventory to a (made-up) grader, pay a fee, and a while later it comes back sealed in a case
 * with a 1–10 grade and a certificate number.
 *
 * What a grade is worth: buyers pay a little more for any graded item (they know exactly what
 * they're getting), more for a grade above what its condition usually gets, and less for one
 * below. The grade comes from the item's TRUE condition with some luck: a "new" card can still
 * come back an 8. On average the extra value about covers the fee and the selling fees, so it's
 * worth it for valuable, mint items and a gamble on cheap ones, not a money machine. Fees are
 * never refunded, and a fake comes back ungraded ("not genuine").
 *
 * A graded item's condition is printed on the case: it's listed with its true condition.
 */

export { GRADER, GRADABLE_CATEGORIES, GRADE_TIME, GRADE_SPEED_LABEL, gradeMult, gradeName, gradeOdds, gradeTag, gradedTitle, type GradeSpeed } from '../pricing/grades';

/** The item as the grader sees it (a "wrong model" is graded as what it really is). */
function realItem(inv: InventoryItem) {
  return getItem(inv.wrongItemId ?? inv.itemId);
}

/** What the item is worth raw (ungraded), as the grader values it for the fee. */
export function rawValue(inv: InventoryItem, now = simNow()): number {
  return round2(fairValue(realItem(inv), inv.condition, now));
}

/** What the item is worth now, grade included. */
export function inventoryValue(inv: InventoryItem, now = simNow()): number {
  if (inv.scam === 'bricks' || inv.scam === 'empty' || inv.scam === 'printout') return 0;
  const raw = fairValue(realItem(inv), inv.condition, now) * (inv.scam === 'knockoff' ? 0.1 : 1);
  return round2(inv.grade?.authentic ? raw * gradeMult(inv.grade.score, inv.condition) : raw);
}

/** The grading fee: by the item's value, more for Express. */
export function gradingFee(value: number, speed: GradeSpeed): number {
  const base = value < 100 ? 15 : value < 500 ? 25 : value < 2000 ? 50 : Math.round(value * 0.03);
  return speed === 'express' ? base * 2 + 10 : base;
}

export function canGradeCategory(itemId: number): boolean {
  return getItem(itemId).categoryId in GRADABLE_CATEGORIES;
}

/** Why this item can't be sent for grading right now (null if it can). */
export function gradeBlocker(inv: InventoryItem | undefined): string | null {
  if (!inv) return 'That item is no longer in your inventory.';
  if (!canGradeCategory(inv.wrongItemId ?? inv.itemId)) return 'The grader takes trading and sports cards, comics, retro games, coins, paper money and action figures.';
  if (inv.scam === 'bricks' || inv.scam === 'empty' || inv.scam === 'printout') return 'There’s nothing to grade.';
  if (inv.grading) return 'It’s already at the grader.';
  if (inv.grade) return 'It’s already been graded.';
  return listableBlocker(inv.id);
}

export function sendForGrading(invId: string, speed: GradeSpeed): { ok: boolean; error?: string; fee?: number } {
  const inv = useGame.getState().inventory.find((i) => i.id === invId);
  const blocked = gradeBlocker(inv);
  if (blocked) return { ok: false, error: blocked };
  if (!(speed in GRADE_TIME)) return { ok: false, error: 'Pick a service.' };
  const now = simNow();
  const fee = gradingFee(rawValue(inv!, now), speed);
  if (fee > useGame.getState().wallet + 1e-6) return { ok: false, error: `Grading costs ${money(fee)}; you have ${money(useGame.getState().wallet)}.` };
  useGame.setState((s) => {
    const x = s.inventory.find((i) => i.id === invId)!;
    x.grading = { speed, fee, sentAt: now, readyAt: now + GRADE_TIME[speed] };
  });
  addLedger('grading', -fee, `${GRADER.name} (${speed}) · ${inv!.title}`, invId);
  return { ok: true, fee };
}

/** The grade an item gets (decided when it's graded, from its true condition and some luck). */
export function rollGrade(inv: InventoryItem): { score: number; authentic: boolean } {
  if (inv.scam === 'knockoff') return { score: 0, authentic: false };
  const r = new Rng(hashInts(WORLD_SEED, hashStr(inv.id), gameSalt(), 0x6ad));
  const odds = gradeOdds(inv.condition);
  const total = odds.reduce((a, [, w]) => a + w, 0);
  let x = r.next() * total;
  let score = odds[odds.length - 1][0];
  for (const [s, w] of odds) {
    if ((x -= w) < 0) {
      score = s;
      break;
    }
  }
  // something that doesn't work, or is missing pieces, can't grade high
  if (inv.broken) score = Math.min(score, 1.5);
  if (inv.missing.length) score = Math.min(score, 6);
  return { score, authentic: true };
}

/** Items whose grading is done come back. */
export function processGrading(now = simNow()): void {
  const due = useGame.getState().inventory.filter((i) => i.grading && i.grading.readyAt <= now);
  for (const inv of due) {
    const g = rollGrade(inv);
    const cert = String((hashInts(WORLD_SEED, hashStr(inv.id), 0xce7) % 90_000_000) + 10_000_000);
    useGame.setState((s) => {
      const x = s.inventory.find((i) => i.id === inv.id);
      if (!x?.grading) return;
      x.grade = { score: g.score, authentic: g.authentic, cert, gradedAt: inv.grading!.readyAt, fee: inv.grading!.fee };
      x.grading = undefined;
    });
    if (g.authentic)
      notify(
        'system',
        `🏅 Graded ${gradeTag(g.score)} (${gradeName(g.score)})`,
        `${inv.title} is back from ${GRADER.name}. True condition ${CONDITION_SHORT[inv.condition]}; worth about ${money(inventoryValue({ ...inv, grade: { score: g.score, authentic: true, cert, gradedAt: now, fee: 0 } }, now))} now.`,
        '/my/inventory',
      );
    else notify('system', '🚫 Returned ungraded: not genuine', `${GRADER.name} says ${inv.title} isn’t authentic, so it wasn’t graded. The fee isn’t refunded.`, '/my/inventory');
  }
}
