import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../db/settings';
import { useT } from '../i18n/useT';
import { Icon } from '../components/Icon';
import type { AiPlan, AiErrorKind } from './anthropic';

// Results are kept for this app session, so going back to a screen doesn't re-run (and re-bill) the analysis.
const cache = new Map<string, AiPlan>();

/**
 * "Analyze with AI" card. Hidden unless AI is turned on in Settings.
 * Shows exactly what will be sent (anonymized) before anything leaves the device.
 */
export function AiCard({ kind, cacheKey, buildData }: { kind: 'student' | 'class'; cacheKey: string; buildData: () => unknown }) {
  const { t, lang } = useT();
  const { aiEnabled, aiKey, aiModel } = useSettings();
  const key = `${cacheKey}:${lang}:${aiModel}`;
  const [plan, setPlan] = useState<AiPlan | null>(cache.get(key) ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AiErrorKind | null>(null);
  const [detail, setDetail] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { setPlan(cache.get(key) ?? null); setError(null); }, [key]);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on); window.addEventListener('offline', on);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); };
  }, []);

  if (!aiEnabled) return null;

  const run = async () => {
    setBusy(true); setError(null); setDetail('');
    try {
      const { runAnalysis } = await import('./anthropic');
      const result = await runAnalysis({ apiKey: aiKey, model: aiModel, lang, kind, data: buildData() });
      cache.set(key, result);
      setPlan(result);
    } catch (e) {
      const err = e as { kind?: AiErrorKind; message?: string };
      setError(err.kind ?? 'other');
      setDetail(err.message ?? '');
    } finally { setBusy(false); }
  };

  return (
    <div className="card mt-3 border-s-4 border-brand-600">
      <div className="mb-2 flex items-center gap-2">
        <Icon name="star" className="h-5 w-5 text-brand-700" />
        <h3 className="flex-1 font-semibold">{t('ai.title')}</h3>
        <span className="text-[11px] text-slate-400">{aiModel}</span>
      </div>

      {!aiKey && <p className="text-sm text-amber-700">{t('ai.noKey')} <Link to="/settings/ai" className="underline">{t('ai.settings')}</Link></p>}
      {aiKey && !online && <p className="text-sm text-slate-500">{t('ai.offline')}</p>}

      {aiKey && online && !plan && !busy && (
        <>
          <p className="mb-3 text-sm text-slate-500">{t(kind === 'student' ? 'ai.helpStudent' : 'ai.helpClass')}</p>
          <button className="btn-primary w-full" onClick={run}>{t('ai.run')}</button>
          <details className="mt-2 text-xs text-slate-500">
            <summary className="cursor-pointer">{t('ai.whatSent')}</summary>
            <pre dir="ltr" className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-100 p-2 text-[11px] dark:bg-slate-800">{JSON.stringify(buildData(), null, 2)}</pre>
          </details>
        </>
      )}

      {busy && (
        <div className="flex items-center gap-3 py-4 text-sm text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />{t('ai.working')}
        </div>
      )}

      {error && !busy && (
        <div className="mt-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">
          <p className="font-medium">{t(`ai.err.${error}`)}</p>
          {detail && error !== 'offline' && <p className="mt-1 break-words text-xs opacity-80" dir="ltr">{detail.slice(0, 200)}</p>}
          <button className="btn-soft mt-2 min-h-[36px] text-sm" onClick={run}>{t('ai.retry')}</button>
        </div>
      )}

      {plan && !busy && (
        <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="space-y-3 text-sm">
          <p className="leading-relaxed">{plan.summary}</p>
          <PlanList title={t('ai.strengths')} items={plan.strengths} color="text-emerald-700 dark:text-emerald-400" />
          <PlanList title={t('ai.weaknesses')} items={plan.weaknesses} color="text-rose-700 dark:text-rose-400" />
          <PlanList title={t('ai.actionPlan')} items={plan.actionPlan} color="text-brand-700 dark:text-brand-500" ordered />
          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-400 dark:border-slate-800">
            <span>{t('ai.disclaimer')}</span>
            <button className="text-brand-700 underline" onClick={run}>{t('ai.again')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlanList({ title, items, color, ordered }: { title: string; items: string[]; color: string; ordered?: boolean }) {
  if (!items.length) return null;
  const L = ordered ? 'ol' : 'ul';
  return (
    <div>
      <p className={`mb-1 text-xs font-semibold uppercase tracking-wide ${color}`}>{title}</p>
      <L className={`space-y-1 ps-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>{items.map((x, i) => <li key={i}>{x}</li>)}</L>
    </div>
  );
}
