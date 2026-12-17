// Exit tickets, rubrics and intervention plans: calculations only (no database, no UI), so they are easy to test.
import type { ExitQuestion, ExitTicket, Intervention, OralResponse, Rubric, RubricScore, Word } from '../db/types';

// ── Exit tickets ──

export type Answer = 1 | 0.5 | 0 | null;

/** Cycle used by the result grid: empty → ✓ → ½ → ✗ → empty. */
export const nextAnswer = (a: Answer | undefined): Answer => (a === undefined || a === null ? 1 : a === 1 ? 0.5 : a === 0.5 ? 0 : null);

/** Class results of a ticket: % per question, % per student, class % (unmarked answers are not counted). */
export function ticketStats(t: ExitTicket) {
  const perQuestion = t.questions.map((_, qi) => {
    const vals = Object.values(t.answers).map((a) => a[qi]).filter((v): v is 1 | 0.5 | 0 => v !== null && v !== undefined);
    return vals.length ? Math.round((vals.reduce<number>((x, y) => x + y, 0) / vals.length) * 100) : null;
  });
  const perStudent = new Map<number, number>();
  let sum = 0, n = 0;
  for (const [sid, a] of Object.entries(t.answers)) {
    const vals = a.filter((v): v is 1 | 0.5 | 0 => v !== null && v !== undefined);
    if (!vals.length) continue;
    perStudent.set(Number(sid), Math.round((vals.reduce<number>((x, y) => x + y, 0) / vals.length) * 100));
    sum += vals.reduce<number>((x, y) => x + y, 0);
    n += vals.length;
  }
  return { perQuestion, perStudent, classPct: n ? Math.round((sum / n) * 100) : null, marked: perStudent.size };
}

/**
 * Exit-ticket answers as oral-style answers, so Analysis (Activities) and word mastery can use them.
 * Ids are not stored: these exist only in memory.
 */
export function ticketsAsResponses(tickets: ExitTicket[]): OralResponse[] {
  const out: OralResponse[] = [];
  for (const t of tickets) {
    for (const [sid, answers] of Object.entries(t.answers)) {
      answers.forEach((score, qi) => {
        const q = t.questions[qi];
        if (!q || score === null || score === undefined) return;
        out.push({
          classId: t.classId, studentId: Number(sid), date: t.date, at: `${t.date}T23:59:00`, score, source: 'exit',
          skillId: q.skillId, ...(q.wordId ? { wordId: q.wordId } : {}), ...(q.setId ? { setId: q.setId } : {}),
        });
      });
    }
  }
  return out;
}

/** Five questions from a word set: words to review first, then others ("What does … mean?"). */
export function questionsFromWords(words: Word[], reviewIds: number[], skillId: number, n = 5): ExitQuestion[] {
  const usable = words.filter((w) => w.word.trim());
  // Words to review in their order (weakest first), then the rest of the set.
  const review = reviewIds.map((id) => usable.find((w) => w.id === id)).filter((w): w is Word => !!w);
  const ordered = [...review, ...usable.filter((w) => !reviewIds.includes(w.id!))];
  return ordered.slice(0, n).map((w) => ({ label: `${w.word}: what does it mean? Use it in a sentence.`, skillId, wordId: w.id, setId: w.setId }));
}

// ── Rubrics ──

/** The ready-made rubric for paragraph writing (4 levels), linked to the Writing skill. */
export function paragraphRubric(writingSkillId: number, grammarSkillId = writingSkillId, vocabSkillId = writingSkillId): Omit<Rubric, 'id'> {
  const levels = (d4: string, d3: string, d2: string, d1: string) => [
    { score: 4, descriptor: d4 }, { score: 3, descriptor: d3 }, { score: 2, descriptor: d2 }, { score: 1, descriptor: d1 },
  ];
  return {
    name: 'Paragraph writing', builtIn: 1,
    criteria: [
      { id: 'topic', name: 'Topic sentence', skillId: writingSkillId, levels: levels('Clear, interesting topic sentence that states the main idea', 'Clear topic sentence', 'Topic sentence is unclear or too general', 'No topic sentence') },
      { id: 'support', name: 'Supporting details', skillId: writingSkillId, levels: levels('3+ relevant details with examples', '2–3 relevant details', 'Few or partly relevant details', 'Details missing or off topic') },
      { id: 'organization', name: 'Organization and linking words', skillId: writingSkillId, levels: levels('Logical order, varied linking words, concluding sentence', 'Logical order, some linking words', 'Order is hard to follow; few linking words', 'No clear order') },
      { id: 'grammar', name: 'Grammar and mechanics', skillId: grammarSkillId, levels: levels('Almost no errors in grammar, capitals and punctuation', 'A few errors that do not affect meaning', 'Many errors; meaning sometimes unclear', 'Errors make it hard to understand') },
      { id: 'vocab', name: 'Vocabulary', skillId: vocabSkillId, levels: levels('Precise, varied words including unit vocabulary', 'Appropriate words, some unit vocabulary', 'Simple, repeated words', 'Very limited vocabulary') },
    ],
  };
}

export const rubricMax = (r: Pick<Rubric, 'criteria'>) => r.criteria.reduce((a, c) => a + Math.max(0, ...c.levels.map((l) => l.score)), 0);

/** Total of the levels given (criteria not scored yet count as 0). */
export const rubricTotal = (r: Pick<Rubric, 'criteria'>, s: Pick<RubricScore, 'levels'>) => r.criteria.reduce((a, c) => a + (s.levels[c.id] ?? 0), 0);

/** Rubric scores scaled to a gradebook column (rubricId + title), per student. */
export function rubricColumnScores(rubric: Rubric | undefined, scores: RubricScore[], title: string, columnMax: number): Map<number, number> {
  const out = new Map<number, number>();
  if (!rubric) return out;
  const max = rubricMax(rubric);
  if (!max) return out;
  for (const s of scores) {
    if (s.rubricId !== rubric.id || (s.title ?? '') !== title || !Object.keys(s.levels).length) continue;
    out.set(s.studentId, Math.round((rubricTotal(rubric, s) / max) * columnMax * 100) / 100);
  }
  return out;
}

// ── Intervention plans ──

export interface PlanProgress { studentId: number; before: number | null; now: number | null; change: number | null; met: boolean }

/** Before → now for every student in a plan; `met` = reached the goal (default: the weak line). */
export function planProgress(plan: Intervention, nowPct: (studentId: number) => number | null, weakLine: number): PlanProgress[] {
  const goal = plan.goalPct ?? weakLine;
  return plan.studentIds.map((id) => {
    const before = plan.baseline?.[id] ?? null;
    const now = nowPct(id);
    return { studentId: id, before, now, change: before !== null && now !== null ? Math.round(now - before) : null, met: now !== null && now >= goal };
  });
}

/** Active plans whose review date has come (today or earlier), soonest first. */
export const reviewsDue = (plans: Intervention[], today: string) =>
  plans.filter((p) => p.status === 'active' && p.reviewDate <= today).sort((a, b) => (a.reviewDate < b.reviewDate ? -1 : 1));
