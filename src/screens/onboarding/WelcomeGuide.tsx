import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { setSetting, useSettings } from '../../db/settings';
import { Icon, type IconName } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import type { TKey } from '../../i18n/en';
import { toast } from '../../components/ui';

const STEPS: { icon: IconName; color: string; title: TKey; body: TKey; points: TKey[] }[] = [
  { icon: 'sparkles', color: 'bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200', title: 'guide.1.title', body: 'guide.1.body', points: ['guide.1.p1', 'guide.1.p2', 'guide.1.p3'] },
  { icon: 'users', color: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-200', title: 'guide.2.title', body: 'guide.2.body', points: ['guide.2.p1', 'guide.2.p2', 'guide.2.p3'] },
  { icon: 'calendar', color: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-200', title: 'guide.3.title', body: 'guide.3.body', points: ['guide.3.p1', 'guide.3.p2', 'guide.3.p3'] },
  { icon: 'chart', color: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-200', title: 'guide.4.title', body: 'guide.4.body', points: ['guide.4.p1', 'guide.4.p2', 'guide.4.p3'] },
  { icon: 'shield', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200', title: 'guide.5.title', body: 'guide.5.body', points: ['guide.5.p1', 'guide.5.p2', 'guide.5.p3'] },
];

let openGuide: (() => void) | null = null;
/** Open the welcome guide again (Home help button, Settings). */
export const showWelcomeGuide = () => openGuide?.();

/** Five short cards that explain TeachDesk on first launch. */
export function WelcomeGuide() {
  const { language } = useSettings();
  const { t, lang } = useT();
  const nav = useNavigate();
  const [forced, setForced] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => { openGuide = () => { setStep(0); setForced(true); }; return () => { openGuide = null; }; }, []);
  // Beru upgrade 2026-12-16: no blocking tour on first launch. Guide opens only from ? / Settings.
  if (!forced) return null;

  const close = async () => { setForced(false); await setSetting('onboarded', true); };
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 backdrop-blur-sm md:items-center">
      <div className="flex max-h-[94vh] w-full max-w-lg animate-rise flex-col rounded-t-[32px] bg-slate-50 shadow-lift dark:bg-slate-900 md:rounded-[32px]">
        <div className="flex items-center justify-between px-5 pt-4">
          {/* Language switch right on the first screen, so Arabic speakers can read the guide. */}
          <div className="flex rounded-full bg-slate-200/70 p-0.5 text-xs font-semibold dark:bg-slate-800">
            {(['en', 'ar'] as const).map((l) => (
              <button key={l} onClick={() => setSetting('language', l)} className={`rounded-full px-3 py-1 ${language === l ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-slate-500'}`}>{l === 'en' ? 'English' : 'العربية'}</button>
            ))}
          </div>
          <button className="text-sm font-semibold text-slate-500" onClick={close}>{t('guide.skip')}</button>
        </div>

        <div className="overflow-y-auto px-6 pb-2 pt-5">
          <div className={`mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] ${s.color}`}><Icon name={s.icon} className="h-8 w-8" /></div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{t('guide.step', { n: step + 1, m: STEPS.length })}</p>
          <h2 className="mb-2 text-2xl font-bold tracking-tight">{t(s.title)}</h2>
          <p className="mb-4 leading-relaxed text-slate-600 dark:text-slate-300">{t(s.body)}</p>
          <ul className="space-y-2.5">
            {s.points.map((p) => (
              <li key={p} className="flex gap-3 rounded-2xl bg-white p-3 text-sm leading-relaxed shadow-soft dark:bg-slate-800/70 dark:shadow-none">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200"><Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} /></span>
                <span>{t(p)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="px-6 pb-[max(18px,env(safe-area-inset-bottom))] pt-4">
          <div className="mb-4 flex justify-center gap-1.5">
            {STEPS.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-brand-600' : 'w-1.5 bg-slate-300 dark:bg-slate-700'}`} />)}
          </div>
          <div className="flex gap-2">
            {step > 0 && <button className="btn-soft flex-1" onClick={() => setStep(step - 1)}>{t('guide.back')}</button>}
            {!last && <button className="btn-primary flex-[2]" onClick={() => setStep(step + 1)}>{t('guide.next')} <Icon name="chevron" className="h-4 w-4 rtl:rotate-180" /></button>}
            {last && (
              <button className="btn-primary flex-[2]" onClick={async () => { await close(); nav('/classes'); }}>
                <Icon name="plus" className="h-5 w-5" />{t('guide.start')}
              </button>
            )}
          </div>
          {last && (
            <button className="mt-2 w-full text-sm font-semibold text-brand-700 dark:text-brand-300" onClick={async () => {
              const { loadDemoData } = await import('../../db/demoData');
              await loadDemoData();
              await close();
              toast(lang === 'ar' ? 'تم تحميل البيانات التجريبية' : 'Demo class loaded: explore freely');
              nav('/');
            }}>{t('guide.demo')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
