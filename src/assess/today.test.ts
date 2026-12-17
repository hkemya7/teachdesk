import { describe, expect, it } from 'vitest';
import { classesForDay, reteachNext } from './today';
import type { ClassSkillRow } from '../analysis/engine';
import type { SchoolClass } from '../db/types';

const cls = (id: number, days?: number[]): SchoolClass => ({ id, name: `C${id}`, subject: 'English', academicYear: '2026-2027', days });
const row = (skillId: number, avg: number): ClassSkillRow => ({ skillId, avg, band: avg >= 85 ? 'strength' : avg >= 70 ? 'developing' : 'weakness', counts: { strength: 0, developing: 0, weakness: 0 }, trend: null });

describe('today', () => {
  it('shows every class when no teaching days are set', () => {
    expect(classesForDay([cls(1), cls(2)], 0)).toEqual({ list: [cls(1), cls(2)], usesDays: false });
  });
  it("shows today's classes (and classes without days) when days are set", () => {
    const r = classesForDay([cls(1, [0, 2]), cls(2, [1, 3]), cls(3)], 2);
    expect(r.usesDays).toBe(true);
    expect(r.list.map((c) => c.id)).toEqual([1, 3]);
    expect(classesForDay([cls(1, [0])], 5).list).toEqual([]); // Friday: none
  });
  it('suggests the weakest skill below 70% and the set with most words to review', () => {
    const r = reteachNext([row(1, 64), row(2, 55), row(3, 80)], [
      { setId: 1, name: 'Unit 3', words: [{ wordId: 1, word: 'decree', pct: 40 }] },
      { setId: 2, name: 'Unit 4', words: [{ wordId: 5, word: 'flood', pct: 60 }, { wordId: 6, word: 'drought', pct: 30 }] },
    ], 70);
    expect(r?.skill).toEqual({ skillId: 2, pct: 55 });
    expect(r?.words?.setId).toBe(2);
    expect(r?.words?.items.map((w) => w.word)).toEqual(['drought', 'flood']);
  });
  it('suggests nothing when everything is at or above the weak line', () => {
    expect(reteachNext([row(1, 75)], [{ setId: 1, name: 'x', words: [] }], 70)).toBeNull();
  });
});
