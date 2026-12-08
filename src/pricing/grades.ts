import type { Condition } from '../catalog/types';
import { round2, MIN } from './market';

/*
 * Grades from the (made-up) grading service: the scale, the odds for each condition and what a
 * grade does to an item's value. The service itself (fees, sending items, results) is in
 * sell/grading.ts.
 */

export const GRADER = { name: 'CertiBot Grading', short: 'CBG' };

/** Categories the grader accepts. */
export const GRADABLE_CATEGORIES: Record<string, string> = {
  'tcg-singles': 'Trading cards',
  'sports-cards': 'Sports cards',
  comics: 'Comics',
  'retro-games': 'Retro games',
  'us-coins': 'Coins',
  'world-coins': 'Coins',
  'paper-money': 'Paper money',
  'action-figures': 'Action figures',
};

export type GradeSpeed = 'standard' | 'express';
export const GRADE_TIME: Record<GradeSpeed, number> = { standard: 30 * MIN, express: 5 * MIN };
export const GRADE_SPEED_LABEL: Record<GradeSpeed, string> = { standard: 'Standard (about 30 min)', express: 'Express (about 5 min)' };

/** The usual grade for each condition (an item's raw value already assumes about this). */
const MEDIAN: Record<Condition, number> = { NEW_IN_BOX: 9, NEW_OTHER: 8.5, LIKE_NEW: 8, USED: 6, FAIR: 4, PARTS: 2 };

/** How likely each grade is for an item in this condition (weights). */
const ODDS: Record<Condition, [number, number][]> = {
  NEW_IN_BOX: [
    [10, 8],
    [9.5, 17],
    [9, 35],
    [8.5, 20],
    [8, 20],
  ],
  NEW_OTHER: [
    [9.5, 8],
    [9, 22],
    [8.5, 35],
    [8, 25],
    [7.5, 10],
  ],
  LIKE_NEW: [
    [9, 8],
    [8.5, 22],
    [8, 35],
    [7.5, 20],
    [7, 15],
  ],
  USED: [
    [7, 12],
    [6.5, 20],
    [6, 33],
    [5.5, 20],
    [5, 15],
  ],
  FAIR: [
    [5, 10],
    [4.5, 20],
    [4, 35],
    [3.5, 20],
    [3, 15],
  ],
  PARTS: [
    [3, 5],
    [2.5, 20],
    [2, 40],
    [1.5, 20],
    [1, 15],
  ],
};

export function gradeOdds(c: Condition): [number, number][] {
  return ODDS[c];
}

export function gradeName(score: number): string {
  if (score >= 10) return 'Gem Mint';
  if (score >= 9.5) return 'Mint+';
  if (score >= 9) return 'Mint';
  if (score >= 8) return 'Near Mint–Mint';
  if (score >= 7) return 'Near Mint';
  if (score >= 6) return 'Excellent–Mint';
  if (score >= 5) return 'Excellent';
  if (score >= 4) return 'Very Good–Excellent';
  if (score >= 3) return 'Very Good';
  if (score >= 2) return 'Good';
  return 'Poor';
}

/** "CBG 9.5" */
export function gradeTag(score: number): string {
  return `${GRADER.short} ${score}`;
}

/**
 * What the grade does to the item's value, against its raw value in the same condition:
 * +8% for being graded at all, +6% per half point above the usual grade (−5% per half point
 * below), and a 10 is worth 15% more again.
 */
export function gradeMult(score: number, c: Condition): number {
  const steps = (score - MEDIAN[c]) / 0.5;
  const rel = steps >= 0 ? 1 + 0.06 * steps : Math.max(0.7, 1 + 0.05 * steps);
  return round2(1.08 * rel * (score >= 10 ? 1.15 : 1) * 1000) / 1000;
}

/** The title with the grade in front ("CBG 9.5 …"), kept within 80 characters. */
export function gradedTitle(title: string, score: number, max = 80): string {
  const tag = gradeTag(score);
  const base = title.replace(/^CBG \d+(?:\.5)?\s+/, '');
  const full = `${tag} ${base}`;
  if (full.length <= max) return full;
  const cut = full.slice(0, max + 1);
  const i = cut.lastIndexOf(' ');
  return (i > 20 ? cut.slice(0, i) : full.slice(0, max)).replace(/[\s,(-]+$/, '');
}

/** An inventory item's grade multiplier (1 if it isn't graded). */
export function gradeFactor(inv: { condition: Condition; grade?: { score: number; authentic: boolean } }): number {
  return inv.grade?.authentic ? gradeMult(inv.grade.score, inv.condition) : 1;
}

/** A price suggestion scaled for a graded item. */
export function scaleRange<T extends Record<string, number>>(r: T, f: number): T {
  if (f === 1) return r;
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round2(v * f)])) as T;
}
