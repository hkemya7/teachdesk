import type { Skill } from '../db/types';
import type { Lang } from './useT';
import type { Band } from '../analysis/engine';
import type { BadgeColor } from '../components/ui';

// Arabic names for the default skills. Custom skills show the name you typed.
const AR: Record<string, string> = {
  Vocabulary: 'المفردات',
  'Reading & Literary Skills': 'القراءة والمهارات الأدبية',
  Grammar: 'القواعد',
  Writing: 'الكتابة',
};

export function skillLabel(skill: Pick<Skill, 'name'> | undefined, lang: Lang): string {
  if (!skill) return '—';
  return lang === 'ar' ? AR[skill.name] ?? skill.name : skill.name;
}

/** Status colors for mastery bands (always shown with a text label, never color alone). */
export const bandColor: Record<Band, BadgeColor> = { strength: 'green', developing: 'amber', weakness: 'red' };
export const bandBar: Record<Band, string> = { strength: 'bg-emerald-500', developing: 'bg-amber-400', weakness: 'bg-rose-500' };
export const bandCell: Record<Band, string> = {
  strength: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100',
  developing: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
  weakness: 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100',
};
export const trendArrow = { improving: '↑', declining: '↓', stable: '→' } as const;
