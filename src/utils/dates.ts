import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { arSA, enUS } from 'date-fns/locale';
import type { Lang } from '../i18n/useT';

/** Today as 'YYYY-MM-DD' in the device's local time zone. */
export function todayISO(d = new Date()): string {
  return format(d, 'yyyy-MM-dd');
}

export function addDaysISO(days: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

/** Days from today to the date: 0 = today, negative = past. */
export function daysFromToday(iso: string): number {
  return differenceInCalendarDays(parseISO(iso), new Date());
}

/** Friendly date such as "Mon 14 Oct". Arabic uses Western digits for clarity in schools. */
export function niceDate(iso: string, lang: Lang, withYear = false): string {
  if (!iso) return '';
  return format(parseISO(iso), withYear ? 'EEE d MMM yyyy' : 'EEE d MMM', { locale: lang === 'ar' ? arSA : enUS })
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
}
