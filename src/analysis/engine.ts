// Rule-based analysis engine. Pure functions (no database, no UI) so results are
// predictable and easy to check. Everything is recalculated from raw marks.
//
// Summative data today = test marks. Rubric scores (phase 5) will plug into
// `collectItems` so they feed the same skill percentages.

import type { Mark, Question, Skill, Student, Test } from '../db/types';

export type Band = 'strength' | 'developing' | 'weakness';
export type Trend = 'improving' | 'declining' | 'stable';
/**
 * strengthMin: % at or above = Strength.
 * developingMin: % at or above = mastered (Developing or Strength); below = Weakness ("weak", 0 in the 1/0 column).
 * failBelow: overall test % below this = Fail.
 */
export interface Thresholds { strengthMin: number; developingMin: number; failBelow: number }

export interface ClassData {
  students: Student[];
  skills: Skill[];
  tests: Test[];            // sorted oldest → newest
  questions: Question[];
  marks: Mark[];
}

export interface SkillScore {
  skillId: number;
  earned: number;
  possible: number;
  pct: number;              // 0–100
  band: Band;
  history: { testId: number; date: string; pct: number }[]; // per test, oldest → newest
  trend: Trend | null;      // null = fewer than 2 data points
}

export function bandFor(pct: number, t: Thresholds): Band {
  if (pct >= t.strengthMin) return 'strength';
  if (pct >= t.developingMin) return 'developing';
  return 'weakness';
}

/**
 * Trend from a series of percentages using a least-squares line.
 * The total change along the fitted line must be more than 5 points
 * to count as improving/declining.
 */
export function trendOf(values: number[]): Trend | null {
  const n = values.length;
  if (n < 2) return null;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  values.forEach((y, x) => { num += (x - meanX) * (y - meanY); den += (x - meanX) ** 2; });
  const change = (num / den) * (n - 1);
  if (change > 5) return 'improving';
  if (change < -5) return 'declining';
  return 'stable';
}

const round = (x: number) => Math.round(x * 10) / 10;

/** Per-skill scores for one student across all tests (unmarked questions are ignored). */
export function studentSkillScores(data: ClassData, studentId: number, t: Thresholds): SkillScore[] {
  const qById = new Map(data.questions.map((q) => [q.id!, q]));
  const testDate = new Map(data.tests.map((x) => [x.id!, x.date]));
  // skillId → testId → {earned, possible}
  const acc = new Map<number, Map<number, { e: number; p: number }>>();
  for (const m of data.marks) {
    if (m.studentId !== studentId || m.score == null) continue;
    const q = qById.get(m.questionId);
    if (!q || !q.maxMarks) continue;
    const perTest = acc.get(q.skillId) ?? new Map();
    const cell = perTest.get(m.testId) ?? { e: 0, p: 0 };
    cell.e += Math.min(m.score, q.maxMarks);
    cell.p += q.maxMarks;
    perTest.set(m.testId, cell);
    acc.set(q.skillId, perTest);
  }
  const out: SkillScore[] = [];
  for (const [skillId, perTest] of acc) {
    let e = 0, p = 0;
    const history = [...perTest.entries()]
      .map(([testId, c]) => { e += c.e; p += c.p; return { testId, date: testDate.get(testId) ?? '', pct: round((c.e / c.p) * 100) }; })
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const pct = round((e / p) * 100);
    out.push({ skillId, earned: e, possible: p, pct, band: bandFor(pct, t), history, trend: trendOf(history.map((h) => h.pct)) });
  }
  return sortBySkillOrder(out, data.skills);
}

export function sortBySkillOrder<T extends { skillId: number }>(rows: T[], skills: Skill[]): T[] {
  const order = new Map(skills.map((s) => [s.id!, s.order]));
  return rows.sort((a, b) => (order.get(a.skillId) ?? 99) - (order.get(b.skillId) ?? 99));
}

export interface ClassSkillRow { skillId: number; avg: number; band: Band; counts: Record<Band, number>; trend: Trend | null }

/** Class average per skill = average of each student's skill %. */
export function classSkillSummary(data: ClassData, t: Thresholds) {
  const byStudent = new Map<number, SkillScore[]>();
  data.students.forEach((s) => byStudent.set(s.id!, studentSkillScores(data, s.id!, t)));

  const perSkill = new Map<number, { pcts: number[]; counts: Record<Band, number> }>();
  for (const scores of byStudent.values()) {
    for (const sc of scores) {
      const row = perSkill.get(sc.skillId) ?? { pcts: [], counts: { strength: 0, developing: 0, weakness: 0 } };
      row.pcts.push(sc.pct);
      row.counts[sc.band]++;
      perSkill.set(sc.skillId, row);
    }
  }
  // Class trend per skill: class average per test, oldest → newest.
  const classHistory = (skillId: number) => data.tests.map((test) => {
    const vals: number[] = [];
    for (const scores of byStudent.values()) {
      const h = scores.find((x) => x.skillId === skillId)?.history.find((x) => x.testId === test.id);
      if (h) vals.push(h.pct);
    }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }).filter((v): v is number => v !== null);

  const rows: ClassSkillRow[] = [...perSkill.entries()].map(([skillId, r]) => {
    const avg = round(r.pcts.reduce((a, b) => a + b, 0) / r.pcts.length);
    return { skillId, avg, band: bandFor(avg, t), counts: r.counts, trend: trendOf(classHistory(skillId)) };
  });
  return { rows: sortBySkillOrder(rows, data.skills), byStudent };
}

export interface SmartGroup { skillId: number; members: { studentId: number; pct: number }[] }

/** Students who share the same weakness, weakest first. Biggest groups first. */
export function smartGroups(byStudent: Map<number, SkillScore[]>): SmartGroup[] {
  const groups = new Map<number, { studentId: number; pct: number }[]>();
  for (const [studentId, scores] of byStudent) {
    for (const sc of scores) {
      if (sc.band !== 'weakness') continue;
      const g = groups.get(sc.skillId) ?? [];
      g.push({ studentId, pct: sc.pct });
      groups.set(sc.skillId, g);
    }
  }
  return [...groups.entries()]
    .map(([skillId, members]) => ({ skillId, members: members.sort((a, b) => a.pct - b.pct) }))
    .sort((a, b) => b.members.length - a.members.length);
}

export interface TestStats {
  maxTotal: number;
  results: { studentId: number; total: number; pct: number; complete: boolean; pass: boolean }[]; // only students with at least one mark
  failures: number;
  passRate: number | null;  // % of students who passed
  avgPct: number | null;
  distribution: { label: string; count: number }[]; // 10 bins of 10%
  questions: { question: Question; avgPct: number | null; marked: number }[];
}

/** Totals, pass/fail, score distribution and question difficulty for one test. */
export function testStats(test: Test, questions: Question[], marks: Mark[], students: Student[], failBelow = 60): TestStats {
  const qs = questions.filter((q) => q.testId === test.id).sort((a, b) => a.order - b.order);
  const maxTotal = qs.reduce((a, q) => a + q.maxMarks, 0);
  const ms = marks.filter((m) => m.testId === test.id && m.score != null);
  const results = students.map((s) => {
    const mine = ms.filter((m) => m.studentId === s.id);
    const total = mine.reduce((a, m) => a + (m.score ?? 0), 0);
    const pct = maxTotal ? round((total / maxTotal) * 100) : 0;
    return { studentId: s.id!, total: round(total), pct, complete: mine.length === qs.length, pass: pct >= failBelow, has: mine.length > 0 };
  }).filter((r) => r.has).map(({ has: _has, ...r }) => r);
  const failures = results.filter((r) => !r.pass).length;

  const distribution = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}–${i === 9 ? 100 : i * 10 + 9}`, count: 0 }));
  results.forEach((r) => { distribution[Math.min(9, Math.floor(r.pct / 10))].count++; });

  const questionsOut = qs.map((q) => {
    const qm = ms.filter((m) => m.questionId === q.id);
    const avg = qm.length && q.maxMarks ? round((qm.reduce((a, m) => a + (m.score ?? 0), 0) / qm.length / q.maxMarks) * 100) : null;
    return { question: q, avgPct: avg, marked: qm.length };
  });

  return {
    maxTotal,
    results,
    failures,
    passRate: results.length ? round(((results.length - failures) / results.length) * 100) : null,
    avgPct: results.length ? round(results.reduce((a, r) => a + r.pct, 0) / results.length) : null,
    distribution,
    questions: questionsOut,
  };
}

/** A student's overall % = average of their test percentages; pass if at or above the fail line. */
export function studentOverall(data: ClassData, studentId: number, failBelow: number): { pct: number; pass: boolean; tests: number } | null {
  const student = data.students.find((s) => s.id === studentId);
  if (!student) return null;
  const pcts = data.tests
    .map((test) => testStats(test, data.questions, data.marks, [student], failBelow).results[0]?.pct)
    .filter((p): p is number => p !== undefined);
  if (!pcts.length) return null;
  const pct = round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
  return { pct, pass: pct >= failBelow, tests: pcts.length };
}

export interface TestSkillRow {
  skillId: number;
  max: number;              // marks available for this skill in the test
  avgPct: number;           // class average % for the skill
  mastered: number;         // students at or above the "weak" line (the 1s in the 1/0 column)
  taken: number;            // students with marks for the skill
  masteredPct: number;      // mastered ÷ taken × 100  (e.g. 13 of 19 = 68.42%)
  perStudent: Map<number, { score: number; pct: number; mastered: boolean }>;
}

/**
 * Per-skill analysis of one test, like the school's test-analysis sheet:
 * each student's score and % per skill, 1/0 for mastered/weak, and the
 * number and % of students who mastered each skill.
 */
export function testSkillAnalysis(test: Test, questions: Question[], marks: Mark[], students: Student[], skills: Skill[], t: Thresholds): TestSkillRow[] {
  const qs = questions.filter((q) => q.testId === test.id);
  const bySkill = new Map<number, Question[]>();
  qs.forEach((q) => bySkill.set(q.skillId, [...(bySkill.get(q.skillId) ?? []), q]));
  const ms = marks.filter((m) => m.testId === test.id && m.score != null);

  const rows: TestSkillRow[] = [];
  for (const [skillId, sq] of bySkill) {
    const max = sq.reduce((a, q) => a + q.maxMarks, 0);
    const perStudent = new Map<number, { score: number; pct: number; mastered: boolean }>();
    for (const s of students) {
      const mine = ms.filter((m) => m.studentId === s.id && sq.some((q) => q.id === m.questionId));
      if (!mine.length) continue;
      // Only count questions this student was marked on, so a half-marked paper isn't unfair.
      const possible = sq.filter((q) => mine.some((m) => m.questionId === q.id)).reduce((a, q) => a + q.maxMarks, 0);
      const score = mine.reduce((a, m) => a + (m.score ?? 0), 0);
      const pct = possible ? round((score / possible) * 100) : 0;
      perStudent.set(s.id!, { score: round(score), pct, mastered: pct >= t.developingMin });
    }
    const vals = [...perStudent.values()];
    const mastered = vals.filter((v) => v.mastered).length;
    rows.push({
      skillId, max, perStudent, mastered, taken: vals.length,
      avgPct: vals.length ? round(vals.reduce((a, v) => a + v.pct, 0) / vals.length) : 0,
      masteredPct: vals.length ? Math.round((mastered / vals.length) * 10000) / 100 : 0,
    });
  }
  return sortBySkillOrder(rows, skills);
}
