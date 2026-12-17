// The "Today" cards on Home: which classes are taught today, and what to reteach next. Pure functions (tested).
import type { ClassSkillRow } from '../analysis/engine';
import type { SchoolClass } from '../db/types';

/**
 * Classes for a weekday (0 = Sunday). When no class has teaching days set, every class is shown.
 * Otherwise: classes taught that day, plus classes without days (they show every day).
 */
export function classesForDay(classes: SchoolClass[], weekday: number): { list: SchoolClass[]; usesDays: boolean } {
  const usesDays = classes.some((c) => c.days?.length);
  if (!usesDays) return { list: classes, usesDays };
  return { list: classes.filter((c) => !c.days?.length || c.days.includes(weekday)), usesDays };
}

export interface ReviewWord { wordId: number; word: string; pct: number }
export interface SetReview { setId: number; name: string; skillId?: number; words: ReviewWord[] }
export interface Reteach {
  /** The weakest skill below the weak line (tests + class activities). */
  skill?: { skillId: number; pct: number };
  /** The word set with the most words to review, and its weakest words (up to 5). */
  words?: { setId: number; name: string; items: ReviewWord[] };
}

/** What to reteach next for a class, or null when nothing is below the weak line. */
export function reteachNext(skillRows: ClassSkillRow[], sets: SetReview[], weakLine: number): Reteach | null {
  const weakest = [...skillRows].filter((r) => r.avg < weakLine).sort((a, b) => a.avg - b.avg)[0];
  const best = [...sets].filter((s) => s.words.length).sort((a, b) => b.words.length - a.words.length || avgPct(a) - avgPct(b))[0];
  if (!weakest && !best) return null;
  return {
    ...(weakest ? { skill: { skillId: weakest.skillId, pct: Math.round(weakest.avg) } } : {}),
    ...(best ? { words: { setId: best.setId, name: best.name, items: [...best.words].sort((a, b) => a.pct - b.pct).slice(0, 5) } } : {}),
  };
}

const avgPct = (s: SetReview) => s.words.reduce((a, w) => a + w.pct, 0) / Math.max(1, s.words.length);
