// Fair name picking for Class Mode. Pure functions (no database, no UI) so they are easy to test.
//
// Rules:
//  - Rounds: nobody is picked twice until everyone in the class has had a turn.
//  - Absent students can be skipped (they stay in the round for later).
//  - Focus skill: students weak in the chosen skill get a higher weight, capped at FOCUS_WEIGHT,
//    so they are picked a bit more often within the round but everyone still gets a turn.

/** How much more likely a focus student is to be picked than others (bounded on purpose). */
export const FOCUS_WEIGHT = 2;

export type Rand = () => number;

/** Secure random number in [0, 1). */
export const secureRandom: Rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** The students still to pick this round (only current class members), or everyone when the round is over. */
export function roundRemaining(saved: number[] | undefined, classIds: number[]): number[] {
  const ids = new Set(classIds);
  const left = (saved ?? []).filter((id) => ids.has(id));
  return left.length ? left : [...classIds];
}

/** One weighted random choice. Weights default to 1; values are clamped to [1, FOCUS_WEIGHT]. */
export function weightedChoice(pool: number[], weights: Map<number, number> | undefined, rand: Rand): number {
  const w = pool.map((id) => Math.min(FOCUS_WEIGHT, Math.max(1, weights?.get(id) ?? 1)));
  const total = w.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= w[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** Weights for the focus skill: FOCUS_WEIGHT for weak students, 1 for everyone else. */
export function focusWeights(weakIds: Iterable<number>): Map<number, number> {
  return new Map([...weakIds].map((id) => [id, FOCUS_WEIGHT]));
}

export interface PickResult {
  picked: number[];
  /** What to save as the round's "still to pick" list. */
  remaining: number[];
  /** True when the round ran out and a new one started during this pick. */
  newRound: boolean;
}

/**
 * Pick `n` different students.
 * `remaining`: this round's list (from roundRemaining). `absent`: skipped when `skipAbsent`.
 * When the round has fewer available students than `n`, they are all picked and a new round
 * starts for the rest (without repeating anyone in this same pick).
 */
export function pickStudents(opts: {
  classIds: number[]; remaining: number[]; n: number; absent?: Iterable<number>; skipAbsent?: boolean;
  weights?: Map<number, number>; rand?: Rand;
}): PickResult {
  const { classIds, n, weights } = opts;
  const rand = opts.rand ?? secureRandom;
  const absent = new Set(opts.skipAbsent === false ? [] : opts.absent ?? []);
  let remaining = [...opts.remaining];
  let newRound = false;
  const picked: number[] = [];
  const presentCount = classIds.filter((id) => !absent.has(id)).length;
  const want = Math.min(n, presentCount);

  while (picked.length < want) {
    let pool = remaining.filter((id) => !absent.has(id) && !picked.includes(id));
    if (!pool.length) {
      // Round over: start a new one with everyone (minus those just picked in this call).
      remaining = classIds.filter((id) => !picked.includes(id));
      newRound = true;
      pool = remaining.filter((id) => !absent.has(id));
      if (!pool.length) break;
    }
    const id = weightedChoice(pool, weights, rand);
    picked.push(id);
    remaining = remaining.filter((x) => x !== id);
  }
  return { picked, remaining, newRound };
}

/** Random choice from a list (e.g. a team to answer). */
export function pickOne<T>(items: T[], rand: Rand = secureRandom): T | undefined {
  return items.length ? items[Math.floor(rand() * items.length)] : undefined;
}
