// Group making for Class Mode. Pure functions so they are easy to test.
import type { SkillScore } from '../analysis/engine';
import { secureRandom, type Rand } from './picker';

export interface MadeGroups { groups: number[][]; skillIds?: (number | null)[] }

export function shuffle<T>(items: T[], rand: Rand = secureRandom): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** How many groups of about `size` students (at least 1). */
export const groupCount = (students: number, size: number) => Math.max(1, Math.ceil(students / Math.max(1, size)));

/** Deal students into `k` groups in order (1, 2, 3, 1, 2, 3…), so sizes differ by at most one. */
function deal(ids: number[], k: number): number[][] {
  const groups: number[][] = Array.from({ length: k }, () => []);
  ids.forEach((id, i) => groups[i % k].push(id));
  return groups;
}

/** Random groups of about `size`. */
export function randomGroups(ids: number[], size: number, rand: Rand = secureRandom): MadeGroups {
  return { groups: deal(shuffle(ids, rand), groupCount(ids.length, size)) };
}

/** A student's overall level: the average of their skill %, or null with no marks yet. */
export function overallLevel(scores: SkillScore[] | undefined): number | null {
  if (!scores?.length) return null;
  return scores.reduce((a, s) => a + s.pct, 0) / scores.length;
}

/**
 * Mixed-ability groups: students sorted by level and dealt "snake" style (1→k, then k→1), so
 * every group gets a similar mix of stronger and weaker students. Students without marks are
 * placed in the middle of the order.
 */
export function mixedGroups(ids: number[], level: (id: number) => number | null, size: number, rand: Rand = secureRandom): MadeGroups {
  const known = ids.filter((id) => level(id) !== null);
  const mid = known.length ? known.reduce((a, id) => a + level(id)!, 0) / known.length : 0;
  // Shuffle first so equal levels are not always grouped the same way.
  const order = shuffle(ids, rand).sort((a, b) => (level(b) ?? mid) - (level(a) ?? mid));
  const k = groupCount(ids.length, size);
  const groups: number[][] = Array.from({ length: k }, () => []);
  order.forEach((id, i) => {
    const lap = Math.floor(i / k);
    const pos = i % k;
    groups[lap % 2 === 0 ? pos : k - 1 - pos].push(id);
  });
  return { groups };
}

/**
 * Same-need groups: each student joins the group of their weakest weak skill (below the weak line).
 * Large groups are split to about `size`. Students with no weak skill form "mixed" groups at the end
 * (skillId null).
 */
export function needGroups(ids: number[], byStudent: Map<number, SkillScore[]>, size: number, rand: Rand = secureRandom): MadeGroups {
  const bySkill = new Map<number, number[]>();
  const rest: number[] = [];
  for (const id of ids) {
    const weak = (byStudent.get(id) ?? []).filter((s) => s.band === 'weakness').sort((a, b) => a.pct - b.pct)[0];
    if (weak) bySkill.set(weak.skillId, [...(bySkill.get(weak.skillId) ?? []), id]);
    else rest.push(id);
  }
  const groups: number[][] = [];
  const skillIds: (number | null)[] = [];
  [...bySkill.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([skillId, members]) => {
    for (const g of deal(shuffle(members, rand), groupCount(members.length, size))) { groups.push(g); skillIds.push(skillId); }
  });
  if (rest.length) for (const g of deal(shuffle(rest, rand), groupCount(rest.length, size))) { groups.push(g); skillIds.push(null); }
  return { groups, skillIds };
}
