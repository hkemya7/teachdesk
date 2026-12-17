import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { useSettings } from '../../db/settings';
import { Header, Page, Segmented, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT, type Lang } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { fillTemplate } from '../../db/messageTemplates';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { studentOverall } from '../../analysis/engine';
import { niceDate, todayISO } from '../../utils/dates';

type Mode = 'en' | 'ar' | 'both';

/**
 * Build a polite parent message from a template and the student's record.
 * Edit it freely, then copy it or share it (WhatsApp, Mail, Messages…) via the iOS share sheet.
 */
export function ParentMessage() {
  const { classId, studentId } = useParams();
  const cid = Number(classId), sid = Number(studentId);
  const { t, lang } = useT();
  const s = useSettings();
  const [mode, setMode] = useState<Mode>(lang);
  const [tplEn, setTplEn] = useState<number | null>(null);
  const [tplAr, setTplAr] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [edited, setEdited] = useState(false);

  const student = useLiveQuery(() => db.students.get(sid), [sid]);
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const templates = useLiveQuery(() => db.templates.where('kind').equals('parent-msg').toArray(), []) ?? [];
  const notes = useLiveQuery(() => db.notes.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const att = useLiveQuery(() => db.attendance.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const analysis = useClassAnalysis(cid);
  const en = templates.filter((x) => x.lang === 'en');
  const ar = templates.filter((x) => x.lang === 'ar');

  // Default: the first template of each language; same position when switching (e.g. both "Attendance").
  useEffect(() => { if (tplEn === null && en.length) setTplEn(en[0].id!); }, [en.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tplAr === null && ar.length) setTplAr(ar[0].id!); }, [ar.length]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Values for the {placeholders}, in one language. */
  const valuesFor = (l: Lang) => {
    const scores = analysis?.byStudent.get(sid) ?? [];
    const best = [...scores].sort((a, b) => b.pct - a.pct)[0];
    const worst = [...scores].sort((a, b) => a.pct - b.pct)[0];
    const overall = analysis ? studentOverall(analysis.data, sid, analysis.thresholds.failBelow) : null;
    const skill = (id?: number) => skillLabel(analysis?.data.skills.find((x) => x.id === id), l);
    const name = l === 'ar' && student?.nameAr ? student.nameAr : student?.name ?? '';
    const first = name.split(' ')[0];
    // Use the saved parent name only when it is written in the message's language.
    const pn = student?.parentName?.trim() ?? '';
    const hasArabic = /[؀-ۿ]/.test(pn);
    const parent = l === 'ar'
      ? (pn && hasArabic ? pn : `ولي أمر ${first}`)
      : (pn && !hasArabic ? pn : `Parent of ${first}`);
    return {
      name: first,
      parent,
      class: cls?.name ?? '',
      teacher: (l === 'ar' ? s.teacherNameAr || s.teacherName : s.teacherName || s.teacherNameAr) || (l === 'ar' ? 'معلم اللغة الإنجليزية' : 'English teacher'),
      strength: best ? skill(best.skillId) : (l === 'ar' ? 'اللغة الإنجليزية' : 'English'),
      weakness: worst ? skill(worst.skillId) : (l === 'ar' ? 'اللغة الإنجليزية' : 'English'),
      overall: overall ? `${Math.round(overall.pct)}%` : '—',
      absences: String(att.filter((r) => r.status === 'A').length),
      lates: String(att.filter((r) => r.status === 'L').length),
      positives: String(notes.filter((n) => n.tone === 'positive').length),
      concerns: String(notes.filter((n) => n.tone === 'concern').length),
      date: niceDate(todayISO(), l, true),
    };
  };

  const generated = useMemo(() => {
    const body = (id: number | null, l: Lang) => { const tpl = templates.find((x) => x.id === id); return tpl ? fillTemplate(tpl.body, valuesFor(l)) : ''; };
    if (mode === 'en') return body(tplEn, 'en');
    if (mode === 'ar') return body(tplAr, 'ar');
    return `${body(tplAr, 'ar')}\n\n— — —\n\n${body(tplEn, 'en')}`;
  }, [mode, tplEn, tplAr, templates, student, cls, analysis, notes, att, s.teacherName, s.teacherNameAr]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!edited) setText(generated); }, [generated, edited]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast(t('msg.copied')); }
    catch { toast(t('msg.copyFail')); }
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* closed */ } }
    else copy();
  };
  // Keep the template choice in sync across languages by position (Positive ↔ تحديث إيجابي …).
  const pickEn = (id: number) => { setTplEn(id); const i = en.findIndex((x) => x.id === id); if (ar[i]) setTplAr(ar[i].id!); setEdited(false); };
  const pickAr = (id: number) => { setTplAr(id); const i = ar.findIndex((x) => x.id === id); if (en[i]) setTplEn(en[i].id!); setEdited(false); };

  if (!student || !cls) return null;
  return (
    <>
      <Header back title={t('msg.title')} subtitle={student.name} actions={<Link className="btn-icon" to="/settings/templates" aria-label={t('msg.templates')}><Icon name="pencil" className="h-5 w-5" /></Link>} />
      <Page>
        <Segmented<Mode> value={mode} onChange={(m) => { setMode(m); setEdited(false); }} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }, { value: 'both', label: t('msg.both') }]} />
        <div className="my-3 grid gap-2">
          {mode !== 'ar' && (
            <select className="input" value={tplEn ?? ''} onChange={(e) => pickEn(Number(e.target.value))} aria-label="Template (English)">
              {en.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          )}
          {mode !== 'en' && (
            <select className="input" dir="rtl" value={tplAr ?? ''} onChange={(e) => pickAr(Number(e.target.value))} aria-label="Template (Arabic)">
              {ar.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          )}
        </div>
        <textarea className="input auto-dir min-h-[320px] leading-relaxed" dir={mode === 'ar' ? 'rtl' : mode === 'en' ? 'ltr' : 'auto'}
          value={text} onChange={(e) => { setText(e.target.value); setEdited(true); }} />
        {edited && <button className="mt-2 text-sm text-brand-700 underline" onClick={() => setEdited(false)}>{t('msg.regenerate')}</button>}
        {!s.teacherName && !s.teacherNameAr && <p className="mt-2 text-xs text-amber-700">{t('msg.setName')}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className="btn-soft" onClick={copy}><Icon name="note" className="h-5 w-5" />{t('msg.copy')}</button>
          <button className="btn-primary" onClick={share}><Icon name="upload" className="h-5 w-5" />{t('msg.share')}</button>
        </div>
        {student.parentPhone && <p className="mt-3 text-center text-sm text-slate-500">{t('student.parentPhone')}: <a className="text-brand-700 underline" dir="ltr" href={`tel:${student.parentPhone}`}>{student.parentPhone}</a></p>}
      </Page>
    </>
  );
}
