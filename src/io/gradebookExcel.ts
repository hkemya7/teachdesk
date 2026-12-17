// Gradebook ⇄ Excel, in the layout of the school's "Excel Sheet SY 26-27" workbook
// (sheets Q1–Q4 plus "Tracker 70%"). Loaded on demand.
import * as XLSX from 'xlsx';
import { db } from '../db/schema';
import type { GradeComponent, GradeItem, Student } from '../db/types';
import { COMPONENTS, GROUPS, computeStudent, isFailingMark, loadRubricData, valueLookup } from '../grades/gradebook';
import { getSetting } from '../db/settings';
import type { Lang } from '../i18n/useT';
import { XLSX_MIME } from './studentImport';

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim();
const r2 = (x: number) => Math.round(x * 100) / 100;

// ── Export ──

async function loadQuarter(classId: number, quarter: 1 | 2 | 3 | 4) {
  const items = await db.gradeItems.where('[classId+quarter]').equals([classId, quarter]).sortBy('order');
  const grades = items.length ? await db.grades.where('itemId').anyOf(items.map((i) => i.id!)).toArray() : [];
  return { items, grades };
}

/** Quarter sheet: Sn | Name | Total | each component's columns and totals | Analysis | Writing … */
function quarterSheet(students: Student[], items: GradeItem[], lookup: ReturnType<typeof valueLookup>, failBelow: number): XLSX.WorkSheet {
  const ofComp = (k: GradeComponent) => items.filter((i) => i.component === k).sort((a, b) => a.order - b.order);
  type C = { head: string; max: number | string; get: (s: Student) => number | string | null; failCount?: boolean; item?: GradeItem };
  const cols: C[] = [];
  const res = new Map(students.map((s) => [s.id!, computeStudent(items, lookup(s.id!))]));
  const item = (i: GradeItem): C => ({ head: i.label, max: i.max, get: (s) => lookup(s.id!)(i) ?? null, failCount: i.component === 'quiz' || i.component === 'test', item: i });
  const comp = (k: GradeComponent, head: string): C => ({ head, max: COMPONENTS.find((c) => c.key === k)!.weight, get: (s) => res.get(s.id!)?.components[k] ?? null });
  const group = (k: (typeof GROUPS)[number]['key'], head: string): C => ({ head, max: GROUPS.find((g) => g.key === k)!.max, get: (s) => res.get(s.id!)?.groups[k] ?? null });

  cols.push({ head: 'Total', max: 100, get: (s) => res.get(s.id!)?.total ?? null });
  ofComp('cw').forEach((i) => cols.push(item(i)));
  cols.push(comp('cw', 'CW out of 5'));
  ofComp('project').forEach((i) => cols.push(item(i)));
  cols.push(group('cwp', 'Total Class Work & Project'));
  ofComp('hw').forEach((i) => cols.push(item(i)));
  cols.push(comp('hw', 'HW out of 5'));
  ofComp('attendance').forEach((i) => cols.push(item(i)));
  ofComp('quiz').forEach((i) => cols.push(item(i)));
  cols.push(comp('quiz', 'average comp'));
  ofComp('extra').forEach((i) => cols.push(item(i)));
  cols.push(group('quizzes', 'Total Quizzes'));
  ofComp('test').forEach((i) => cols.push(item(i)));
  cols.push(group('tests', 'Total Tests'));
  cols.push({ head: 'Analysis Tests', max: 60, get: (s) => { const g = res.get(s.id!)?.groups; return g && (g.quizzes !== undefined || g.tests !== undefined) ? r2((g.quizzes ?? 0) + (g.tests ?? 0)) : null; } });
  cols.push({ head: 'Analysis %', max: 100, get: (s) => res.get(s.id!)?.analysisPct ?? null });
  ofComp('writing').forEach((i) => cols.push(item(i)));
  cols.push(group('writing', 'Total Writing'));

  const aoa: (string | number | null)[][] = [
    ['Sn', 'Name', ...cols.map((c) => c.head)],
    ['', '', ...cols.map((c) => c.max)],
    ...students.map((s, i) => [i + 1, s.name, ...cols.map((c) => c.get(s))]),
  ];
  const avgOf = (c: C) => { const v = students.map(c.get).filter((x): x is number => typeof x === 'number'); return v.length ? r2(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  aoa.push(['Average', '', ...cols.map(avgOf)]);
  aoa.push(['Percentage', '', ...cols.map((c) => { const a = avgOf(c); return a !== null && typeof c.max === 'number' ? r2(a / c.max) : null; })]);
  aoa.push(['', 'Number of failures', ...cols.map((c) => (c.failCount && c.item ? students.filter((s) => { const v = c.get(s); return typeof v === 'number' && isFailingMark(v, c.item!.max, failBelow); }).length : null))]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Percentage row as %.
  const pr = aoa.length - 2;
  cols.forEach((_, ci) => { const cell = ws[XLSX.utils.encode_cell({ r: pr, c: ci + 2 })]; if (cell && cell.t === 'n') cell.z = '0%'; });
  ws['!cols'] = [{ wch: 5 }, { wch: 34 }, ...cols.map((c) => ({ wch: Math.max(7, Math.min(16, c.head.length + 1)) }))];
  return ws;
}

/** Whole gradebook: Q1–Q4 sheets plus the Tracker 70% sheet. */
export async function gradebookWorkbook(classId: number, lang: Lang) {
  const cls = await db.classes.get(classId);
  const students = await db.students.where('classId').equals(classId).sortBy('id'); // official list order (Sn)
  const tests = await db.tests.where('classId').equals(classId).toArray();
  const testIds = tests.map((x) => x.id!);
  const questions = await db.questions.where('testId').anyOf(testIds).toArray();
  const marks = await db.marks.where('testId').anyOf(testIds).toArray();
  const rubric = await loadRubricData(classId);
  const failBelow = await getSetting('failBelow');
  const weakBelow = await getSetting('developingMin');
  const wb = XLSX.utils.book_new();
  const analysisByQ: Record<number, Map<number, number | null>> = {};

  for (const q of [1, 2, 3, 4] as const) {
    const { items, grades } = await loadQuarter(classId, q);
    if (!items.length) continue;
    const lookup = valueLookup(items, grades, tests, questions, marks, rubric);
    analysisByQ[q] = new Map(students.map((s) => [s.id!, computeStudent(items, lookup(s.id!)).analysisPct]));
    XLSX.utils.book_append_sheet(wb, quarterSheet(students, items, lookup, failBelow), `Q${q}`);
  }

  // Tracker 70%: quarter %s, semester averages, case, reasons, action plan, notes.
  const tracker = await db.tracker.where('classId').equals(classId).toArray();
  const pct = (q: number, sid: number) => analysisByQ[q]?.get(sid) ?? null;
  const mean = (a: (number | null)[]) => { const v = a.filter((x): x is number => x !== null); return v.length ? r2(v.reduce((x, y) => x + y, 0) / v.length) : null; };
  const rows = students.map((s, i) => {
    const tr = tracker.find((x) => x.studentId === s.id);
    return [i + 1, s.name, tr?.cases.join(', ') ?? '', pct(1, s.id!), tr?.reasons.join(', ') ?? '', pct(2, s.id!), tr?.actions.join(', ') ?? '',
      mean([pct(1, s.id!), pct(2, s.id!)]), pct(3, s.id!), tr?.progress ?? '', pct(4, s.id!), mean([pct(3, s.id!), pct(4, s.id!)]), tr?.comments ?? ''];
  });
  const countWeak = (col: number) => rows.filter((r) => typeof r[col] === 'number' && (r[col] as number) < weakBelow).length;
  const tws = XLSX.utils.aoa_to_sheet([
    ['', 'Name', 'Case', 'Q1', 'Weakness reason', 'Q2', 'Action plan', 'MID YEAR', 'Q3', 'Progress notes and recommendations', 'Q4', 'END YEAR', 'Comments'],
    ...rows,
    [],
    ['', `count of weak students below ${weakBelow}`, '', countWeak(3), '', countWeak(5), '', countWeak(7), countWeak(8), '', countWeak(10), countWeak(11), ''],
  ]);
  tws['!cols'] = [{ wch: 4 }, { wch: 34 }, { wch: 22 }, { wch: 7 }, { wch: 34 }, { wch: 7 }, { wch: 40 }, { wch: 9 }, { wch: 7 }, { wch: 40 }, { wch: 7 }, { wch: 9 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, tws, 'Tracker 70%');

  if (lang === 'ar') wb.Workbook = { Views: [{ RTL: true }] };
  const blob = new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME });
  return { blob, filename: safeName(`Gradebook ${cls?.name ?? ''} ${new Date().toISOString().slice(0, 10)}.xlsx`) };
}

