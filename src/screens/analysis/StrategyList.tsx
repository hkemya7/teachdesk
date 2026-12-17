import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { useT } from '../../i18n/useT';

/** Shows up to `limit` reteaching strategies for a skill (from the editable library). */
export function StrategyList({ skillId, limit = 3 }: { skillId: number; limit?: number }) {
  const { t } = useT();
  const strategies = useLiveQuery(() => db.strategies.where('skillId').equals(skillId).limit(limit).toArray(), [skillId, limit]) ?? [];
  if (!strategies.length) return null;
  return (
    <div className="mt-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('analysis.strategies')}</p>
      <ul className="space-y-2">
        {strategies.map((s) => (
          <li key={s.id}>
            <details className="group rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <summary className="cursor-pointer list-none font-medium">
                <span className="me-1 inline-block transition group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90">›</span>{s.title}
              </summary>
              {/* Strategies are written in English; dir="ltr" keeps them readable in the Arabic UI. */}
              <div dir="ltr" className="mt-2 text-start text-sm text-slate-600 dark:text-slate-300">
                <p>{s.steps}</p>
                {s.eslTip && <p className="mt-1"><span className="font-semibold">{t('analysis.eslTip')}:</span> {s.eslTip}</p>}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
