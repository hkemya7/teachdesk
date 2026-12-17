import { db } from './schema';
import type { Student } from './types';

/** Anonymous code like "S-7A-04" used instead of names when data leaves the app (AI). */
export async function nextStudentCode(classId: number, className: string): Promise<string> {
  const existing = await db.students.where('classId').equals(classId).toArray();
  const used = new Set(existing.map((s) => s.studentCode));
  const prefix = `S-${className.replace(/\s+/g, '').slice(0, 6)}-`;
  let n = existing.length + 1;
  while (used.has(prefix + String(n).padStart(2, '0'))) n++;
  return prefix + String(n).padStart(2, '0');
}

export async function addStudent(s: Omit<Student, 'id' | 'studentCode'>, className: string) {
  const studentCode = await nextStudentCode(s.classId, className);
  return db.students.add({ ...s, studentCode });
}

/** Delete a student and everything linked to them. */
export async function deleteStudent(studentId: number) {
  await db.transaction('rw', [db.students, db.notes, db.marks, db.rubricScores, db.attendance, db.reportComments, db.todos, db.incidents, db.interventions, db.grades, db.tracker, db.responses, db.groupSets, db.seating, db.exitTickets], async () => {
    await db.responses.where('studentId').equals(studentId).delete();
    await db.exitTickets.toCollection().modify((x) => { if (x.answers?.[studentId]) delete x.answers[studentId]; });
    // Take the student out of saved groups and the seating chart.
    await db.groupSets.toCollection().modify((g) => { g.groups = g.groups.map((m) => m.filter((x) => x !== studentId)); });
    await db.seating.toCollection().modify((c) => { c.desks = c.desks.filter((d) => d.studentId !== studentId); });
    await db.grades.where('studentId').equals(studentId).delete();
    await db.tracker.filter((x) => x.studentId === studentId).delete();
    await db.notes.where('studentId').equals(studentId).delete();
    await db.marks.where('studentId').equals(studentId).delete();
    await db.rubricScores.where('studentId').equals(studentId).delete();
    await db.attendance.where('studentId').equals(studentId).delete();
    await db.reportComments.where('studentId').equals(studentId).delete();
    await db.todos.where('studentId').equals(studentId).modify((t) => { delete t.studentId; });
    // Remove the student from incidents and group plans, keeping the record for others.
    await db.incidents.where('studentIds').equals(studentId).modify((i) => { i.studentIds = i.studentIds.filter((x) => x !== studentId); });
    await db.interventions.where('studentIds').equals(studentId).modify((p) => { p.studentIds = p.studentIds.filter((x) => x !== studentId); });
    await db.students.delete(studentId);
  });
}

/** Delete a class with all its students and records. */
export async function deleteClass(classId: number) {
  const students = await db.students.where('classId').equals(classId).primaryKeys();
  for (const id of students) await deleteStudent(id);
  await db.transaction('rw', [db.classes, db.incidents, db.tests, db.questions, db.marks, db.exitTickets, db.interventions, db.todos, db.pickerState, db.attendance, db.rubricScores, db.gradeItems, db.grades, db.tracker, db.responses, db.groupSets, db.seating, db.classMode, db.gameSessions, db.wordSets, db.checkIns], async () => {
    await db.responses.where('classId').equals(classId).delete();
    await db.gameSessions.where('classId').equals(classId).delete();
    // Word sets stay in the library; they are only unlinked from this class.
    await db.wordSets.where('classIds').equals(classId).modify((w) => { w.classIds = w.classIds.filter((x) => x !== classId); });
    await db.groupSets.where('classId').equals(classId).delete();
    await db.seating.delete(classId);
    await db.classMode.delete(classId);
    const itemIds = await db.gradeItems.where('classId').equals(classId).primaryKeys();
    await db.grades.where('itemId').anyOf(itemIds).delete();
    await db.gradeItems.bulkDelete(itemIds);
    await db.tracker.where('classId').equals(classId).delete();
    const testIds = await db.tests.where('classId').equals(classId).primaryKeys();
    await db.questions.where('testId').anyOf(testIds).delete();
    await db.marks.where('testId').anyOf(testIds).delete();
    await db.tests.bulkDelete(testIds);
    await db.incidents.where('classId').equals(classId).delete();
    await db.exitTickets.where('classId').equals(classId).delete();
    const planIds = await db.interventions.where('classId').equals(classId).primaryKeys();
    await db.checkIns.where('interventionId').anyOf(planIds).delete();
    await db.interventions.where('classId').equals(classId).delete();
    await db.attendance.where('classId').equals(classId).delete();
    await db.rubricScores.where('classId').equals(classId).delete();
    await db.pickerState.delete(classId);
    await db.todos.where('classId').equals(classId).modify((t) => { delete t.classId; });
    await db.classes.delete(classId);
  });
}

/** Display name: Arabic name when the UI is Arabic and one exists. */
export function displayName(s: Pick<Student, 'name' | 'nameAr'>, lang: 'en' | 'ar') {
  return lang === 'ar' && s.nameAr ? s.nameAr : s.name;
}

/** Delete a word set with its words and their pictures (answers already recorded are kept). */
export async function deleteWordSet(setId: number) {
  await db.transaction('rw', [db.wordSets, db.words, db.media], async () => {
    const words = await db.words.where('setId').equals(setId).toArray();
    await db.media.bulkDelete(words.map((w) => w.imageId).filter((x): x is number => x !== undefined));
    await db.words.where('setId').equals(setId).delete();
    await db.wordSets.delete(setId);
  });
}
