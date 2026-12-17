import { SKILL_GRAMMAR, SKILL_READING, SKILL_VOCAB, SKILL_WRITING } from './strategyLibrary';

/** Usual max marks per skill section in the school's tests (editable per test). */
export const SECTION_MAX: Record<string, number> = { [SKILL_VOCAB]: 5, [SKILL_READING]: 10, [SKILL_GRAMMAR]: 10, [SKILL_WRITING]: 10 };

/** Short label for a section row, e.g. "Vocab", "Reading". */
export const sectionLabel = (name: string) =>
  ({ [SKILL_VOCAB]: 'Vocab', [SKILL_READING]: 'Reading', [SKILL_GRAMMAR]: 'Grammar', [SKILL_WRITING]: 'Writing' } as Record<string, string>)[name] ?? name.slice(0, 8);

/**
 * Map a word from a spreadsheet title ("vocabulary", "literature", "grammar",
 * "writing", "reading comprehension"…) to one of the four skill categories.
 */
export function categoryFromWords(text: string): string | null {
  const s = text.toLowerCase();
  if (/vocab|word/.test(s)) return SKILL_VOCAB;
  if (/gramm|structure|language/.test(s)) return SKILL_GRAMMAR;
  if (/writ|composition|paragraph|essay/.test(s)) return SKILL_WRITING;
  if (/lit|read|compr|selection|story|novel|poem/.test(s)) return SKILL_READING;
  return null;
}
