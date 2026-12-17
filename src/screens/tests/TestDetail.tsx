import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TestReportCard } from './TestReportCard';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Mark, Question, Skill, Student } from '../../db/types';
import { Badge, Empty, Header, Page, Segmented, Sheet, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { DistributionChart } from '../../components/lazyCharts';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { niceDate } from '../../utils/dates';
import { displayName } from '../../db/repo';
import { testSkillAnalysis, testStats, type TestSkillRow, type TestStats } from '../../analysis/engine';
import { useThresholds } from '../../analysis/useAnalysis';
import { shareOrDownload } from '../../io/share';
import type { MarksImport } from '../../io/excel';
import { SPREADSHEET_ACCEPT } from '../../io/fileTypes';

const loadExcel = () => import('../../io/excel');
type Tab = 'marks' | 'results';

export function TestDetail() {
  const { classId, testId } = useParams();
  const cid = Number(classId), tid = Number(testId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('marks');
  const [excelOpen, setExcelOpen] = useState(false);

  const test = useLiveQuery(() => db.tests.get(tid).then((x) => x ?? null), [tid]);
  const questions = useLiveQuery(() => db.questions.where('testId').equals(tid).sortBy('order'), [tid]) ?? [];
  const marks = useLiveQuery(() => db.marks.where('testId').equals(tid).toArray(), [tid]) ?? [];
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('name'), [cid]) ?? [];
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];
  const className = useLiveQuery(() => db.classes.get(cid).then((c) => c?.name), [cid]);

  const th = useThresholds();
  const stats = useMemo(() => (test ? testStats(test, questions, marks, students, th.failBelow) : null), [test, questions, marks, students, th.failBelow]);
  const skillRows = useMemo(() => (test ? testSkillAnalysis(test, questions, marks, students, skills, th) : []), [test, questions, marks, students, skills, th]);
  if (test === undefined || !stats) return null;
  if (test === null) return <Page><Empty>404</Empty></Page>;

  const remove = async () => {
    if (!confirm(t('test.deleteConfirm'))) return;
    await db.transaction('rw', db.tests, db.questions, db.marks, async () => {
      await db.marks.where('testId').equals(tid).delete();
      await db.questions.where('testId').equals(tid).delete();
      await db.tests.delete(tid);
    });
    nav(`/classes/${cid}`, { replace: true });
  };

  return (
    <>
      <Header back title={<span className="auto-dir">{test.title}</span>}
        subtitle={`${niceDate(test.date, lang, true)} · ${t('test.summary', { q: questions.length, m: stats.maxTotal })}`}
        actions={<>
          <button className="btn-icon" onClick={() => setExcelOpen(true)} aria-label={t('excel.section')}><Icon name="download" className="h-5 w-5" /></button>
          <Link className="btn-icon" to={`/classes/${cid}/tests/${tid}/edit`} aria-label={t('common.edit')}><Icon name="pencil" className="h-5 w-5" /></Link>
          <button className="btn-icon text-rose-600" onClick={remove} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>
        </>} />
      <Page className="!max-w-5xl">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'marks', label: t('test.marks') }, { value: 'results', label: t('test.results') }]} />
        <p className="mb-2 mt-3 text-sm text-slate-500">{t('test.marked', { n: stats.results.length, m: students.length })}</p>
        {tab === 'marks'
          ? <MarksGrid testId={tid} questions={questions} students={students} marks={marks} skills={skills} />
          : <TestResults stats={stats} skillRows={skillRows} students={students} skills={skills} classId={cid} testId={tid}
              report={<TestReportCard test={test} classId={cid} className={className ?? ''} data={{ students, skills, tests: [test], questions, marks }} />} />}
      </Page>
      <ExcelSheet open={excelOpen} onClose={() => setExcelOpen(false)} testId={tid} questions={questions} students={students} skills={skills} />
    </>
  );
}

// ── Results tab ──
function TestResults({ stats, skillRows, students, skills, classId: cid, testId, report }: {
  stats: TestStats; skillRows: TestSkillRow[]; students: Student[]; skills: Skill[]; classId: number; testId: number; report: ReactNode;
}) {
    const { t, lang } = useT();
    const th = useThresholds();
    if (!stats.results.length) return <Empty icon="chart">{t('test.noMarksYet')}</Empty>;
    const name = (id: number) => { const s = students.find((x) => x.id === id); return s ? displayName(s, lang) : '—'; };
    const hardest = [...stats.questions].filter((q) => q.avgPct !== null).sort((a, b) => (a.avgPct ?? 0) - (b.avgPct ?? 0));
    const skill = (id: number) => skills.find((s) => s.id === id);
    const tested = students.filter((s) => stats.results.some((r) => r.studentId === s.id));
    const downloadAnalysis = async () => {
      const { testAnalysisWorkbook } = await import('../../io/excel');
      const { blob, filename } = await testAnalysisWorkbook(testId, lang, th);
      await shareOrDownload(blob, filename);
    };
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Headline numbers: average, pass rate, failures (below the fail line). */}
        <div className="card md:col-span-2">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div><div className="text-3xl font-bold tabular-nums">{stats.avgPct}%</div><div className="text-xs text-slate-500">{t('test.average')}</div></div>
            <div><div className="text-3xl font-bold tabular-nums text-emerald-600">{stats.passRate}%</div><div className="text-xs text-slate-500">{t('test.passRate')}</div></div>
            <div><div className="text-3xl font-bold tabular-nums text-rose-600">{stats.failures}</div><div className="text-xs text-slate-500">{t('test.failures', { n: th.failBelow })}</div></div>
          </div>
        </div>

        {/* Written report: levels, action plan, notes on students below 70% (+ optional AI version). */}
        {report}

        {/* Skill analysis: same numbers as the school's test-analysis sheet. */}
        <div className="card md:col-span-2">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="flex-1 font-semibold">{t('test.skillAnalysis')}</h2>
            <button className="btn-soft min-h-[36px] text-sm" onClick={downloadAnalysis}><Icon name="download" className="h-4 w-4" />Excel</button>
          </div>
          <p className="mb-3 text-xs text-slate-500">{t('test.masteredHelp', { n: th.developingMin })}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500">
                <tr className="border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 text-start">{t('analysis.skill')}</th>
                  <th className="px-2 text-center">{t('test.maxMarks')}</th>
                  <th className="px-2 text-center">{t('analysis.average')}</th>
                  <th className="px-2 text-center">{t('test.masteredCount')}</th>
                  <th className="px-2 text-end">{t('test.masteredPct')}</th>
                </tr>
              </thead>
              <tbody>
                {skillRows.map((r) => (
                  <tr key={r.skillId} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                    <td className="py-2 font-medium">{skillLabel(skill(r.skillId), lang)}</td>
                    <td className="px-2 text-center tabular-nums text-slate-500">{r.max}</td>
                    <td className="px-2 text-center tabular-nums">{r.avgPct}%</td>
                    <td className="px-2 text-center tabular-nums">{r.mastered} / {r.taken}</td>
                    <td className="px-2 text-end">
                      <span className={`rounded-md px-2 py-1 font-semibold tabular-nums ${r.masteredPct >= th.developingMin ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100' : 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100'}`}>
                        {r.masteredPct.toFixed(2)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Per-student skill grid: score, % and ✓ (1) / ✗ (0) per skill. */}
        <div className="md:col-span-2">
          <p className="section-title">{t('test.studentSkillGrid')}</p>
          <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" style={{ maxHeight: '70vh' }}>
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky start-0 top-0 z-30 min-w-[150px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
                  {skillRows.map((r) => (
                    <th key={r.skillId} className="sticky top-0 z-20 min-w-[96px] bg-slate-100 px-2 py-2 text-center text-xs dark:bg-slate-800">
                      {skillLabel(skill(r.skillId), lang)}<div className="font-normal text-slate-500">/{r.max}</div>
                    </th>
                  ))}
                  <th className="sticky top-0 z-20 min-w-[90px] bg-slate-100 px-2 py-2 text-center text-xs dark:bg-slate-800">{t('test.total')}<div className="font-normal text-slate-500">/{stats.maxTotal}</div></th>
                </tr>
              </thead>
              <tbody>
                {tested.map((s) => {
                  const r = stats.results.find((x) => x.studentId === s.id)!;
                  return (
                    <tr key={s.id}>
                      <th className="auto-dir sticky start-0 z-10 max-w-[170px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">
                        <Link to={`/classes/${cid}/students/${s.id}`}>{displayName(s, lang)}</Link>
                      </th>
                      {skillRows.map((row) => {
                        const v = row.perStudent.get(s.id!);
                        return (
                          <td key={row.skillId} className="border-t border-slate-100 p-0.5 dark:border-slate-800">
                            {v ? (
                              <div className={`rounded-md px-1 py-1.5 text-center tabular-nums ${v.mastered ? '' : 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100'}`}
                                title={`${v.score}/${row.max} · ${v.pct}% · ${v.mastered ? '1' : '0'}`}>
                                {v.score} <span className="text-xs opacity-70">({Math.round(v.pct)}%)</span> {v.mastered ? '✓' : '✗'}
                              </div>
                            ) : <div className="text-center text-slate-300">—</div>}
                          </td>
                        );
                      })}
                      <td className="border-t border-slate-100 px-2 text-center dark:border-slate-800">
                        <span className="tabular-nums">{r.pct}%</span>{' '}
                        <Badge color={r.pass ? 'green' : 'red'}>{r.pass ? t('test.pass') : t('test.fail')}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <p className="section-title !mt-0">{t('test.distribution')}</p>
          <DistributionChart bins={stats.distribution} countLabel={t('classes.students')} />
        </div>
        <div className="card">
          <p className="section-title !mt-0">{t('test.hardest')}</p>
          <ul className="space-y-2">
            {hardest.map(({ question: q, avgPct }) => (
              <li key={q.id} className="text-sm" title={`${q.label}: ${avgPct}%`}>
                <div className="mb-1 flex gap-2">
                  <span className="w-10 font-semibold">{q.label}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-500">{skillLabel(skills.find((s) => s.id === q.skillId), lang)}</span>
                  <span className="tabular-nums">{avgPct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, avgPct ?? 0)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="list md:col-span-2">
          {[...stats.results].sort((a, b) => b.pct - a.pct).map((r) => (
            <Link key={r.studentId} to={`/classes/${cid}/students/${r.studentId}`} className="row">
              <span className="auto-dir min-w-0 flex-1 truncate font-medium">{name(r.studentId)}</span>
              {!r.complete && <Badge color="amber">…</Badge>}
              <span className="tabular-nums text-slate-500">{r.total} / {stats.maxTotal}</span>
              <span className="w-14 text-end font-semibold tabular-nums">{r.pct}%</span>
              <Badge color={r.pass ? 'green' : 'red'}>{r.pass ? t('test.pass') : t('test.fail')}</Badge>
            </Link>
          ))}
        </div>
      </div>
    );
}

// ── Marks grid: spreadsheet-like, saves every cell instantly ──

function MarksGrid({ testId, questions, students, marks, skills }: { testId: number; questions: Question[]; students: Student[]; marks: Mark[]; skills: Skill[] }) {
  const { t, lang } = useT();
  const cells = useRef(new Map<string, HTMLInputElement>());
  const markOf = useMemo(() => {
    const m = new Map<string, number | null>();
    marks.forEach((x) => m.set(`${x.studentId}:${x.questionId}`, x.score));
    return m;
  }, [marks]);

  if (!questions.length) return <Empty>{t('test.noQuestions')}</Empty>;
  if (!students.length) return <Empty icon="users">{t('student.empty')}</Empty>;

  // Return/Next moves along the row, then to the first question of the next student.
  const focusNext = (r: number, c: number) => {
    const next = c + 1 < questions.length ? `${r}:${c + 1}` : `${r + 1}:0`;
    const el = cells.current.get(next);
    if (el) { el.focus(); el.select(); } else (document.activeElement as HTMLElement | null)?.blur();
  };
  const maxTotal = questions.reduce((a, q) => a + q.maxMarks, 0);

  return (
    <>
      <p className="mb-2 text-xs text-slate-500">{t('test.gridHint')}</p>
      <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" style={{ maxHeight: 'calc(100vh - 260px)' }}>
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky start-0 top-0 z-30 min-w-[140px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
              {questions.map((q) => (
                <th key={q.id} className="sticky top-0 z-20 min-w-[64px] max-w-[80px] bg-slate-100 px-1 py-1 text-center font-semibold dark:bg-slate-800"
                  title={skillLabel(skills.find((s) => s.id === q.skillId), lang)}>
                  <div>{q.label} <span className="text-[10px] font-normal text-slate-500">/{q.maxMarks}</span></div>
                  <div className="truncate text-[10px] font-normal text-slate-500">{skillLabel(skills.find((s) => s.id === q.skillId), lang)}</div>
                </th>
              ))}
              <th className="sticky top-0 z-20 bg-slate-100 px-3 py-2 dark:bg-slate-800">{t('test.total')}</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, r) => {
              let total = 0, any = false;
              questions.forEach((q) => { const v = markOf.get(`${s.id}:${q.id}`); if (v != null) { total += v; any = true; } });
              return (
                <tr key={s.id} className="even:bg-slate-50/60 dark:even:bg-slate-900/40">
                  <th className="auto-dir sticky start-0 z-10 max-w-[160px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">
                    {displayName(s, lang)}
                  </th>
                  {questions.map((q, c) => (
                    <td key={q.id} className="border-t border-slate-100 p-0.5 dark:border-slate-800">
                      <MarkCell testId={testId} studentId={s.id!} q={q} value={markOf.get(`${s.id}:${q.id}`) ?? null}
                        inputRef={(el) => { if (el) cells.current.set(`${r}:${c}`, el); else cells.current.delete(`${r}:${c}`); }}
                        onNext={() => focusNext(r, c)} overMsg={t('test.overMax', { n: q.maxMarks })} />
                    </td>
                  ))}
                  <td className="border-t border-slate-100 px-3 text-center font-semibold tabular-nums dark:border-slate-800">
                    {any ? <>{Math.round(total * 10) / 10}<span className="text-xs font-normal text-slate-400">/{maxTotal}</span></> : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** One editable mark. Saves when you leave the cell or press Return. */
const MarkCell = memo(function MarkCell({ testId, studentId, q, value, inputRef, onNext, overMsg }: {
  testId: number; studentId: number; q: Question; value: number | null;
  inputRef: (el: HTMLInputElement | null) => void; onNext: () => void; overMsg: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(value == null ? '' : String(value)); setBad(false); }, [value]);

  const commit = async () => {
    const trimmed = text.trim().replace(',', '.');
    if (trimmed === '') {
      if (value != null) await db.marks.delete([testId, studentId, q.id!]);
      setBad(false);
      return true;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0 || n > q.maxMarks) { setBad(true); toast(overMsg); return false; }
    setBad(false);
    if (n !== value) await db.marks.put({ testId, studentId, questionId: q.id!, score: n });
    return true;
  };

  return (
    <input ref={inputRef} value={text} inputMode="decimal" enterKeyHint="next" aria-label={q.label}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onFocus={(e) => e.target.select()}
      onKeyDown={async (e) => { if (e.key === 'Enter') { e.preventDefault(); if (await commit()) onNext(); } }}
      className={`h-10 w-full min-w-[56px] rounded-lg border bg-transparent text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-600 ${bad ? 'border-rose-500 bg-rose-50 dark:bg-rose-950' : 'border-transparent hover:border-slate-300 dark:hover:border-slate-700'}`} />
  );
});

// ── Excel: template (whole class or one student) and import ──

function ExcelSheet({ open, onClose, testId, questions, students, skills }: {
  open: boolean; onClose: () => void; testId: number; questions: Question[]; students: Student[]; skills: Skill[];
}) {
  const { t, lang } = useT();
  const [who, setWho] = useState<number | 'all'>('all');
  const [parsed, setParsed] = useState<MarksImport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) { setParsed(null); setWho('all'); } }, [open]);

  const download = async () => {
    const test = await db.tests.get(testId);
    if (!test) return;
    const { marksTemplate } = await loadExcel();
    const list = who === 'all' ? students : students.filter((s) => s.id === who);
    const { blob, filename } = marksTemplate(test, questions, list, skills, lang);
    await shareOrDownload(blob, filename);
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    const test = await db.tests.get(testId);
    if (!test) return;
    const { parseMarksFile } = await loadExcel();
    setParsed(await parseMarksFile(f, test, questions, students));
    if (fileRef.current) fileRef.current.value = '';
  };
  const save = async () => {
    if (!parsed) return;
    const { saveMarks } = await loadExcel();
    const n = await saveMarks(testId, parsed);
    toast(t('excel.done', { n }));
    onClose();
  };
  const matched = parsed?.rows.filter((r) => r.studentId && r.values.length) ?? [];

  return (
    <Sheet open={open} onClose={onClose} title={t('excel.importMarks')}
      footer={parsed && !parsed.wrongTest ? <>
        <button className="btn-soft flex-1" onClick={() => setParsed(null)}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" disabled={!parsed.total} onClick={save}>{t('excel.confirm', { n: parsed.total })}</button>
      </> : undefined}>
      {!parsed && (
        <>
          <p className="mb-3 text-sm text-slate-500">{t('excel.templateHelp')}</p>
          <select className="input mb-2" value={who} onChange={(e) => setWho(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
            <option value="all">{t('classes.students')}: {t('todo.filter.all')} ({students.length})</option>
            {students.map((s) => <option key={s.id} value={s.id}>{t('excel.onlyStudent', { name: displayName(s, lang) })}</option>)}
          </select>
          <button className="btn-soft mb-4 w-full" onClick={download}><Icon name="download" className="h-5 w-5" />{t('excel.template')}</button>
          <input ref={fileRef} type="file" className="hidden" accept={SPREADSHEET_ACCEPT} onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="btn-primary w-full" onClick={() => fileRef.current?.click()}><Icon name="upload" className="h-5 w-5" />{t('excel.importMarks')}</button>
          <p className="mt-2 text-xs text-slate-500">{t('excel.overwrite')}</p>
        </>
      )}
      {parsed?.wrongTest && <p className="text-rose-600">{t('excel.wrongTest')}</p>}
      {parsed && !parsed.wrongTest && (
        <>
          <p className="mb-2 font-medium">{t('excel.preview', { n: parsed.total, s: matched.length })}</p>
          {parsed.skipped > 0 && <p className="mb-2 text-sm text-amber-700">{t('excel.skipped', { n: parsed.skipped })}</p>}
          <div className="list">
            {parsed.rows.map((r) => (
              <div key={r.row} className={`row ${r.studentId ? '' : 'opacity-60'}`}>
                <span className="auto-dir min-w-0 flex-1 truncate">{r.label}</span>
                {r.studentId ? <Badge color="green">{r.values.length}</Badge> : <Badge color="amber">{t('excel.unknown')}</Badge>}
              </div>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
