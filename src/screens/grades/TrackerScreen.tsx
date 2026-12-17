import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Student, TrackerEntry } from '../../db/types';
import { setSetting, useSettings } from '../../db/settings';
import { Badge, Empty, Field, Header, Page, Sheet, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { MicButton, appendText } from '../../components/MicButton';
import { useT } from '../../i18n/useT';
import { displayName } from '../../db/repo';
import { meanOf, useClassGradebook } from '../../grades/useGradebook';
import { shareOrDownload } from '../../io/share';

type Cols = 'q1' | 'q2' | 'mid' | 'q3' | 'q4' | 'end';
const COLS: Cols[] = ['q1', 'q2', 'mid', 'q3', 'q4', 'end'];

/**
 * The "Tracker 70%" sheet: each student's quarter % (from the gradebook's tests analysis),
 * mid-year and end-of-year averages, and the case / weakness reasons / action plan / notes.
 */
export function TrackerScreen() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const { developingMin } = useSettings();
  const gb = useClassGradebook(cid);
  const entries = useLiveQuery(() => db.tracker.where('classId').equals(cid).toArray(), [cid]) ?? [];
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const [onlyWeak, setOnlyWeak] = useState(true);
  const [editing, setEditing] = useState<Student | null>(null);
  const [listsOpen, setListsOpen] = useState(false);

  if (!gb || !cls) return null;
  const pct = (q: number, sid: number) => gb.byQuarter.get(q)?.get(sid)?.analysisPct ?? null;
  const values = (sid: number): Record<Cols, number | null> => {
    const q1 = pct(1, sid), q2 = pct(2, sid), q3 = pct(3, sid), q4 = pct(4, sid);
    return { q1, q2, mid: meanOf([q1, q2]), q3, q4, end: meanOf([q3, q4]) };
  };
  const isWeak = (v: number | null) => v !== null && v < developingMin;
  const rows = gb.students.map((s) => ({ s, v: values(s.id!), e: entries.find((x) => x.studentId === s.id) }));
  const weakRows = rows.filter((r) => COLS.some((c) => isWeak(r.v[c])) || (r.e && (r.e.cases.length || r.e.reasons.length)));
  const shown = (onlyWeak ? weakRows : rows).sort((a, b) => (a.v.q4 ?? a.v.q3 ?? a.v.q2 ?? a.v.q1 ?? 101) - (b.v.q4 ?? b.v.q3 ?? b.v.q2 ?? b.v.q1 ?? 101));
  const label: Record<Cols, string> = { q1: 'Q1', q2: 'Q2', mid: t('tracker.mid'), q3: 'Q3', q4: 'Q4', end: t('tracker.end') };

  const exportExcel = async () => {
    const { gradebookWorkbook } = await import('../../io/gradebookExcel');
    const { blob, filename } = await gradebookWorkbook(cid, lang);
    await shareOrDownload(blob, filename);
  };

  return (
    <>
      <Header back={`/classes/${cid}`} title={t('tracker.title')} subtitle={`${cls.name} · ${t('tracker.subtitle', { n: developingMin })}`}
        actions={<>
          <button className="btn-icon" onClick={exportExcel} aria-label={t('excel.section')}><Icon name="download" className="h-5 w-5" /></button>
          <button className="btn-icon" onClick={() => setListsOpen(true)} aria-label={t('tracker.lists')}><Icon name="cog" className="h-5 w-5" /></button>
        </>} />
      <Page className="!max-w-4xl">
        <TipCard id="tracker" title={t('tips.tracker.title')}>{t('tips.tracker.body')}</TipCard>
        {/* "count of weak students below 70" per column */}
        <div className="card mb-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('tracker.countWeak', { n: developingMin })}</p>
          <div className="grid grid-cols-6 gap-1 text-center">
            {COLS.map((c) => {
              const n = rows.filter((r) => isWeak(r.v[c])).length;
              const any = rows.some((r) => r.v[c] !== null);
              return (
                <div key={c}>
                  <div className={`text-xl font-bold tabular-nums ${n ? 'text-rose-600' : 'text-slate-400'}`}>{any ? n : '—'}</div>
                  <div className="text-[11px] text-slate-500">{label[c]}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mb-3 flex gap-2">
          <button className={onlyWeak ? 'chip-on' : 'chip-off'} onClick={() => setOnlyWeak(true)}>{t('tracker.onlyWeak')} ({weakRows.length})</button>
          <button className={!onlyWeak ? 'chip-on' : 'chip-off'} onClick={() => setOnlyWeak(false)}>{t('todo.filter.all')} ({rows.length})</button>
        </div>

        {gb.byQuarter.size === 0 && <Empty icon="chart">{t('tracker.noGrades')}</Empty>}
        {gb.byQuarter.size > 0 && shown.length === 0 && <Empty icon="star">{t('tracker.none', { n: developingMin })}</Empty>}

        <div className="space-y-3">
          {shown.map(({ s, v, e }) => (
            <button key={s.id} className="card block w-full text-start" onClick={() => setEditing(s)}>
              <div className="mb-2 flex items-center gap-2">
                <span className="auto-dir flex-1 font-semibold">{displayName(s, lang)}</span>
                {e?.cases.map((c) => <Badge key={c} color="amber">{c}</Badge>)}
              </div>
              <div className="grid grid-cols-6 gap-1 text-center">
                {COLS.map((c) => (
                  <div key={c} className={`rounded-lg py-1 ${isWeak(v[c]) ? 'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100' : 'bg-slate-50 dark:bg-slate-800'}`}>
                    <div className="text-sm font-semibold tabular-nums">{v[c] === null ? '—' : Math.round(v[c]!)}</div>
                    <div className="text-[10px] opacity-70">{label[c]}</div>
                  </div>
                ))}
              </div>
              {e && (e.reasons.length > 0 || e.actions.length > 0 || e.progress) && (
                <div className="mt-2 space-y-1 text-sm" dir="auto">
                  {e.reasons.length > 0 && <p><span className="font-medium text-slate-500">{t('tracker.reasons')}:</span> {e.reasons.join(' · ')}</p>}
                  {e.actions.length > 0 && <p><span className="font-medium text-slate-500">{t('tracker.actions')}:</span> {e.actions.join(' · ')}</p>}
                  {e.progress && <p className="line-clamp-2"><span className="font-medium text-slate-500">{t('tracker.progress')}:</span> {e.progress}</p>}
                </div>
              )}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">{t('tracker.help')}</p>
      </Page>
      {editing && <TrackerEditor student={editing} classId={cid} entry={entries.find((x) => x.studentId === editing.id)} onClose={() => setEditing(null)} />}
      <ListsEditor open={listsOpen} onClose={() => setListsOpen(false)} />
    </>
  );
}

/** Edit one student's tracker row: tap to choose case, reasons and action plan; type or dictate notes. */
function TrackerEditor({ student, classId, entry, onClose }: { student: Student; classId: number; entry?: TrackerEntry; onClose: () => void }) {
  const { t, lang } = useT();
  const { trackerCases, trackerReasons, trackerActions } = useSettings();
  const [form, setForm] = useState<TrackerEntry>(entry ?? { classId, studentId: student.id!, cases: [], reasons: [], actions: [], progress: '', comments: '' });
  const toggle = (key: 'cases' | 'reasons' | 'actions', v: string) =>
    setForm((f) => ({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] }));
  const save = async () => { await db.tracker.put(form); onClose(); };

  const chips = (key: 'cases' | 'reasons' | 'actions', options: string[]) => (
    <div className="mb-4 flex flex-wrap gap-2">
      {[...new Set([...options, ...form[key]])].map((o) => (
        <button key={o} type="button" onClick={() => toggle(key, o)} className={`${form[key].includes(o) ? 'chip-on' : 'chip-off'} !whitespace-normal !text-start`}>{o}</button>
      ))}
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={<span className="auto-dir">{displayName(student, lang)}</span>}
      footer={<>
        <Link to={`/classes/${classId}/students/${student.id}`} className="btn-soft">{t('tracker.profile')}</Link>
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save}>{t('common.save')}</button>
      </>}>
      <span className="label">{t('tracker.case')}</span>
      {chips('cases', trackerCases)}
      <span className="label">{t('tracker.reasons')}</span>
      {chips('reasons', trackerReasons)}
      <span className="label">{t('tracker.actions')}</span>
      {chips('actions', trackerActions)}
      <div className="mb-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="label mb-0">{t('tracker.progress')}</span>
          <MicButton onText={(x) => setForm((f) => ({ ...f, progress: appendText(f.progress, x) }))} />
        </div>
        <textarea className="input auto-dir min-h-[90px]" value={form.progress} onChange={(e) => setForm({ ...form, progress: e.target.value })} />
      </div>
      <Field label={t('tracker.comments')}>
        <textarea className="input auto-dir min-h-[70px]" value={form.comments} onChange={(e) => setForm({ ...form, comments: e.target.value })} />
      </Field>
    </Sheet>
  );
}

/** Edit the three drop-down lists: one option per line. */
function ListsEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const s = useSettings();
  const [text, setText] = useState({ cases: '', reasons: '', actions: '' });
  useEffect(() => {
    if (open) setText({ cases: s.trackerCases.join('\n'), reasons: s.trackerReasons.join('\n'), actions: s.trackerActions.join('\n') });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean);
  const save = async () => {
    await setSetting('trackerCases', lines(text.cases));
    await setSetting('trackerReasons', lines(text.reasons));
    await setSetting('trackerActions', lines(text.actions));
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('tracker.lists')}
      footer={<><button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button><button className="btn-primary flex-1" onClick={save}>{t('common.save')}</button></>}>
      <p className="mb-3 text-sm text-slate-500">{t('tracker.listsHelp')}</p>
      <Field label={t('tracker.case')}><textarea className="input auto-dir min-h-[100px]" value={text.cases} onChange={(e) => setText({ ...text, cases: e.target.value })} /></Field>
      <Field label={t('tracker.reasons')}><textarea className="input auto-dir min-h-[180px]" value={text.reasons} onChange={(e) => setText({ ...text, reasons: e.target.value })} /></Field>
      <Field label={t('tracker.actions')}><textarea className="input auto-dir min-h-[160px]" value={text.actions} onChange={(e) => setText({ ...text, actions: e.target.value })} /></Field>
    </Sheet>
  );
}
