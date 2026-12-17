import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { displayName } from '../../db/repo';
import { Badge, Empty, StatTile } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PercentBars } from '../../components/PercentBars';
import { useT } from '../../i18n/useT';
import { bandCell, bandColor } from '../../i18n/skills';
import { bandFor, type Thresholds } from '../../analysis/engine';
import { GROUPS, type GroupKey, type StudentGrades } from '../../grades/gradebook';
import { useClassGradebook } from '../../grades/useGradebook';
import { SKILL_WRITING } from '../../db/strategyLibrary';
import { StrategyList } from './StrategyList';
import { InterventionEditor } from '../assess/Interventions';

type Tab = 'skills' | 'students' | 'groups';
const pctOf = (g: StudentGrades, key: GroupKey) => {
  const v = g.groups[key];
  const max = GROUPS.find((x) => x.key === key)!.max;
  return v === undefined ? null : Math.round((v / max) * 1000) / 10;
};
const avg = (vals: (number | null)[]) => { const v = vals.filter((x): x is number => x !== null); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };

/** Quarters of this class that have gradebook marks. */
export function useGradebookQuarters(classId: number | undefined) {
  const gb = useClassGradebook(classId ?? 0);
  const quarters = gb ? [...gb.byQuarter.entries()].filter(([, m]) => [...m.values()].some((g) => g.total !== null)).map(([q]) => q) : undefined;
  return { gb, quarters };
}

/**
 * Analysis from the class gradebook (imported from Excel or typed in): class averages per part of the
 * grade, every student's results, and who needs support, following the school's rules
 * (Tests analysis below 70% = weak → Tracker 70%; total below 60% = fail).
 */
export function GradebookAnalysis({ classId, tab, th }: { classId: number; tab: Tab; th: Thresholds }) {
  const { t, lang } = useT();
  const { gb, quarters } = useGradebookQuarters(classId);
  const [picked, setPicked] = useState<number | null>(null);
  const [plan, setPlan] = useState<{ source: string; studentIds: number[] } | null>(null);
  const writingSkill = useLiveQuery(() => db.skills.where('name').equals(SKILL_WRITING).first(), []);
  if (!gb || !quarters) return null;
  if (!quarters.length) {
    return (
      <Empty icon="table" action={<div className="flex flex-wrap justify-center gap-2">
        <Link className="btn-primary" to={`/classes/${classId}/import`}><Icon name="upload" className="h-5 w-5" />{t('smart.button')}</Link>
        <Link className="btn-soft" to={`/classes/${classId}/grades/1`}><Icon name="table" className="h-5 w-5" />{t('src.openGradebook')}</Link>
      </div>}>{t('src.noGradebook')}</Empty>
    );
  }
  const q = picked && quarters.includes(picked) ? picked : quarters[quarters.length - 1];
  const grades = gb.byQuarter.get(q)!;
  const rows = gb.students.map((s) => ({ s, g: grades.get(s.id!)! })).filter((r) => r.g && r.g.total !== null);
  const groupKeys = GROUPS.filter((g) => rows.some((r) => r.g.groups[g.key] !== undefined)).map((g) => g.key);
  const label = (key: GroupKey) => { const g = GROUPS.find((x) => x.key === key)!; return `${lang === 'ar' ? g.labelAr : g.label} /${g.max}`; };
  const name = (sid: number) => { const s = gb.students.find((x) => x.id === sid); return s ? displayName(s, lang) : '—'; };
  const failing = rows.filter((r) => r.g.total! < th.failBelow).sort((a, b) => a.g.total! - b.g.total!);
  const weak = rows.filter((r) => r.g.analysisPct !== null && r.g.analysisPct < th.developingMin).sort((a, b) => a.g.analysisPct! - b.g.analysisPct!);
  const classTotal = avg(rows.map((r) => r.g.total));
  const classAnalysis = avg(rows.map((r) => r.g.analysisPct));
  const chip = (sid: number, value: number, suffix = '%') => (
    <Link key={sid} to={`/classes/${classId}/students/${sid}`} className="chip-off">
      <span className="auto-dir">{name(sid)}</span><span className="text-xs tabular-nums text-rose-600">{Math.round(value)}{suffix}</span>
    </Link>
  );

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {quarters.map((x) => <button key={x} className={x === q ? 'chip-on' : 'chip-off'} onClick={() => setPicked(x)}>Q{x}</button>)}
        <span className="flex-1" />
        <Link className="text-sm font-semibold text-brand-700 dark:text-brand-300" to={`/classes/${classId}/grades/${q}`}>{t('src.openGradebook')} →</Link>
      </div>

      {tab === 'skills' && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile value={classTotal ?? '—'} label={t('src.classTotal')} tone="brand" />
            <StatTile value={classAnalysis !== null ? `${Math.round(classAnalysis)}%` : '—'} label={t('src.testsAnalysis')} tone={classAnalysis !== null && classAnalysis < th.developingMin ? 'bad' : 'good'} />
            <StatTile value={weak.length} label={t('src.weakN', { n: th.developingMin })} tone={weak.length ? 'warn' : 'good'} />
            <StatTile value={failing.length} label={t('src.failN', { n: th.failBelow })} tone={failing.length ? 'bad' : 'good'} />
          </div>
          <div className="card">
            <h2 className="mb-1 font-semibold">{t('src.partsTitle', { q })}</h2>
            <p className="mb-4 text-xs text-slate-500">{t('src.partsHelp', { n: rows.length })}</p>
            <PercentBars rows={[
              ...groupKeys.map((k) => { const p = avg(rows.map((r) => pctOf(r.g, k))) ?? 0; return { key: k, label: label(k), pct: p, band: bandFor(p, th) }; }),
              ...(classAnalysis !== null ? [{ key: 'analysis', label: t('src.testsAnalysisLong'), pct: classAnalysis, band: bandFor(classAnalysis, th) }] : []),
              ...(classTotal !== null ? [{ key: 'total', label: t('src.total100'), pct: classTotal, band: bandFor(classTotal, th) }] : []),
            ]} />
          </div>
        </>
      )}

      {tab === 'students' && (
        <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" style={{ maxHeight: 'calc(100vh - 300px)' }}>
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky start-0 top-0 z-30 min-w-[140px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
                {groupKeys.map((k) => <th key={k} className="sticky top-0 z-20 min-w-[76px] max-w-[110px] bg-slate-100 px-2 py-2 text-center text-xs font-semibold dark:bg-slate-800">{label(k)}</th>)}
                <th className="sticky top-0 z-20 min-w-[76px] bg-slate-100 px-2 py-2 text-center text-xs font-semibold dark:bg-slate-800">{t('src.testsAnalysis')}</th>
                <th className="sticky top-0 z-20 min-w-[64px] bg-slate-100 px-2 py-2 text-center text-xs font-semibold dark:bg-slate-800">{t('src.total100')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, g }) => (
                <tr key={s.id}>
                  <th className="auto-dir sticky start-0 z-10 max-w-[170px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">
                    <Link to={`/classes/${classId}/students/${s.id}`}>{displayName(s, lang)}</Link>
                  </th>
                  {groupKeys.map((k) => { const p = pctOf(g, k); return <Cell key={k} pct={p} text={p === null ? '—' : String(g.groups[k])} th={th} />; })}
                  <Cell pct={g.analysisPct} text={g.analysisPct === null ? '—' : `${Math.round(g.analysisPct)}%`} th={th} />
                  <Cell pct={g.total} text={String(Math.round(g.total! * 10) / 10)} th={th} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'groups' && (weak.length > 0 || failing.length > 0) && (
        <Link className="btn-tint mb-3 w-full" to={`/classes/${classId}/parent-reports`}><Icon name="note" className="h-5 w-5" />{t('prep.open')}</Link>
      )}
      {tab === 'groups' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="card">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="flex-1 font-semibold">{t('src.weakTitle', { n: th.developingMin })}</h3>
              <Badge color={weak.length ? 'red' : 'green'}>{weak.length}</Badge>
            </div>
            {weak.length ? <div className="flex flex-wrap gap-2">{weak.map((r) => chip(r.s.id!, r.g.analysisPct!))}</div> : <p className="text-sm text-slate-500">✓</p>}
            {weak.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link className="btn-soft" to={`/classes/${classId}/tracker`}><Icon name="clipboard" className="h-5 w-5" />{t('src.openTracker')}</Link>
                <button className="btn-soft" onClick={() => setPlan({ source: 'analysis', studentIds: weak.map((r) => r.s.id!) })}>{t('analysis.createPlan')}</button>
              </div>
            )}
          </div>
          <div className="card">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="flex-1 font-semibold">{t('src.failTitle', { n: th.failBelow })}</h3>
              <Badge color={failing.length ? 'red' : 'green'}>{failing.length}</Badge>
            </div>
            {failing.length ? <div className="flex flex-wrap gap-2">{failing.map((r) => chip(r.s.id!, r.g.total!, ''))}</div> : <p className="text-sm text-slate-500">✓</p>}
          </div>
          {groupKeys.map((k) => {
            const low = rows.map((r) => ({ r, p: pctOf(r.g, k) })).filter((x) => x.p !== null && x.p < th.developingMin).sort((a, b) => a.p! - b.p!);
            if (!low.length) return null;
            return (
              <div key={k} className="card">
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="flex-1 font-semibold">{t('src.belowIn', { part: label(k), n: th.developingMin })}</h3>
                  <Badge color={bandColor.weakness}>{low.length}</Badge>
                </div>
                <div className="flex flex-wrap gap-2">{low.map(({ r, p }) => chip(r.s.id!, p!))}</div>
                {k === 'writing' && writingSkill?.id && <StrategyList skillId={writingSkill.id} />}
                <button className="btn-soft mt-3 w-full" onClick={() => setPlan({ source: `part:${k}`, studentIds: low.map((x) => x.r.s.id!) })}>{t('analysis.createPlan')}</button>
              </div>
            );
          })}
        </div>
      )}
      {plan && <InterventionEditor open onClose={() => setPlan(null)} classId={classId} source={plan.source} studentIds={plan.studentIds} />}
    </div>
  );
}

function Cell({ pct, text, th }: { pct: number | null; text: string; th: Thresholds }) {
  return (
    <td className="border-t border-slate-100 p-0.5 dark:border-slate-800">
      {pct === null ? <div className="py-2 text-center text-slate-300">—</div>
        : <div className={`rounded-md px-1 py-2 text-center tabular-nums ${bandCell[bandFor(pct, th)]}`}>{text}</div>}
    </td>
  );
}
