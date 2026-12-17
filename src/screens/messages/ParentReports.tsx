import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { SchoolClass, Student } from '../../db/types';
import { useSettings, type Settings } from '../../db/settings';
import { displayName } from '../../db/repo';
import { Avatar, Badge, Empty, Header, Page, Segmented, Sheet, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { builtInReport, fillPeople, supportAreas, type ReportPeople, type SupportArea } from '../../analysis/support';
import { useGradebookQuarters } from '../analysis/GradebookAnalysis';
import type { AiErrorKind } from '../../ai/anthropic';

const KEY = 'parent-support';
type Lang2 = 'en' | 'ar';
type Mode = Lang2 | 'both';

/** Names used in the message, per language (filled in on the device; the AI never sees them). */
function peopleFor(st: Student, cls: SchoolClass, s: Settings, l: Lang2): ReportPeople {
  const name = (l === 'ar' && st.nameAr ? st.nameAr : st.name).split(' ')[0];
  const pn = st.parentName?.trim() ?? '';
  const arabic = /[؀-ۿ]/.test(pn);
  return {
    name,
    parent: l === 'ar' ? (pn && arabic ? pn : `ولي أمر ${name}`) : (pn && !arabic ? pn : `Parent of ${name}`),
    teacher: (l === 'ar' ? s.teacherNameAr || s.teacherName : s.teacherName || s.teacherNameAr) || (l === 'ar' ? 'معلم اللغة الإنجليزية' : 'English teacher'),
    className: cls.name,
  };
}

interface Row { st: Student; areas: SupportArea[] }

/**
 * Parent reports for the students who need support: their weak areas (test skills and the class
 * gradebook), a message for parents written by AI (from anonymized data) or by the built-in template,
 * in English and/or Arabic. Edit, then copy, share or send with WhatsApp. Drafts are saved.
 */
export function ParentReports() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const s = useSettings();
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const analysis = useClassAnalysis(cid, 'tests');
  const { gb, quarters } = useGradebookQuarters(cid);
  const [qPick, setQPick] = useState<number | null>(null);
  const drafts = useLiveQuery(() => db.reportComments.where('classId').equals(cid).filter((r) => r.termKey === KEY).toArray(), [cid]) ?? [];
  const [open, setOpen] = useState<Row | null>(null);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const aiReady = s.aiEnabled && !!s.aiKey;

  const q = quarters?.length ? (qPick && quarters.includes(qPick) ? qPick : quarters[quarters.length - 1]) : undefined;
  const rows: Row[] = useMemo(() => {
    if (!analysis || !gb) return [];
    const grades = q ? gb.byQuarter.get(q) : undefined;
    return analysis.data.students
      .map((st) => ({ st, areas: supportAreas(analysis.byStudent.get(st.id!) ?? [], analysis.data.skills, grades?.get(st.id!), q, analysis.thresholds) }))
      .filter((r) => r.areas.length)
      .sort((a, b) => b.areas.length - a.areas.length || a.areas[0].pct - b.areas[0].pct);
  }, [analysis, gb, q]);
  const hasDraft = (sid: number) => drafts.some((d) => d.studentId === sid);

  /** Write with AI for everyone who has no draft yet (one after another). */
  const writeAll = async () => {
    if (!cls) return;
    const todo = rows.filter((r) => !hasDraft(r.st.id!));
    setBulk({ done: 0, total: todo.length });
    for (const [i, r] of todo.entries()) {
      try { await saveDrafts(cid, r.st.id!, await aiWrite(r, cid, s)); }
      catch (e) { toast(errorText(e, t)); break; }
      setBulk({ done: i + 1, total: todo.length });
    }
    setBulk(null);
  };

  if (!cls) return null;
  return (
    <>
      <Header back={`/classes/${cid}`} title={t('prep.title')} subtitle={`${cls.name} · ${t('prep.countN', { n: rows.length })}`} />
      <Page>
        <TipCard id="parent-reports" title={t('tips.prep.title')}>{t('tips.prep.body')}</TipCard>
        {quarters && quarters.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">{t('prep.gradebookQ')}</span>
            {quarters.map((x) => <button key={x} className={x === q ? 'chip-on' : 'chip-off'} onClick={() => setQPick(x)}>Q{x}</button>)}
          </div>
        )}
        {rows.length > 0 && aiReady && (
          <button className="btn-tint mb-3 w-full" onClick={writeAll} disabled={!!bulk || rows.every((r) => hasDraft(r.st.id!))}>
            <Icon name="sparkles" className="h-5 w-5" />
            {bulk ? t('prep.writing', { n: bulk.done, m: bulk.total }) : t('prep.writeAll', { n: rows.filter((r) => !hasDraft(r.st.id!)).length })}
          </button>
        )}
        {!aiReady && rows.length > 0 && <p className="mb-3 text-xs text-slate-500">{t('prep.noAi')} <Link className="text-brand-700 underline" to="/settings/ai">{t('ai.settings')}</Link></p>}

        {analysis && gb && rows.length === 0 && <Empty icon="checkCircle">{t('prep.none')}</Empty>}
        {rows.length > 0 && (
          <div className="list">
            {rows.map((r) => (
              <button key={r.st.id} className="row" onClick={() => setOpen(r)}>
                <Avatar name={r.st.name} />
                <span className="min-w-0 flex-1">
                  <span className="auto-dir block truncate font-semibold">{displayName(r.st, lang)}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {r.areas.slice(0, 4).map((a) => <Badge key={a.key} color="red">{lang === 'ar' ? a.ar : a.en} · {a.pct}%</Badge>)}
                    {r.areas.length > 4 && <Badge>+{r.areas.length - 4}</Badge>}
                  </span>
                </span>
                {hasDraft(r.st.id!) ? <Badge color="green">{t('prep.ready')}</Badge> : <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />}
              </button>
            ))}
          </div>
        )}
      </Page>
      {open && <ReportSheet row={open} cls={cls} onClose={() => setOpen(null)} />}
    </>
  );
}

async function saveDrafts(classId: number, studentId: number, texts: { en: string; ar: string }) {
  const existing = await db.reportComments.where('studentId').equals(studentId).filter((r) => r.termKey === KEY).toArray();
  for (const l of ['en', 'ar'] as const) {
    const prev = existing.find((x) => x.lang === l);
    if (prev) await db.reportComments.update(prev.id!, { text: texts[l], edited: false });
    else await db.reportComments.add({ classId, studentId, termKey: KEY, lang: l, text: texts[l], edited: false });
  }
}

/** Ask the AI. It receives only the areas, percentages and a few counts, never names. */
async function aiWrite(r: Row, classId: number, s: Settings): Promise<{ en: string; ar: string }> {
  const [notes, att, cls] = await Promise.all([
    db.notes.where('studentId').equals(r.st.id!).toArray(),
    db.attendance.where('studentId').equals(r.st.id!).toArray(),
    db.classes.get(classId),
  ]);
  const data = {
    level: 'Grade 6–7 ESL English (Common Core ELA), bilingual school in Kuwait',
    weakLinePercent: s.developingMin,
    areasNeedingSupport: r.areas.map((a) => ({ area: a.en, percent: a.pct, from: a.source === 'tests' ? 'test skills' : 'gradebook' })),
    attendance: { absences: att.filter((x) => x.status === 'A').length, lateArrivals: att.filter((x) => x.status === 'L').length },
    classNotes: { positive: notes.filter((n) => n.tone === 'positive').length, concerns: notes.filter((n) => n.tone === 'concern').length },
  };
  const { writeParentReport } = await import('../../ai/anthropic');
  const res = await writeParentReport({ apiKey: s.aiKey, model: s.aiModel, data });
  return { en: fillPeople(res.en, peopleFor(r.st, cls!, s, 'en')), ar: fillPeople(res.ar, peopleFor(r.st, cls!, s, 'ar')) };
}

const errorText = (e: unknown, t: ReturnType<typeof useT>['t']) => {
  const kind = (e as { kind?: AiErrorKind }).kind;
  return kind ? t(`ai.err.${kind}`) : String(e);
};

/** One student's report: write (AI or built-in), edit, copy, share, WhatsApp. */
function ReportSheet({ row, cls, onClose }: { row: Row; cls: SchoolClass; onClose: () => void }) {
  const { t, lang } = useT();
  const s = useSettings();
  const sid = row.st.id!;
  const saved = useLiveQuery(() => db.reportComments.where('studentId').equals(sid).filter((r) => r.termKey === KEY).toArray(), [sid]);
  const [mode, setMode] = useState<Mode>(lang);
  const [texts, setTexts] = useState<{ en: string; ar: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number>();
  const aiReady = s.aiEnabled && !!s.aiKey;

  // Start from the saved draft, or the built-in report.
  useEffect(() => {
    if (!saved || texts) return;
    const pick = (l: Lang2) => saved.find((x) => x.lang === l)?.text ?? builtInReport(row.areas, peopleFor(row.st, cls, s, l), l);
    setTexts({ en: pick('en'), ar: pick('ar') });
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (l: Lang2, v: string) => {
    const next = { ...texts!, [l]: v };
    setTexts(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveDrafts(cls.id!, sid, next), 600);
  };
  const ai = async () => {
    setBusy(true);
    try { const r = await aiWrite(row, cls.id!, s); setTexts(r); await saveDrafts(cls.id!, sid, r); }
    catch (e) { toast(errorText(e, t)); }
    setBusy(false);
  };
  const builtIn = async () => {
    const r = { en: builtInReport(row.areas, peopleFor(row.st, cls, s, 'en'), 'en'), ar: builtInReport(row.areas, peopleFor(row.st, cls, s, 'ar'), 'ar') };
    setTexts(r);
    await saveDrafts(cls.id!, sid, r);
  };
  const message = !texts ? '' : mode === 'both' ? `${texts.ar}\n\n— — —\n\n${texts.en}` : texts[mode];
  const copy = async () => { try { await navigator.clipboard.writeText(message); toast(t('msg.copied')); } catch { toast(t('msg.copyFail')); } };
  const share = async () => { if (navigator.share) { try { await navigator.share({ text: message }); } catch { /* closed */ } } else void copy(); };
  // WhatsApp: to the saved parent number when there is one; the teacher still presses Send in WhatsApp.
  const phone = (row.st.parentPhone ?? '').replace(/[^\d]/g, '');
  const whatsapp = () => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');

  return (
    <Sheet open onClose={onClose} title={<span className="auto-dir">{displayName(row.st, lang)}</span>}
      footer={<>
        <button className="btn-soft flex-1" onClick={copy} disabled={!message}><Icon name="copy" className="h-5 w-5" />{t('msg.copy')}</button>
        <button className="btn-soft flex-1" onClick={whatsapp} disabled={!message}>WhatsApp</button>
        <button className="btn-primary flex-1" onClick={share} disabled={!message}><Icon name="upload" className="h-5 w-5" />{t('msg.share')}</button>
      </>}>
      <div className="mb-3 flex flex-wrap gap-1">
        {row.areas.map((a) => <Badge key={a.key} color="red">{lang === 'ar' ? a.ar : a.en} · {a.pct}%</Badge>)}
      </div>
      <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }, { value: 'both', label: t('msg.both') }]} />
      <div className="my-3 flex flex-wrap gap-2">
        {aiReady && <button className="btn-tint" onClick={ai} disabled={busy}><Icon name="sparkles" className="h-5 w-5" />{busy ? t('ai.thinking') : t('prep.writeAi')}</button>}
        <button className="btn-soft" onClick={builtIn} disabled={busy}>{t('prep.builtIn')}</button>
      </div>
      {texts && mode !== 'both' && (
        <textarea className="input min-h-[300px] leading-relaxed" dir={mode === 'ar' ? 'rtl' : 'ltr'} value={texts[mode]} onChange={(e) => edit(mode, e.target.value)} />
      )}
      {texts && mode === 'both' && (
        <div className="space-y-2">
          <textarea className="input min-h-[220px] leading-relaxed" dir="rtl" value={texts.ar} onChange={(e) => edit('ar', e.target.value)} />
          <textarea className="input min-h-[220px] leading-relaxed" dir="ltr" value={texts.en} onChange={(e) => edit('en', e.target.value)} />
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">{t('prep.privacy')}</p>
      {!s.teacherName && !s.teacherNameAr && <p className="mt-1 text-xs text-amber-700">{t('msg.setName')}</p>}
      {!phone && <p className="mt-1 text-xs text-slate-500">{t('prep.noPhone')}</p>}
    </Sheet>
  );
}
