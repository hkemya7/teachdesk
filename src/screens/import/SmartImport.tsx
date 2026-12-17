import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, Header, Page, Segmented } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { shareOrDownload } from '../../io/share';
import { SPREADSHEET_ACCEPT } from '../../io/fileTypes';
import { currentQuarter } from '../../db/terms';
import type { Analysis, ImportResult, SheetPlan } from '../../io/smartImport';

type Q = 1 | 2 | 3 | 4;
const loadImporter = () => import('../../io/smartImport');

/**
 * One import screen for every spreadsheet: class lists (one sheet per class or one long school list),
 * the Q1–Q4 gradebook, and test-analysis workbooks. Shows what each sheet contains before saving.
 */
export function SmartImport() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []) ?? [];
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];
  const nowQ = useLiveQuery(() => currentQuarter(), []);
  const [quarter, setQuarter] = useState<Q>(1);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  useEffect(() => { if (nowQ) setQuarter(nowQ); }, [nowQ]);

  if (!cls) return null;

  const onFile = async (f?: File) => {
    if (!f) return;
    setError(''); setResult(null); setAnalysis(null); setBusy('reading');
    try {
      const { analyzeWorkbook } = await loadImporter();
      setAnalysis(await analyzeWorkbook(f, cls));
    } catch (e) {
      setError(t('smart.readError', { e: (e as Error)?.message ?? String(e) }));
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const update = (id: string, patch: Partial<SheetPlan>) =>
    setAnalysis((a) => (a ? { ...a, plans: a.plans.map((p) => (p.id === id ? { ...p, ...patch } : p)) } : a));
  const doImport = async () => {
    if (!analysis) return;
    setBusy('saving'); setError('');
    try {
      const { applyImport } = await loadImporter();
      setResult(await applyImport(analysis.plans, quarter, cls));
      setAnalysis(null);
    } catch (e) {
      setError(t('smart.saveError', { e: (e as Error)?.message ?? String(e) }));
    } finally { setBusy(''); }
  };
  const template = async () => {
    const { studentTemplate } = await import('../../io/studentImport');
    await shareOrDownload(studentTemplate(cls.name), 'TeachDesk-students-template.xlsx');
  };

  const usable = analysis?.plans.filter((p) => p.students.length) ?? [];
  const empty = analysis?.plans.filter((p) => !p.students.length) ?? [];
  const chosen = usable.filter((p) => p.include);
  const anyMarksQuarterless = usable.some((p) => p.include && p.quarter === null && (p.gradeCols.length || p.sections.length));

  return (
    <>
      <Header back={`/classes/${cid}`} title={t('smart.title')} subtitle={cls.name} />
      <Page>
        {!analysis && !result && (
          <div className="card mb-3 text-sm text-slate-600 dark:text-slate-300">
            <p className="mb-2 font-medium text-slate-800 dark:text-slate-100">{t('smart.what')}</p>
            <ul className="list-disc space-y-1 ps-5">
              <li>{t('smart.what1')}</li>
              <li>{t('smart.what2')}</li>
              <li>{t('smart.what3')}</li>
              <li>{t('smart.what4')}</li>
            </ul>
            <p className="mt-2 text-xs text-slate-500">{t('smart.adds')}</p>
          </div>
        )}

        <input ref={fileRef} type="file" className="hidden" accept={SPREADSHEET_ACCEPT} onChange={(e) => onFile(e.target.files?.[0])} />
        <button className="btn-primary mb-2 w-full" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          <Icon name="upload" className="h-5 w-5" />{busy === 'reading' ? t('smart.reading') : analysis ? t('smart.another') : t('smart.choose')}
        </button>
        {!analysis && !result && <button className="btn-soft mb-4 w-full text-sm" onClick={template}><Icon name="download" className="h-4 w-4" />{t('import.template')}</button>}

        {error && <p className="card mb-3 border-s-4 border-rose-500 text-sm text-rose-700 dark:text-rose-300">{error}</p>}

        {/* ── Result after saving ── */}
        {result && (
          <div className="card mb-3 border-s-4 border-emerald-500">
            <p className="mb-2 font-semibold">{t('smart.done')}</p>
            <ul className="space-y-1 text-sm">
              {result.classesCreated.length > 0 && <li>{t('smart.rClasses', { c: result.classesCreated.join(', ') })}</li>}
              <li>{t('smart.rStudents', { a: result.studentsAdded, u: result.studentsUpdated })}</li>
              {result.gradeMarks > 0 && <li>{t('smart.rGrades', { n: result.gradeMarks })}</li>}
              {result.tests > 0 && <li>{t('smart.rTests', { t: result.tests, n: result.testMarks })}</li>}
              {result.trackerNotes > 0 && <li>{t('smart.rTracker', { n: result.trackerNotes })}</li>}
              {result.skipped > 0 && <li className="text-amber-700">{t('smart.rSkipped', { n: result.skipped })}</li>}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              {[...new Map(result.touched.map((x) => [`${x.classId}:${x.quarter}`, x])).values()].map((x) => {
                const name = classes.find((c) => c.id === x.classId)?.name ?? '';
                return (
                  <span key={`${x.classId}:${x.quarter}`} className="flex flex-wrap gap-2">
                    <Link className="btn-soft min-h-[36px] text-sm" to={`/classes/${x.classId}`}>{name}: {t('classes.students')}</Link>
                    {x.quarter && <Link className="btn-soft min-h-[36px] text-sm" to={`/classes/${x.classId}/grades/${x.quarter}`}>{name}: {t('grades.title')} Q{x.quarter}</Link>}
                    {x.tests && <Link className="btn-soft min-h-[36px] text-sm" to={`/analysis?class=${x.classId}`}>{name}: {t('analysis.title')}</Link>}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Preview ── */}
        {analysis && (
          <>
            <p className="mb-2 text-sm text-slate-500">{t('smart.found', { f: analysis.fileName, n: usable.length })}</p>
            {anyMarksQuarterless && (
              <div className="card mb-3">
                <p className="mb-2 text-sm font-medium">{t('smart.quarterQ')}</p>
                <Segmented<string> value={String(quarter)} onChange={(v) => setQuarter(Number(v) as Q)} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `Q${n}` }))} />
              </div>
            )}
            <div className="space-y-3">
              {usable.map((p) => {
                const newCount = p.students.filter((s) => !s.existingId).length;
                const isNewClass = p.classId === null;
                return (
                  <div key={p.id} className={`card ${p.include ? 'ring-2 ring-brand-600' : 'opacity-75'}`}>
                    <label className="mb-2 flex items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={p.include} onChange={(e) => update(p.id, { include: e.target.checked })} />
                      <span className="flex-1 font-semibold">{t('smart.sheet', { s: p.sheet })}</span>
                      {isNewClass && <Badge color="blue">{t('smart.newClass')}</Badge>}
                    </label>

                    <div className="mb-2 grid grid-cols-2 gap-2">
                      <label className="text-xs text-slate-500">{t('smart.toClass')}
                        <select className="input mt-1" value={p.classId ?? `new:${p.className}`} onChange={(e) => {
                          const v = e.target.value;
                          if (v.startsWith('new:')) update(p.id, { classId: null, className: v.slice(4) });
                          else { const c = classes.find((x) => x.id === Number(v)); update(p.id, { classId: c?.id ?? null, className: c?.name ?? p.className }); }
                        }}>
                          {isNewClass && <option value={`new:${p.className}`}>{t('smart.createClass', { c: p.className })}</option>}
                          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                      {(p.gradeCols.length > 0 || p.sections.length > 0) && (
                        <label className="text-xs text-slate-500">{t('smart.quarter')}
                          <select className="input mt-1" value={p.quarter ?? ''} onChange={(e) => update(p.id, { quarter: e.target.value ? (Number(e.target.value) as Q) : null })}>
                            <option value="">{t('smart.quarterDefault', { q: quarter })}</option>
                            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>Q{n}</option>)}
                          </select>
                        </label>
                      )}
                    </div>

                    <ul className="space-y-1 text-sm">
                      <li>👥 {t('smart.students', { n: p.students.length, k: p.students.length - newCount, a: newCount })}</li>
                      {p.gradeCols.length > 0 && (
                        <li>📒 {t('smart.grades', { n: p.gradeMarks })}{' '}
                          <span className="text-xs text-slate-500" dir="ltr">{p.gradeCols.map((g) => `${g.label} /${g.max}`).join(' · ')}</span>
                        </li>
                      )}
                      {p.sections.length > 0 && (
                        <li>📝 {t('smart.sections', { n: p.sectionMarks })}{' '}
                          <span className="text-xs text-slate-500">
                            {[...new Set(p.sections.map((s) => s.test))].map((n) => `Test ${n}: ${p.sections.filter((s) => s.test === n).map((s) => `${skillLabel(skills.find((k) => k.name === s.category) ?? { name: s.category }, lang)} /${s.max}`).join(', ')}`).join(' · ')}
                          </span>
                        </li>
                      )}
                      {p.trackerCols.length > 0 && <li>📋 {t('smart.tracker', { n: p.trackerNotes })}</li>}
                      {p.overMax > 0 && <li className="text-amber-700">⚠️ {t('smart.overMax', { n: p.overMax })}</li>}
                      {!p.gradeCols.length && !p.sections.length && !p.trackerCols.length && <li className="text-xs text-slate-500">{t('smart.studentsOnly')}</li>}
                    </ul>
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-xs text-brand-700">{t('smart.showStudents')}</summary>
                      <ul className="mt-2 max-h-60 space-y-0.5 overflow-auto">
                        {p.students.map((s) => (
                          <li key={s.row} className="flex items-center gap-2">
                            <span className="auto-dir min-w-0 flex-1 truncate">{s.name}{s.nameAr ? ` · ${s.nameAr}` : ''}</span>
                            {s.schoolId && <span className="text-xs text-slate-400" dir="ltr">{s.schoolId}</span>}
                            {s.existingId ? <Badge color="green">{t('smart.inClass')}</Badge> : <Badge color="blue">{t('import.new')}</Badge>}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </div>
                );
              })}
            </div>

            {/* Sheets where nothing could be read: say what was seen, so it is easy to fix. */}
            {empty.length > 0 && (
              <details className="card mt-3 text-sm">
                <summary className="cursor-pointer text-slate-500">{t('smart.skippedSheets', { n: empty.length })}</summary>
                <ul className="mt-2 space-y-2">
                  {empty.map((p) => (
                    <li key={p.id}><span className="font-medium">{p.sheet}</span>: {t('smart.noNames')}
                      {p.ignoredHeaders.length > 0 && <div className="text-xs text-slate-400" dir="auto">{t('smart.seen')} {p.ignoredHeaders.join(' · ')}</div>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!usable.length && <p className="card mt-3 text-sm text-rose-700">{t('smart.nothing')}</p>}

            {usable.length > 0 && (
              <button className="btn-primary sticky bottom-[calc(72px+env(safe-area-inset-bottom))] mt-4 w-full shadow-lg" disabled={!!busy || !chosen.length} onClick={doImport}>
                {busy === 'saving' ? t('smart.saving') : t('smart.import', { n: chosen.length })}
              </button>
            )}
          </>
        )}
      </Page>
    </>
  );
}
