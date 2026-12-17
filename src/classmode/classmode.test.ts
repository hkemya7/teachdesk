import { describe, expect, it } from 'vitest';
import { FOCUS_WEIGHT, focusWeights, pickStudents, roundRemaining, weightedChoice } from './picker';
import { mixedGroups, needGroups, randomGroups } from './groups';
import { placeStudent } from './seating';
import type { SkillScore } from '../analysis/engine';

/** Repeatable random numbers for tests. */
function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 2 ** 32; return seed / 2 ** 32; };
}
const ids = Array.from({ length: 20 }, (_, i) => i + 1);

describe('name picker fairness', () => {
  it('picks everyone exactly once per round', () => {
    const rand = seeded(1);
    let remaining = roundRemaining(undefined, ids);
    const seen: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      const r = pickStudents({ classIds: ids, remaining, n: 1, rand });
      seen.push(...r.picked);
      remaining = r.remaining;
    }
    expect(new Set(seen).size).toBe(ids.length);
    // The round is over, so the next pick starts a new round with everyone.
    expect(roundRemaining(remaining, ids)).toEqual(ids);
  });

  it('skips absent students but keeps them in the round', () => {
    const absent = [3, 7];
    let remaining = [...ids];
    const seen: number[] = [];
    for (let i = 0; i < 18; i++) {
      const r = pickStudents({ classIds: ids, remaining, n: 1, absent, skipAbsent: true, rand: seeded(i + 10) });
      seen.push(...r.picked);
      remaining = r.remaining;
    }
    expect(seen).not.toContain(3);
    expect(seen).not.toContain(7);
    expect(remaining.sort((a, b) => a - b)).toEqual([3, 7]);
    // When they are not skipped, they can be picked.
    const r = pickStudents({ classIds: ids, remaining, n: 2, absent, skipAbsent: false, rand: seeded(3) });
    expect(r.picked.sort()).toEqual([3, 7]);
  });

  it('picks several without repeats, starting a new round when needed', () => {
    const r = pickStudents({ classIds: ids, remaining: [5, 6], n: 4, rand: seeded(4) });
    expect(r.picked).toHaveLength(4);
    expect(new Set(r.picked).size).toBe(4);
    expect(r.picked).toEqual(expect.arrayContaining([5, 6]));
    expect(r.newRound).toBe(true);
    expect(r.remaining).toHaveLength(ids.length - 4); // the new round, minus everyone picked in this call
  });

  it('never picks more students than are present', () => {
    const r = pickStudents({ classIds: [1, 2, 3], remaining: [1, 2, 3], n: 5, absent: [2], rand: seeded(5) });
    expect(r.picked.sort()).toEqual([1, 3]);
  });

  it('keeps the focus weighting bounded', () => {
    const weights = focusWeights([1]);
    weights.set(2, 50); // a bad value is clamped to FOCUS_WEIGHT
    const rand = seeded(6);
    const counts = new Map<number, number>();
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const id = weightedChoice([1, 2, 3, 4], weights, rand);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    // Weights 2, 2, 1, 1 → expected 1/3, 1/3, 1/6, 1/6.
    expect(counts.get(1)! / trials).toBeCloseTo(1 / 3, 1);
    expect(counts.get(2)! / trials).toBeCloseTo(1 / 3, 1);
    expect(counts.get(3)! / trials).toBeCloseTo(1 / 6, 1);
    expect(counts.get(1)! / counts.get(3)!).toBeLessThan(FOCUS_WEIGHT * 1.2);
  });

  it('still gives everyone a turn per round with focus weights', () => {
    let remaining = [...ids];
    const seen: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      const r = pickStudents({ classIds: ids, remaining, n: 1, weights: focusWeights([1, 2, 3]), rand: seeded(i + 100) });
      seen.push(...r.picked);
      remaining = r.remaining;
    }
    expect(new Set(seen).size).toBe(ids.length);
  });
});

const score = (skillId: number, pct: number): SkillScore => ({ skillId, earned: pct, possible: 100, pct, band: pct >= 85 ? 'strength' : pct >= 70 ? 'developing' : 'weakness', history: [], trend: null });

describe('group maker', () => {
  it('random groups include everyone once with sizes differing by at most one', () => {
    const many = Array.from({ length: 22 }, (_, i) => i + 1);
    const { groups } = randomGroups(many, 4, seeded(7));
    expect(groups).toHaveLength(6);
    expect(groups.flat().sort((a, b) => a - b)).toEqual(many);
    const sizes = groups.map((g) => g.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it('mixed-ability groups have similar averages', () => {
    const level = (id: number) => id * 5; // 5 … 100
    const { groups } = mixedGroups(ids, level, 4, seeded(8));
    const avgs = groups.map((g) => g.reduce((a, id) => a + level(id), 0) / g.length);
    expect(Math.max(...avgs) - Math.min(...avgs)).toBeLessThan(10);
    expect(groups.flat()).toHaveLength(20);
  });

  it('same-need groups follow each student’s weakest skill', () => {
    const by = new Map<number, SkillScore[]>([
      [1, [score(10, 40), score(20, 60)]], // weakest: 10
      [2, [score(10, 65)]],
      [3, [score(20, 50), score(10, 69)]], // weakest: 20
      [4, [score(10, 90)]],                // no weakness
    ]);
    const { groups, skillIds } = needGroups([1, 2, 3, 4], by, 4, seeded(9));
    const groupOf = (id: number) => groups.findIndex((g) => g.includes(id));
    expect(skillIds![groupOf(1)]).toBe(10);
    expect(skillIds![groupOf(2)]).toBe(10);
    expect(skillIds![groupOf(3)]).toBe(20);
    expect(skillIds![groupOf(4)]).toBeNull();
  });
});

describe('seating chart', () => {
  it('swaps two students', () => {
    const desks = [{ studentId: 1, col: 0, row: 0 }, { studentId: 2, col: 1, row: 0 }];
    const next = placeStudent(desks, 1, 1, 0);
    expect(next).toEqual(expect.arrayContaining([{ studentId: 1, col: 1, row: 0 }, { studentId: 2, col: 0, row: 0 }]));
    expect(next).toHaveLength(2);
  });
  it('unseats the student in the way when placing from the tray', () => {
    const next = placeStudent([{ studentId: 2, col: 1, row: 0 }], 1, 1, 0);
    expect(next).toEqual([{ studentId: 1, col: 1, row: 0 }]);
  });
});

describe('automatic seating', () => {
  it('fits the whole class', async () => {
    const { autoChart } = await import('./seating');
    for (const n of [12, 20, 25, 30, 36]) {
      const c = autoChart(1, Array.from({ length: n }, (_, i) => i + 1));
      expect(c.cols * c.rows).toBeGreaterThanOrEqual(n);
      expect(c.desks).toHaveLength(n);
      expect(new Set(c.desks.map((d) => `${d.col},${d.row}`)).size).toBe(n);
    }
    expect(autoChart(1, Array.from({ length: 25 }, (_, i) => i)).cols).toBe(6);
  });
});

describe('tic-tac-toe', () => {
  it('finds a winner, a draw, or keeps playing', async () => {
    const { tttResult } = await import('../screens/classmode/games/BoardGames');
    expect(tttResult([0, 0, 0, null, 1, 1, null, null, null])).toBe(0);
    expect(tttResult([1, 0, 0, null, 1, 0, null, null, 1])).toBe(1);
    expect(tttResult([0, 1, 0, 0, 1, 1, 1, 0, 0])).toBe('draw');
    expect(tttResult([0, null, null, null, 1, null, null, null, null])).toBeNull();
  });
});
