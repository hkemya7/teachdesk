import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { computeStudent, loadRubricData, valueLookup, type StudentGrades } from './gradebook';

/** Everything needed to calculate a class's gradebook for all four quarters (live). */
export function useClassGradebook(classId: number) {
  const raw = useLiveQuery(async () => {
    const [students, items, tests] = await Promise.all([
      db.students.where('classId').equals(classId).sortBy('id'), // official list order (Sn)
      db.gradeItems.where('classId').equals(classId).toArray(),
      db.tests.where('classId').equals(classId).toArray(),
    ]);
    const testIds = tests.map((x) => x.id!);
    const [grades, questions, marks] = await Promise.all([
      items.length ? db.grades.where('itemId').anyOf(items.map((i) => i.id!)).toArray() : [],
      db.questions.where('testId').anyOf(testIds).toArray(),
      db.marks.where('testId').anyOf(testIds).toArray(),
    ]);
    return { students, items, grades, tests, questions, marks, rubric: await loadRubricData(classId) };
  }, [classId]);

  return useMemo(() => {
    if (!raw) return undefined;
    // quarter → studentId → grades
    const byQuarter = new Map<number, Map<number, StudentGrades>>();
    for (const q of [1, 2, 3, 4]) {
      const items = raw.items.filter((i) => i.quarter === q);
      if (!items.length) continue;
      const lookup = valueLookup(items, raw.grades, raw.tests, raw.questions, raw.marks, raw.rubric);
      byQuarter.set(q, new Map(raw.students.map((s) => [s.id!, computeStudent(items, lookup(s.id!))])));
    }
    return { students: raw.students, byQuarter };
  }, [raw]);
}

/** Average of the values that exist (e.g. mid-year = average of Q1 and Q2). */
export const meanOf = (vals: (number | null | undefined)[]) => {
  const v = vals.filter((x): x is number => typeof x === 'number');
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
