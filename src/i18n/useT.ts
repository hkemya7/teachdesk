import { useCallback } from 'react';
import { useSettings } from '../db/settings';
import { en, type TKey } from './en';
import { ar } from './ar';

export type Lang = 'en' | 'ar';
const dicts: Record<Lang, Record<TKey, string>> = { en, ar };

/** Fill {placeholders} in a string. */
export function fill(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** Translation hook: const { t, lang } = useT(); t('tab.home') */
export function useT() {
  const { language } = useSettings();
  const lang: Lang = language === 'ar' ? 'ar' : 'en';
  const t = useCallback(
    (key: TKey, vars?: Record<string, string | number>) => fill(dicts[lang][key] ?? en[key], vars),
    [lang],
  );
  return { t, lang, dir: lang === 'ar' ? 'rtl' : 'ltr' } as const;
}
