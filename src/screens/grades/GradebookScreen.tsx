import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { GradeItem, Student } from '../../db/types';
import { Badge, Empty, Header, Segmented, toast, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { displayName } from '../../db/repo';
import { useSettings } from '../../db/settings';
import { COMPONENTS, GROUPS, computeStudent, ensureQuarterItems, isFailingMark, loadRubricData, valueLookup, type GroupKey, type RubricData } from '../../grades/gradebook';
import { ColumnsEditor, type RubricLink } from './ColumnsEditor';
import { shareOrDownload } from '../../io/share';
import { currentQuarter } from '../../db/terms';

type Q = 1 | 2 | 3 | 4;

/** One column of the grid: an editable item or a calculated group total. */
type Col =
  | { kind: 'item'; item: GradeItem }
  | { kind: 'group'; group: GroupKey; max: number };

export function GradebookScreen() {
  const { classId, quarter } = useParams();
  const cid = Number(classId);
  const q = (Number(quarter) || 1) as Q;
  const { t, lang } = useT();
  const nav = useNavigate();
  const { developingMin, failBelow } = useSettings();
  const [editCols, setEditCols] = useState(false);

  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  // Same order as the official class list (the order students were added/imported), like the Sn column.
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('id'), [cid]) ?? [];
  const items = useLiveQuery(() => db.gradeItems.where('[classId+quarter]').equals([cid, q]).sortBy('order'), [cid, q]);
  const itemIds = (items ?? []).map((i) => i.id!);
  const grades = useLiveQuery(() => db.grades.where('itemId').anyOf(itemIds).toArray(), [itemIds.join(',')]) ?? [];
  const testData = useLiveQuery(async () => {
    const tests = await db.tests.where('classId').equals(cid).toArray();
    const ids = tests.map((x) => x.id!);
    return { tests, questions: await db.questions.where('testId').anyOf(ids).toArray(), marks: await db.marks.where('testId').anyOf(ids).toArray(), rubric: await loadRubricData(cid) };
  }, [cid]);

  // First visit to a quarter: create the school's default columns.
  useEffect(() => {
    if (items && items.length === 0) ensureQuarterItems(cid, q);
  }, [items, cid, q]);

  const lookup = useMemo(() => (items && testData ? valueLookup(items, grades, testData.tests, testData.questions, testData.marks, testData.rubric) : null), [items, grades, testData]);

  // Columns in the sheet's order: each group's items, then the group total (skipped when it would repeat a single column).
  const cols = useMemo<Col[]>(() => {
    if (!items) return [];
    return GROUPS.flatMap((g) => {
      const its = items.filter((i) => g.components.includes(i.component))
        .sort((a, b) => COMPONENTS.findIndex((c) => c.key === a.component) - COMPONENTS.findIndex((c) => c.key === b.component) || a.order - b.order);
      const single = its.length === 1 && its[0].max === g.max;
      return [...its.map((item): Col => ({ kind: 'item', item })), ...(single || !its.length ? [] : [{ kind: 'group', group: g.key, max: g.max } as Col])];
    });
  }, [items]);

  const results = useMemo(() => {
    const m = new Map<number, ReturnType<typeof computeStudent>>();
    if (lookup && items) students.forEach((s) => m.set(s.id!, computeStudent(items, lookup(s.id!))));
    return m;
  }, [lookup, items, students]);

  if (!cls || !items || !lookup) return null;
  const label = (x: { label: string; labelAr: string }) => (lang === 'ar' ? x.labelAr : x.label);

  // Footer statistics per column.
  const colValues = (c: Col) => students.map((s) => (c.kind === 'item' ? lookup(s.id!)(c.item) : results.get(s.id!)?.groups[c.group])).filter((v): v is number => v !== undefined);
  const avg = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
  const totals = students.map((s) => results.get(s.id!)?.total).filter((v): v is number => v != null);
  const analysis = students.map((s) => results.get(s.id!)?.analysisPct).filter((v): v is number => v != null);
  const weakCount = analysis.filter((v) => v < developingMin).length;

  const exportExcel = async () => {
    const { gradebookWorkbook } = await import('../../io/gradebookExcel');
    const { blob, filename } = await gradebookWorkbook(cid, lang);
    await shareOrDownload(blob, filename);
  };

  return (
    <>
      <Header back={`/classes/${cid}`} title={`${cls.name} · ${t('grades.title')}`}
        subtitle={t('grades.subtitle', { n: developingMin })}
        actions={<>
          <button className="btn-icon" onClick={exportExcel} aria-label={t('excel.section')}><Icon name="download" className="h-5 w-5" /></button>
          <button className="btn-icon" onClick={() => setEditCols(true)} aria-label={t('grades.columns')}><Icon name="pencil" className="h-5 w-5" /></button>
        </>} />
      <main className="w-full px-3 pb-28 pt-3">
        <div className="mx-auto max-w-3xl"><TipCard id="gradebook" title={t('tips.gb.title')}>{t('tips.gb.body')}</TipCard></div>
        <div className="mx-auto mb-3 flex max-w-xl items-center gap-2">
          <div className="flex-1">
            <Segmented<string> value={String(q)} onChange={(v) => nav(`/classes/${cid}/grades/${v}`, { replace: true })}
              options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `Q${n}` }))} />
          </div>
          <Link to={`/classes/${cid}/tracker`} className="btn-soft whitespace-nowrap text-sm">{t('tracker.short')}</Link>
        </div>

        <div className="mx-auto mb-3 grid max-w-xl grid-cols-3 gap-2 text-center">
          <div className="card p-2"><div className="text-xl font-bold tabular-nums">{avg(totals)?.toFixed(1) ?? '—'}</div><div className="text-[11px] text-slate-500">{t('grades.avgTotal')}</div></div>
          <div className="card p-2"><div className="text-xl font-bold tabular-nums">{avg(analysis)?.toFixed(1) ?? '—'}%</div><div className="text-[11px] text-slate-500">{t('grades.avgAnalysis')}</div></div>
          <div className="card p-2"><div className="text-xl font-bold tabular-nums text-rose-600">{weakCount}</div><div className="text-[11px] text-slate-500">{t('grades.weakCount', { n: developingMin })}</div></div>
        </div>

        {students.length === 0 ? <Empty icon="users">{t('student.empty')}</Empty> : (
          <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" style={{ maxHeight: 'calc(100vh - 290px)' }}>
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                {/* Row 1: group names spanning their columns */}
                <tr>
                  <th rowSpan={2} className="sticky start-0 top-0 z-40 min-w-[150px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
                  {GROUPS.map((g) => {
                    const span = cols.filter((c) => (c.kind === 'item' ? g.components.includes(c.item.component) : c.group === g.key)).length;
                    return span ? <th key={g.key} colSpan={span} className="sticky top-0 z-20 h-8 border-s border-slate-200 bg-slate-100 px-2 text-center text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">{label(g)} /{g.max}</th> : null;
                  })}
                  <th rowSpan={2} className="sticky top-0 z-20 min-w-[70px] border-s border-slate-200 bg-brand-100 px-2 text-center text-xs font-bold dark:border-slate-700 dark:bg-brand-900">{t('grades.total')}<div className="font-normal">/100</div></th>
                  <th rowSpan={2} className="sticky top-0 z-20 min-w-[80px] bg-brand-100 px-2 text-center text-xs font-bold dark:bg-brand-900" title={t('grades.analysisHelp')}>{t('grades.analysis')}<div className="font-normal">%</div></th>
                </tr>
                {/* Row 2: column labels */}
                <tr>
                  {cols.map((c) => c.kind === 'item' ? (
                    <th key={`i${c.item.id}`} className="sticky top-8 z-20 min-w-[58px] bg-slate-50 px-1 py-1 text-center text-xs font-semibold dark:bg-slate-900">
                      {c.item.label}{c.item.linkedTestId ? ' 🔗' : c.item.linkedRubric ? ' 📐' : ''}<div className="font-normal text-slate-500">/{c.item.max}</div>
                    </th>
                  ) : (
                    <th key={`g${c.group}`} className="sticky top-8 z-20 min-w-[58px] bg-slate-200 px-1 py-1 text-center text-xs font-semibold dark:bg-slate-700">
                      Σ<div className="font-normal text-slate-500">/{c.max}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.map((s, r) => (
                  <GradeRow key={s.id} student={s} row={r} cols={cols} value={lookup(s.id!)} result={results.get(s.id!)!}
                    name={displayName(s, lang)} classId={cid} weakBelow={developingMin} failBelow={failBelow} />
                ))}
              </tbody>
              <tfoot className="text-xs">
                <tr>
                  <th className="sticky start-0 z-10 border-t-2 border-slate-300 bg-slate-100 px-3 py-1 text-start dark:border-slate-600 dark:bg-slate-800">{t('grades.average')}</th>
                  {cols.map((c, i) => <td key={i} className="border-t-2 border-slate-300 bg-slate-50 py-1 text-center tabular-nums dark:border-slate-600 dark:bg-slate-900">{avg(colValues(c))?.toFixed(2) ?? ''}</td>)}
                  <td className="border-t-2 border-slate-300 bg-slate-50 text-center font-semibold tabular-nums dark:border-slate-600 dark:bg-slate-900">{avg(totals)?.toFixed(2) ?? ''}</td>
                  <td className="border-t-2 border-slate-300 bg-slate-50 text-center font-semibold tabular-nums dark:border-slate-600 dark:bg-slate-900">{avg(analysis)?.toFixed(1) ?? ''}</td>
                </tr>
                <tr>
                  <th className="sticky start-0 z-10 bg-slate-100 px-3 py-1 text-start dark:bg-slate-800">{t('grades.percentage')}</th>
                  {cols.map((c, i) => {
                    const a = avg(colValues(c)); const max = c.kind === 'item' ? c.item.max : c.max;
                    return <td key={i} className="bg-slate-50 py-1 text-center tabular-nums dark:bg-slate-900">{a !== null && max ? `${Math.round((a / max) * 100)}%` : ''}</td>;
                  })}
                  <td className="bg-slate-50 text-center tabular-nums dark:bg-slate-900">{avg(totals) !== null ? `${Math.round(avg(totals)!)}%` : ''}</td>
                  <td className="bg-slate-50 dark:bg-slate-900" />
                </tr>
                <tr>
                  <th className="sticky start-0 z-10 bg-slate-100 px-3 py-1 text-start dark:bg-slate-800">{t('grades.failures', { n: failBelow })}</th>
                  {cols.map((c, i) => {
                    if (c.kind !== 'item') return <td key={i} className="bg-slate-50 dark:bg-slate-900" />;
                    const n = students.filter((s) => { const v = lookup(s.id!)(c.item); return v !== undefined && isFailingMark(v, c.item.max, failBelow); }).length;
                    return <td key={i} className={`bg-slate-50 py-1 text-center tabular-nums dark:bg-slate-900 ${n ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>{n}</td>;
                  })}
                  <td className="bg-slate-50 dark:bg-slate-900" />
                  <td className="bg-slate-50 text-center font-semibold text-rose-600 dark:bg-slate-900">{weakCount ? `${weakCount} <${developingMin}` : ''}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mx-auto mt-2 max-w-3xl text-xs text-slate-500">{t('grades.help')}</p>
      </main>
      <ColumnsEditor open={editCols} onClose={() => setEditCols(false)} classId={cid} quarter={q} items={items} tests={testData?.tests ?? []}
        rubrics={rubricLinks(testData?.rubric)} />
    </>
  );
}

/** One student row. Memoised so typing in one row doesn't redraw the whole table. */
const GradeRow = memo(function GradeRow({ student, row, cols, value, result, name, classId, weakBelow, failBelow }: {
  student: Student; row: number; cols: Col[]; value: (i: GradeItem) => number | undefined;
  result: ReturnType<typeof computeStudent>; name: string; classId: number; weakBelow: number; failBelow: number;
}) {
  return (
    <tr className="even:bg-slate-50/60 dark:even:bg-slate-900/40">
      <th className="auto-dir sticky start-0 z-10 max-w-[170px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">
        <Link to={`/classes/${classId}/students/${student.id}`}>{name}</Link>
      </th>
      {cols.map((c, ci) => c.kind === 'item' ? (
        <td key={`i${c.item.id}`} className="border-t border-slate-100 p-0.5 dark:border-slate-800">
          {c.item.linkedTestId || c.item.linkedRubric
            ? <div className="py-2 text-center tabular-nums text-slate-600 dark:text-slate-300">{fmt(value(c.item))}</div>
            : <GradeCell item={c.item} studentId={student.id!} value={value(c.item)} row={row} col={ci} failBelow={failBelow} />}
        </td>
      ) : (
        <td key={`g${c.group}`} className="border-t border-slate-100 bg-slate-100/70 px-1 text-center font-semibold tabular-nums dark:border-slate-800 dark:bg-slate-800/60">
          {fmt(result.groups[c.group])}
        </td>
      ))}
      <td className="border-t border-slate-100 bg-brand-50 px-2 text-center font-bold tabular-nums dark:border-slate-800 dark:bg-brand-900/40">{fmt(result.total)}</td>
      <td className="border-t border-slate-100 px-1 text-center dark:border-slate-800">
        {result.analysisPct != null
          ? <span className={`rounded-md px-1.5 py-1 font-semibold tabular-nums ${result.analysisPct < weakBelow ? 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100' : ''}`}>{result.analysisPct.toFixed(1)}</span>
          : '—'}
      </td>
    </tr>
  );
});

const fmt = (v: number | null | undefined) => (v == null ? '' : String(Math.round(v * 100) / 100));

/** Editable grade cell. Saves on Return/leaving the cell; Return moves right, then to the next student. */
const GradeCell = memo(function GradeCell({ item, studentId, value, row, col, failBelow }: {
  item: GradeItem; studentId: number; value: number | undefined; row: number; col: number; failBelow: number;
}) {
  const { t } = useT();
  const [text, setText] = useState(value == null ? '' : String(value));
  const [bad, setBad] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setText(value == null ? '' : String(value)); setBad(false); }, [value]);

  const commit = async () => {
    const s = text.trim().replace(',', '.');
    if (s === '') { if (value != null) await db.grades.delete([item.id!, studentId]); return true; }
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > item.max) { setBad(true); toast(t('test.overMax', { n: item.max })); return false; }
    setBad(false);
    if (n !== value) await db.grades.put({ itemId: item.id!, studentId, score: n });
    return true;
  };
  const next = () => {
    const cells = [...document.querySelectorAll<HTMLInputElement>('input[data-gcell]')];
    const idx = cells.findIndex((el) => el === ref.current);
    const target = cells[idx + 1];
    if (target) { target.focus(); target.select(); } else ref.current?.blur();
  };
  const failing = value != null && isFailingMark(value, item.max, failBelow) && (item.component === 'quiz' || item.component === 'test');

  return (
    <input ref={ref} data-gcell={`${row}:${col}`} value={text} inputMode="decimal" enterKeyHint="next" aria-label={item.label}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onFocus={(e) => e.target.select()}
      onKeyDown={async (e) => { if (e.key === 'Enter') { e.preventDefault(); if (await commit()) next(); } }}
      className={`h-9 w-full min-w-[52px] rounded-lg border bg-transparent text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-600 ${bad ? 'border-rose-500 bg-rose-50 dark:bg-rose-950' : failing ? 'border-transparent text-rose-600 font-semibold' : 'border-transparent hover:border-slate-300 dark:hover:border-slate-700'}`} />
  );
});

/** Small summary for the class screen: one card per quarter. */
export function QuarterCards({ classId }: { classId: number }) {
  const { t } = useT();
  const nowQ = useLiveQuery(() => currentQuarter(), []);
  const counts = useLiveQuery(async () => {
    const items = await db.gradeItems.where('classId').equals(classId).toArray();
    const ids = items.map((i) => i.id!);
    const grades = ids.length ? await db.grades.where('itemId').anyOf(ids).count() : 0;
    return { items, grades };
  }, [classId]);
  return (
    <div className="grid grid-cols-2 gap-3">
      {([1, 2, 3, 4] as const).map((q) => {
        const n = counts?.items.filter((i) => i.quarter === q).length ?? 0;
        return (
          <Link key={q} to={`/classes/${classId}/grades/${q}`} className={`card flex flex-col gap-1 ${nowQ === q ? 'ring-2 ring-brand-600' : ''}`}>
            <span className="text-2xl font-bold">Q{q}</span>
            <span className="text-xs text-slate-500">{q <= 2 ? t('grades.semester', { n: 1 }) : t('grades.semester', { n: 2 })}</span>
            {nowQ === q && <Badge color="teal">{t('grades.current')}</Badge>}
            {n === 0 && <span className="text-xs text-slate-400">{t('grades.notStarted')}</span>}
          </Link>
        );
      })}
      <Link to={`/classes/${classId}/tracker`} className="card col-span-2 flex items-center gap-3">
        <Icon name="flag" className="h-6 w-6 text-rose-600" />
        <span className="flex-1 font-medium">{t('tracker.title')}</span>
        <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
      </Link>
    </div>
  );
}

/** Rubric assessments of this class (rubric + title), for linking a column. */
function rubricLinks(data?: RubricData): RubricLink[] {
  if (!data) return [];
  const seen = new Map<string, RubricLink>();
  for (const s of data.scores) {
    const r = data.rubrics.find((x) => x.id === s.rubricId);
    const title = s.title ?? '';
    if (r && !seen.has(`${r.id}|${title}`)) seen.set(`${r.id}|${title}`, { rubricId: r.id!, title, label: title ? `${r.name} · ${title}` : r.name });
  }
  return [...seen.values()];
}
