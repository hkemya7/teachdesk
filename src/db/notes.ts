import { db } from './schema';
import type { QuickTag } from './settings';
import type { Student } from './types';
import { todayISO } from '../utils/dates';

/** One-tap behavior note from a quick tag. Returns the new note id (for undo). */
export function addQuickTagNote(student: Student, tag: QuickTag, lang: 'en' | 'ar') {
  return db.notes.add({
    studentId: student.id!,
    classId: student.classId,
    date: todayISO(),
    kind: 'behavior',
    tone: tag.tone,
    text: lang === 'ar' ? tag.labelAr || tag.label : tag.label,
    tags: [tag.id],
  });
}

export const tagLabel = (tag: QuickTag, lang: 'en' | 'ar') => (lang === 'ar' ? tag.labelAr || tag.label : tag.label);
