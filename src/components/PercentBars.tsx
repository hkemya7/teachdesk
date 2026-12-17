import type { Band, Trend } from '../analysis/engine';
import { Badge } from './ui';
import { bandColor, trendArrow } from '../i18n/skills';
import { useT } from '../i18n/useT';

/**
 * Horizontal percentage bars as plain HTML: reads naturally in English and Arabic,
 * doubles as a table (label, value, band), and each row shows a tooltip on hover.
 * Mastery bands are always written out, never shown by color alone.
 */
export function PercentBars({ rows }: { rows: { key: string | number; label: string; pct: number; band: Band; trend?: Trend | null; sub?: string; onClick?: () => void }[] }) {
  const { t } = useT();
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" onClick={r.onClick} disabled={!r.onClick} className="block w-full text-start"
            title={`${r.label}: ${r.pct}% · ${t(`band.${r.band}`)}${r.trend ? ` · ${t(`trend.${r.trend}`)}` : ''}`}>
            <div className="mb-1 flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
              {r.trend && <span className={`text-xs ${r.trend === 'improving' ? 'text-emerald-600' : r.trend === 'declining' ? 'text-rose-600' : 'text-slate-400'}`}>{trendArrow[r.trend]} {t(`trend.${r.trend}`)}</span>}
              <span className="w-12 text-end tabular-nums text-slate-700 dark:text-slate-200">{r.pct}%</span>
              <Badge color={bandColor[r.band]}>{t(`band.${r.band}`)}</Badge>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-brand-600 dark:bg-brand-500" style={{ width: `${Math.max(2, Math.min(100, r.pct))}%` }} />
            </div>
            {r.sub && <div className="mt-0.5 text-xs text-slate-500">{r.sub}</div>}
          </button>
        </li>
      ))}
    </ul>
  );
}
