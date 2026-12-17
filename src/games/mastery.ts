// Assessment from games and Class Mode answers. Pure functions so they are easy to test.
import type { ClassData } from '../analysis/engine';
import type { Mark, OralResponse, Question, Test } from '../db/types';
import { FOCUS_WEIGHT } from '../classmode/picker';

export interface WordStat { wordId: number; attempts: number; score: number; pct: number; misses: number }

/** Per-word results (answers with a word, passes not counted). pct = average score × 100. */
export function wordMastery(responses: OralResponse[]): Map<number, WordStat> {
  const out = new Map<number, WordStat>();
  for (const r of responses) {
    if (r.wordId === undefined || r.score === null) continue;
    const s = out.get(r.wordId) ?? { wordId: r.wordId, attempts: 0, score: 0, pct: 0, misses: 0 };
    s.attempts++;
    s.score += r.score;
    if (r.score < 1) s.misses++;
    out.set(r.wordId, s);
  }
  for (const s of out.values()) s.pct = Math.round((s.score / s.attempts) * 1000) / 10;
  return out;
}

/** Word ids below the weak line (with at least one answer), weakest first. */
export function wordsToReview(stats: Map<number, WordStat>, weakBelow: number): number[] {
  return [...stats.values()].filter((s) => s.pct < weakBelow).sort((a, b) => a.pct - b.pct).map((s) => s.wordId);
}

/**
 * Spaced review for the picker: students who got any of `wordIds` wrong (or partly) are picked a bit
 * more often (FOCUS_WEIGHT, bounded like the focus skill).
 */
export function reviewWeights(responses: OralResponse[], wordIds: number[]): Map<number, number> {
  const words = new Set(wordIds);
  const ids = new Set(responses.filter((r) => r.wordId !== undefined && words.has(r.wordId) && r.score !== null && r.score < 1).map((r) => r.studentId));
  return new Map([...ids].map((id) => [id, FOCUS_WEIGHT]));
}

export interface OralSummary { answers: number; pct: number | null }
/** A student's oral answers: from the picker, from games, and games per skill (passes not counted). */
export function studentOral(responses: OralResponse[], studentId: number) {
  const mine = responses.filter((r) => r.studentId === studentId && r.score !== null);
  const sum = (rs: OralResponse[]): OralSummary => ({ answers: rs.length, pct: rs.length ? Math.round((rs.reduce((a, r) => a + (r.score ?? 0), 0) / rs.length) * 100) : null });
  const games = mine.filter((r) => r.source === 'game');
  const bySkill = new Map<number, OralSummary>();
  for (const id of new Set(games.map((r) => r.skillId).filter((x): x is number => x !== undefined))) bySkill.set(id, sum(games.filter((r) => r.skillId === id)));
  return { picker: sum(mine.filter((r) => r.source === 'picker')), games: sum(games), bySkill };
}

/**
 * Oral answers (games and picker answers that have a skill) as test-like data, so the analysis
 * engine can use them unchanged: one pseudo "test" per day, one pseudo "question" per student,
 * skill and day (max = answers that day, score = points). Ids are negative so they never clash.
 */
export function oralAsClassData(responses: OralResponse[]): Pick<ClassData, 'tests' | 'questions' | 'marks'> {
  const usable = responses.filter((r) => r.skillId !== undefined && r.score !== null);
  const days = [...new Set(usable.map((r) => r.date))].sort();
  const tests: Test[] = days.map((date, i) => ({ id: -(i + 1), classId: usable[0]?.classId ?? 0, title: `Class activities ${date}`, date }));
  const testId = new Map(days.map((d, i) => [d, -(i + 1)]));
  const cells = new Map<string, { testId: number; studentId: number; skillId: number; n: number; score: number }>();
  for (const r of usable) {
    const k = `${r.date}|${r.studentId}|${r.skillId}`;
    const c = cells.get(k) ?? { testId: testId.get(r.date)!, studentId: r.studentId, skillId: r.skillId!, n: 0, score: 0 };
    c.n++;
    c.score += r.score!;
    cells.set(k, c);
  }
  const questions: Question[] = [];
  const marks: Mark[] = [];
  let q = -1;
  for (const c of cells.values()) {
    questions.push({ id: q, testId: c.testId, label: 'Oral', maxMarks: c.n, skillId: c.skillId, order: 0 });
    marks.push({ testId: c.testId, studentId: c.studentId, questionId: q, score: c.score });
    q--;
  }
  return { tests, questions, marks };
}

export type DataSource = 'tests' | 'games' | 'both';

/** Class data for the chosen source: tests only, games/oral only, or both together. */
export function withSource(data: ClassData, responses: OralResponse[], source: DataSource): ClassData {
  if (source === 'tests') return data;
  const oral = oralAsClassData(responses);
  if (source === 'games') return { ...data, ...oral };
  return {
    ...data,
    tests: [...data.tests, ...oral.tests].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    questions: [...data.questions, ...oral.questions],
    marks: [...data.marks, ...oral.marks],
  };
}
