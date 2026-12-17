import { describe, expect, it } from 'vitest';
import { nextAnswer, paragraphRubric, planProgress, questionsFromWords, reviewsDue, rubricColumnScores, rubricMax, rubricTotal, ticketStats, ticketsAsResponses } from './assess';
import { computeStudent, valueLookup } from '../grades/gradebook';
import type { ExitTicket, GradeItem, Intervention, Rubric, RubricScore, Word } from '../db/types';

const ticket: ExitTicket = {
  id: 1, classId: 1, date: '2026-10-30', skillId: 7, objective: 'Central idea',
  questions: [{ label: 'Q1', skillId: 7 }, { label: 'Q2', skillId: 7 }, { label: 'Q3', skillId: 8, wordId: 55, setId: 2 }],
  answers: { 10: [1, 1, 0], 11: [0.5, 0, null], 12: [null, null, null] },
};

describe('exit tickets', () => {
  it('cycles answers ✓ → ½ → ✗ → empty', () => {
    expect([nextAnswer(undefined), nextAnswer(1), nextAnswer(0.5), nextAnswer(0), nextAnswer(null)]).toEqual([1, 0.5, 0, null, 1]);
  });
  it('works out % per question, per student and for the class (empty answers ignored)', () => {
    const s = ticketStats(ticket);
    expect(s.perQuestion).toEqual([75, 50, 0]);
    expect(s.perStudent.get(10)).toBe(67);
    expect(s.perStudent.get(11)).toBe(25);
    expect(s.perStudent.has(12)).toBe(false);
    expect(s.classPct).toBe(50); // (1+1+0+0.5+0) / 5
    expect(s.marked).toBe(2);
  });
  it('turns answers into skill answers for Analysis, keeping the word', () => {
    const rs = ticketsAsResponses([ticket]);
    expect(rs).toHaveLength(5);
    expect(rs.every((r) => r.source === 'exit')).toBe(true);
    expect(rs.find((r) => r.studentId === 10 && r.skillId === 8)).toMatchObject({ score: 0, wordId: 55, setId: 2 });
  });
  it('makes 5 questions from a word set, words to review first', () => {
    const words = [1, 2, 3, 4, 5, 6].map((id) => ({ id, setId: 2, order: id, word: `w${id}` })) as Word[];
    const qs = questionsFromWords(words, [6, 4], 7);
    expect(qs).toHaveLength(5);
    expect(qs.slice(0, 2).map((q) => q.wordId)).toEqual([6, 4]);
    expect(qs[0].label).toContain('w6');
  });
});

describe('rubrics', () => {
  const rubric = { id: 3, ...paragraphRubric(4, 3, 1) } as Rubric;
  it('the ready paragraph rubric has 5 criteria, max 20', () => {
    expect(rubric.criteria).toHaveLength(5);
    expect(rubricMax(rubric)).toBe(20);
    expect(rubricTotal(rubric, { levels: { topic: 4, support: 3 } })).toBe(7);
  });
  it('a gradebook column linked to a rubric takes the scaled total', () => {
    const scores: RubricScore[] = [
      { rubricId: 3, studentId: 1, classId: 1, date: '', title: 'Writing 1', comments: {}, levels: { topic: 4, support: 4, organization: 4, grammar: 3, vocab: 3 } },
      { rubricId: 3, studentId: 2, classId: 1, date: '', title: 'Writing 2', comments: {}, levels: { topic: 1 } as Record<string, number> },
    ];
    const m = rubricColumnScores(rubric, scores, 'Writing 1', 10);
    expect(m.get(1)).toBe(9);       // 18 / 20 × 10
    expect(m.has(2)).toBe(false);   // a different task
    const items: GradeItem[] = [{ id: 9, classId: 1, quarter: 1, component: 'writing', label: 'Writing 1', max: 10, order: 0, linkedRubric: { rubricId: 3, title: 'Writing 1' } }];
    const lookup = valueLookup(items, [], [], [], [], { rubrics: [rubric], scores });
    expect(computeStudent(items, lookup(1)).groups.writing).toBe(18); // 9 of 10 → 18 of the 20 writing points
  });
});

describe('intervention plans', () => {
  const plan: Intervention = { id: 1, status: 'active', skillId: 7, classId: 1, studentIds: [10, 11, 12], smartGoal: '', strategyIds: [], startDate: '2026-10-01', reviewDate: '2026-10-15', baseline: { 10: 50, 11: 60 } };
  it('shows before → now and who reached the goal', () => {
    const now: Record<number, number | null> = { 10: 72, 11: 58, 12: null };
    expect(planProgress(plan, (id) => now[id], 70)).toEqual([
      { studentId: 10, before: 50, now: 72, change: 22, met: true },
      { studentId: 11, before: 60, now: 58, change: -2, met: false },
      { studentId: 12, before: null, now: null, change: null, met: false },
    ]);
  });
  it('lists active plans whose review date has come', () => {
    const plans = [plan, { ...plan, id: 2, reviewDate: '2026-11-20' }, { ...plan, id: 3, status: 'achieved' as const }];
    expect(reviewsDue(plans, '2026-10-31').map((p) => p.id)).toEqual([1]);
  });
});
