import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, Empty, Header, Page, Segmented, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PercentBars } from '../../components/PercentBars';
import { useT } from '../../i18n/useT';
import { bandCell, bandColor, skillLabel } from '../../i18n/skills';
import { displayName } from '../../db/repo';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { studentOverall } from '../../analysis/engine';
import { AiCard } from '../../ai/AiCard';
import { anonymizeClass } from '../../ai/anonymize';
import { useExcelExport } from '../../io/useExcelExport';
import { StrategyList } from './StrategyList';
import { GradebookAnalysis, useGradebookQuarters } from './GradebookAnalysis';
import { InterventionEditor } from '../assess/Interventions';
import { useThresholds } from '../../analysis/useAnalysis';
import type { DataSource } from '../../games/mastery';

type Tab = 'skills' | 'students' | 'groups';
/** Where the analysis comes from: test marks (skills), the class gradebook, games/Class Mode answers, or tests + games. */
type Src = 'tests' | 'gradebook' | 'games' | 'both';

/** Students whose overall test % is below the fail line. */
function FailingCard({ a, classId }: { a: NonNullable<ReturnType<typeof useClassAnalysis>>; classId: number }) {
  const { t, lang } = useT();
  const failing = a.data.students
    .map((s) => ({ s, o: studentOverall(a.data, s.id!, a.thresholds.failBelow) }))
    .filter((x) => x.o && !x.o.pass)
    .sort((x, y) => x.o!.pct - y.o!.pct);
  return (
    <div className="card mt-4">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="flex-1 font-semibold">{t('analysis.failingStudents', { n: a.thresholds.failBelow })}</h2>
        <Badge color={failing.length ? 'red' : 'green'}>{failing.length}</Badge>
      </div>
      {failing.length === 0 ? <p className="text-sm text-slate-500">✓</p> : (
        <div className="flex flex-wrap gap-2">
          {failing.map(({ s, o }) => (
            <Link key={s.id} to={`/classes/${classId}/students/${s.id}`} className="chip-off">
              <span className="auto-dir">{displayName(s, lang)}</span>
              <span className="text-xs tabular-nums text-rose-600">{Math.round(o!.pct)}%</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function AnalysisScreen() {
  const { t, lang } = useT();
  const [params, setParams] = useSearchParams();
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []);
  const classId = Number(params.get('class')) || classes?.[0]?.id;
  const tab = (params.get('tab') as Tab) || 'skills';
  const srcParam = params.get('src') as Src | null;
  // What this class has, to choose a sensible source when none is picked.
  const avail = useLiveQuery(async () => {
    if (!classId) return { marks: 0, oral: 0 };
    const testIds = await db.tests.where('classId').equals(classId).primaryKeys();
    const marks = testIds.length ? await db.marks.where('testId').anyOf(testIds).filter((m) => m.score != null).count() : 0;
    const oral = await db.responses.where('classId').equals(classId).filter((r) => r.skillId !== undefined && r.score !== null).count();
    return { marks, oral };
  }, [classId]);
  const { quarters } = useGradebookQuarters(classId);
  const src: Src = srcParam ?? (avail?.marks ? 'tests' : quarters?.length ? 'gradebook' : avail?.oral ? 'games' : 'tests');
  const set = (patch: Record<string, string>) => setParams({ class: String(classId ?? ''), tab, ...(srcParam ? { src: srcParam } : {}), ...patch }, { replace: true });
  const th = useThresholds();
  const a = useClassAnalysis(classId, src === 'gradebook' ? 'tests' : (src as DataSource));
  const exportToExcel = useExcelExport();
  const [weakFirst, setWeakFirst] = useState(false);
  const [plan, setPlan] = useState<{ source: string; skillId?: number; studentIds: number[] } | null>(null);
  useEffect(() => setWeakFirst(false), [classId]);

  const skill = (id: number) => a?.data.skills.find((s) => s.id === id);
  const student = (id: number) => a?.data.students.find((s) => s.id === id);
  const hasMarks = !!a && a.rows.length > 0;
  const isGb = src === 'gradebook';

  return (
    <>
      <Header title={t('analysis.title')}
        actions={classId && hasMarks && src === 'tests' ? <button className="btn-icon" onClick={() => exportToExcel(classId)} aria-label={t('excel.exportClass')}><Icon name="download" className="h-5 w-5" /></button> : undefined} />
      <Page className="!max-w-5xl">
        <TipCard id="analysis" title={t('tips.analysis.title')}>{t('tips.analysis.body')}</TipCard>
        {classes && classes.length === 0 && <Empty icon="users">{t('analysis.noClasses')}</Empty>}
        {classes && classes.length > 0 && (
          <>
            <div className="mb-3 flex gap-2">
              <select className="input" aria-label={t('analysis.pickClass')} value={classId} onChange={(e) => set({ class: e.target.value })}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <p className="mb-1.5 px-1 text-xs font-semibold text-slate-500">{t('src.title')}</p>
            <div className="no-scrollbar -mx-4 mb-1 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
              {(['tests', 'gradebook', 'games', 'both'] as Src[]).map((x) => (
                <button key={x} role="tab" aria-selected={src === x} className={src === x ? 'chip-on' : 'chip-off'} onClick={() => set({ src: x })}>
                  <Icon name={x === 'tests' ? 'clipboard' : x === 'gradebook' ? 'table' : x === 'games' ? 'star' : 'chart'} className="h-4 w-4" />{t(`src.${x}`)}
                </button>
              ))}
            </div>
            <p className="mb-3 px-1 text-xs text-slate-500">{t(`src.${src}Hint`)}</p>
            <Segmented<Tab> value={tab} onChange={(v) => set({ tab: v })} options={[
              { value: 'skills', label: isGb ? t('src.tabParts') : t('analysis.tab.skills') },
              { value: 'students', label: t('analysis.tab.students') },
              { value: 'groups', label: isGb ? t('src.tabSupport') : t('analysis.tab.groups') },
            ]} />
          </>
        )}

        {isGb && classId && <GradebookAnalysis classId={classId} tab={tab} th={th} />}
        {!isGb && a && !hasMarks && (
          <Empty icon="chart" action={classId ? (
            <div className="flex flex-wrap justify-center gap-2">
              {src !== 'games' && <Link className="btn-primary" to={`/classes/${classId}/tests/new`}><Icon name="plus" className="h-5 w-5" />{t('src.newTest')}</Link>}
              {src !== 'games' && quarters && quarters.length > 0 && <button className="btn-soft" onClick={() => set({ src: 'gradebook' })}><Icon name="table" className="h-5 w-5" />{t('src.useGradebook')}</button>}
              {src === 'games' && <Link className="btn-primary" to={`/classes/${classId}/class-mode?tool=games`}><Icon name="play" className="h-5 w-5" />{t('src.playGame')}</Link>}
            </div>) : undefined}>
            {t(src === 'games' ? 'src.noGames' : 'analysis.noData')}
          </Empty>
        )}

        {!isGb && a && hasMarks && src !== 'games' && tab === 'skills' && <FailingCard a={a} classId={classId!} />}
        {!isGb && a && hasMarks && src === 'tests' && tab === 'skills' && <AiCard kind="class" cacheKey={`class:${classId}`} buildData={() => anonymizeClass(a.data, a.thresholds)} />}

        {!isGb && a && hasMarks && tab === 'skills' && (
          <div className="card mt-4">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t('analysis.classAvg')}</h2>
              <button className={weakFirst ? 'chip-on' : 'chip-off'} onClick={() => setWeakFirst(!weakFirst)}>{t('analysis.weakestFirst')}</button>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              {t('analysis.legend', { s: a.thresholds.strengthMin, s1: a.thresholds.strengthMin - 1, d: a.thresholds.developingMin })} · {a.data.tests.length} {t('analysis.tests')}
            </p>
            <PercentBars rows={[...a.rows].sort((x, y) => (weakFirst ? x.avg - y.avg : 0)).map((r) => ({
              key: r.skillId, label: skillLabel(skill(r.skillId), lang), pct: r.avg, band: r.band, trend: r.trend,
              sub: `${t('band.strength')} ${r.counts.strength} · ${t('band.developing')} ${r.counts.developing} · ${t('band.weakness')} ${r.counts.weakness}`,
              onClick: () => set({ tab: 'groups' }),
            }))} />
          </div>
        )}

        {!isGb && a && hasMarks && tab === 'students' && (
          <div className="mt-4">
            <p className="mb-2 text-xs text-slate-500">{t('analysis.legend', { s: a.thresholds.strengthMin, s1: a.thresholds.strengthMin - 1, d: a.thresholds.developingMin })}</p>
            <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" style={{ maxHeight: 'calc(100vh - 280px)' }}>
              <table className="border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className="sticky start-0 top-0 z-30 min-w-[140px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
                    {a.rows.map((r) => (
                      <th key={r.skillId} className="sticky top-0 z-20 min-w-[76px] max-w-[96px] bg-slate-100 px-2 py-2 text-center text-xs font-semibold dark:bg-slate-800">
                        {skillLabel(skill(r.skillId), lang)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.data.students.map((s) => {
                    const scores = a.byStudent.get(s.id!) ?? [];
                    return (
                      <tr key={s.id}>
                        <th className="auto-dir sticky start-0 z-10 max-w-[170px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">
                          <Link to={`/classes/${classId}/students/${s.id}`}>{displayName(s, lang)}</Link>
                        </th>
                        {a.rows.map((r) => {
                          const sc = scores.find((x) => x.skillId === r.skillId);
                          return (
                            <td key={r.skillId} className="border-t border-slate-100 p-0.5 dark:border-slate-800">
                              {sc
                                ? <div className={`rounded-md py-2 text-center tabular-nums ${bandCell[sc.band]}`} title={`${skillLabel(skill(r.skillId), lang)}: ${sc.pct}% · ${t(`band.${sc.band}`)}`}>{Math.round(sc.pct)}</div>
                                : <div className="py-2 text-center text-slate-300">—</div>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!isGb && a && hasMarks && tab === 'groups' && (
          <div className="mt-4">
            <p className="mb-3 text-sm text-slate-500">{t('analysis.groupsHelp')}</p>
            {a.groups.length > 0 && <Link className="btn-tint mb-3 w-full" to={`/classes/${classId}/parent-reports`}><Icon name="note" className="h-5 w-5" />{t('prep.open')}</Link>}
            {a.groups.length === 0 && <Empty icon="star">{t('analysis.noGroups')}</Empty>}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {a.groups.map((g) => (
                <div key={g.skillId} className="card">
                  <div className="mb-2 flex items-center gap-2">
                    <h3 className="flex-1 font-semibold">{skillLabel(skill(g.skillId), lang)}</h3>
                    <Badge color={bandColor.weakness}>{t('analysis.groupSize', { n: g.members.length })}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {g.members.map((m) => {
                      const s = student(m.studentId);
                      return s ? (
                        <Link key={m.studentId} to={`/classes/${classId}/students/${m.studentId}`} className="chip-off">
                          <span className="auto-dir">{displayName(s, lang)}</span>
                          <span className="text-xs text-rose-600 tabular-nums">{Math.round(m.pct)}%</span>
                        </Link>
                      ) : null;
                    })}
                  </div>
                  <StrategyList skillId={g.skillId} />
                  <button className="btn-soft mt-3 w-full" onClick={() => setPlan({ source: `skill:${g.skillId}`, skillId: g.skillId, studentIds: g.members.map((m) => m.studentId) })}>{t('analysis.createPlan')}</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Page>
      {plan && classId && <InterventionEditor open onClose={() => setPlan(null)} classId={classId} source={plan.source} skillId={plan.skillId} studentIds={plan.studentIds} />}
    </>
  );
}
