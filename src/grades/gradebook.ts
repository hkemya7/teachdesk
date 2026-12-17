// Quarter gradebook calculator. It follows the school's Q1–Q4 sheet formulas:
//
//   Class Work   = AVERAGE(CW1..CWn) × 5 / 7               → /5
//   Project      = Project                                   → /5    (Class Work & Project = /10)
//   Homework     = AVERAGE(HW1..HWn) × 5 / 3               → /5
//   Attendance   = Attendance                                → /5
//   Comp quizzes = AVERAGE(Quiz 1, Quiz 2)                   → /5
//   Extra        = Extra selection                           → /5    (Total Quizzes = /10)
//   Tests        = Test 1 + Test 2                           → /50
//   Writing      = Writing 1 + Writing 2                     → /20
//   Total        = all of the above                          → /100
//   Analysis (Tests %) = (Total Quizzes + Total Tests) × 10 / 6   → the % used by the 70% tracker
//
// "Average" components ignore empty cells (like Excel's AVERAGE). "Sum" components add the
// marks entered so far (empty = not counted), exactly like the sheet's SUM.

import type { Grade, GradeComponent, GradeItem, Mark, Question, Rubric, RubricScore, Test } from '../db/types';
import { rubricColumnScores } from '../assess/assess';
import { db } from '../db/schema';

export interface ComponentDef {
  key: GradeComponent;
  label: string;
  labelAr: string;
  weight: number;                       // points in the /100 total
  combine: 'avg' | 'sum';
  defaults: [label: string, max: number][];
}

export const COMPONENTS: ComponentDef[] = [
  { key: 'cw', label: 'Class Work', labelAr: 'عمل الصف', weight: 5, combine: 'avg', defaults: [['CW1', 7], ['CW2', 7], ['CW3', 7], ['CW4', 7]] },
  { key: 'project', label: 'Project', labelAr: 'المشروع', weight: 5, combine: 'sum', defaults: [['Project', 5]] },
  { key: 'hw', label: 'Homework', labelAr: 'الواجب', weight: 5, combine: 'avg', defaults: [['HW1', 3], ['HW2', 3], ['HW3', 3], ['HW4', 3]] },
  { key: 'attendance', label: 'Attendance', labelAr: 'الحضور', weight: 5, combine: 'sum', defaults: [['Attendance', 5]] },
  { key: 'quiz', label: 'Comprehension quizzes', labelAr: 'اختبارات الفهم القصيرة', weight: 5, combine: 'avg', defaults: [['Quiz 1', 5], ['Quiz 2', 5]] },
  { key: 'extra', label: 'Extra selection', labelAr: 'القطعة الإضافية', weight: 5, combine: 'sum', defaults: [['Extra', 5]] },
  { key: 'test', label: 'Tests', labelAr: 'الاختبارات', weight: 50, combine: 'sum', defaults: [['Test 1', 25], ['Test 2', 25]] },
  { key: 'writing', label: 'Writing', labelAr: 'الكتابة', weight: 20, combine: 'sum', defaults: [['Writing 1', 10], ['Writing 2', 10]] },
];

export type GroupKey = 'cwp' | 'hw' | 'attendance' | 'quizzes' | 'tests' | 'writing';
export const GROUPS: { key: GroupKey; label: string; labelAr: string; max: number; components: GradeComponent[] }[] = [
  { key: 'cwp', label: 'Class Work & Project', labelAr: 'عمل الصف والمشروع', max: 10, components: ['cw', 'project'] },
  { key: 'hw', label: 'Homework', labelAr: 'الواجب', max: 5, components: ['hw'] },
  { key: 'attendance', label: 'Attendance', labelAr: 'الحضور', max: 5, components: ['attendance'] },
  { key: 'quizzes', label: 'Quizzes', labelAr: 'الاختبارات القصيرة', max: 10, components: ['quiz', 'extra'] },
  { key: 'tests', label: 'Tests', labelAr: 'الاختبارات', max: 50, components: ['test'] },
  { key: 'writing', label: 'Writing', labelAr: 'الكتابة', max: 20, components: ['writing'] },
];

export const componentDef = (key: GradeComponent) => COMPONENTS.find((c) => c.key === key)!;

/** Default columns for a new quarter. */
export function defaultItems(classId: number, quarter: 1 | 2 | 3 | 4): Omit<GradeItem, 'id'>[] {
  let order = 0;
  return COMPONENTS.flatMap((c) => c.defaults.map(([label, max]) => ({ classId, quarter, component: c.key, label, max, order: order++ })));
}

/** Create the default columns for a quarter once (safe to call twice at the same time). */
export function ensureQuarterItems(classId: number, quarter: 1 | 2 | 3 | 4) {
  return db.transaction('rw', db.gradeItems, async () => {
    const n = await db.gradeItems.where('[classId+quarter]').equals([classId, quarter]).count();
    if (n === 0) await db.gradeItems.bulkAdd(defaultItems(classId, quarter));
  });
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Score for a column linked to an app test: the test total scaled to the column's max. */
export function linkedScores(item: GradeItem, tests: Test[], questions: Question[], marks: Mark[]): Map<number, number> {
  const out = new Map<number, number>();
  const test = tests.find((x) => x.id === item.linkedTestId);
  if (!test) return out;
  const qs = questions.filter((q) => q.testId === test.id);
  const max = qs.reduce((a, q) => a + q.maxMarks, 0);
  if (!max) return out;
  const totals = new Map<number, number>();
  marks.filter((m) => m.testId === test.id && m.score != null).forEach((m) => totals.set(m.studentId, (totals.get(m.studentId) ?? 0) + (m.score ?? 0)));
  totals.forEach((total, sid) => out.set(sid, r2((total / max) * item.max)));
  return out;
}

export interface StudentGrades {
  components: Partial<Record<GradeComponent, number>>;  // points per component (e.g. cw out of 5)
  groups: Partial<Record<GroupKey, number>>;            // points per group (e.g. cwp out of 10)
  total: number | null;                                 // out of 100
  analysisPct: number | null;                           // (quizzes + tests) / 60 × 100
}

/** Calculate one student's quarter grades from the column values. */
export function computeStudent(items: GradeItem[], value: (item: GradeItem) => number | undefined): StudentGrades {
  const components: Partial<Record<GradeComponent, number>> = {};
  for (const c of COMPONENTS) {
    const cols = items.filter((i) => i.component === c.key && i.max > 0);
    if (!cols.length) continue;
    const entered = cols.map((i) => ({ i, v: value(i) })).filter((x): x is { i: GradeItem; v: number } => x.v !== undefined);
    if (!entered.length) continue;
    if (c.combine === 'avg') {
      // AVERAGE of the entered marks, scaled from the column max to the component weight.
      components[c.key] = r2((entered.reduce((a, x) => a + x.v / x.i.max, 0) / entered.length) * c.weight);
    } else {
      // SUM of the entered marks, scaled from the sum of all column maxes to the weight.
      const allMax = cols.reduce((a, i) => a + i.max, 0);
      components[c.key] = r2((entered.reduce((a, x) => a + x.v, 0) / allMax) * c.weight);
    }
  }
  const groups: Partial<Record<GroupKey, number>> = {};
  for (const g of GROUPS) {
    const parts = g.components.map((k) => components[k]).filter((v): v is number => v !== undefined);
    if (parts.length) groups[g.key] = r2(parts.reduce((a, b) => a + b, 0));
  }
  const groupVals = Object.values(groups);
  const total = groupVals.length ? r2(groupVals.reduce((a, b) => a + b, 0)) : null;
  const hasAnalysis = groups.quizzes !== undefined || groups.tests !== undefined;
  const analysisPct = hasAnalysis ? r2((((groups.quizzes ?? 0) + (groups.tests ?? 0)) * 10) / 6) : null;
  return { components, groups, total, analysisPct };
}

/** Rubrics and their scores, for columns linked to a rubric assessment. */
export interface RubricData { rubrics: Rubric[]; scores: RubricScore[] }

/** All rubrics plus this class's rubric scores. */
export async function loadRubricData(classId: number): Promise<RubricData> {
  const [rubrics, scores] = await Promise.all([db.rubrics.toArray(), db.rubricScores.where('classId').equals(classId).toArray()]);
  return { rubrics, scores };
}

/** Build a value lookup from stored grades plus linked-test and linked-rubric columns. */
export function valueLookup(items: GradeItem[], grades: Grade[], tests: Test[], questions: Question[], marks: Mark[], rubric?: RubricData) {
  const stored = new Map<string, number>();
  grades.forEach((g) => stored.set(`${g.itemId}:${g.studentId}`, g.score));
  const linked = new Map<number, Map<number, number>>();
  items.filter((i) => i.linkedTestId).forEach((i) => linked.set(i.id!, linkedScores(i, tests, questions, marks)));
  items.filter((i) => i.linkedRubric && !i.linkedTestId).forEach((i) => linked.set(i.id!, rubricColumnScores(rubric?.rubrics.find((r) => r.id === i.linkedRubric!.rubricId), rubric?.scores ?? [], i.linkedRubric!.title, i.max)));
  return (studentId: number) => (item: GradeItem): number | undefined =>
    item.linkedTestId || item.linkedRubric ? linked.get(item.id!)?.get(studentId) : stored.get(`${item.id}:${studentId}`);
}

/** A column "fails" a student below 60% of its max (the sheet counts quizzes < 3/5 and tests < 15/25). */
export const isFailingMark = (v: number, max: number, failBelow: number) => v < (max * failBelow) / 100;
