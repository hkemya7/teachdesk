import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Rubric, RubricCriterion, RubricScore } from '../../db/types';
import { displayName } from '../../db/repo';
import { Avatar, Badge, Empty, Fab, Field, Header, Page, Sheet, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { niceDate, todayISO } from '../../utils/dates';
import { termIdFor } from '../../db/terms';
import { rubricMax, rubricTotal } from '../../assess/assess';

/** One shared empty list, so memoized values do not recalculate on every render. */
const NONE: never[] = [];

// ── Library ──

/** All rubrics (shared by every class). */
export function RubricsLibrary() {
  const { t } = useT();
  const nav = useNavigate();
  const rubrics = useLiveQuery(() => db.rubrics.toArray(), []);
  const create = async () => {
    const skill = (await db.skills.orderBy('order').last())?.id ?? 0;
    const id = await db.rubrics.add({
      name: t('rubric.newName'),
      criteria: [{ id: `c${Date.now()}`, name: t('rubric.criterion'), skillId: skill, levels: [4, 3, 2, 1].map((score) => ({ score, descriptor: '' })) }],
    });
    nav(`/rubrics/${id}`);
  };
  return (
    <>
      <Header back title={t('rubric.library')} actions={<button className="btn-icon" onClick={create} aria-label={t('rubric.new')}><Icon name="plus" /></button>} />
      <Page>
        <TipCard id="rubrics" title={t('tips.rubrics.title')}>{t('tips.rubrics.body')}</TipCard>
        {rubrics && rubrics.length === 0 && <Empty icon="table" action={<button className="btn-primary" onClick={create}>{t('rubric.new')}</button>}>{t('rubric.empty')}</Empty>}
        {rubrics && rubrics.length > 0 && (
          <div className="list">
            {rubrics.map((r) => (
              <Link key={r.id} to={`/rubrics/${r.id}`} className="row">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-lg dark:bg-violet-950">📐</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="text-xs text-slate-500">{t('rubric.summary', { c: r.criteria.length, m: rubricMax(r) })}</span>
                </span>
                <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
              </Link>
            ))}
          </div>
        )}
      </Page>
      <Fab onClick={create} label={t('rubric.new')} />
    </>
  );
}

/** Edit a rubric: name, level scores (shared by all criteria), criteria with a skill and a descriptor per level. */
export function RubricEditor() {
  const { rubricId } = useParams();
  const id = Number(rubricId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const saved = useLiveQuery(() => db.rubrics.get(id).then((r) => r ?? null), [id]);
  const skills = useLiveQuery(() => db.skills.orderBy('order').filter((s) => !s.archived).toArray(), []) ?? [];
  const used = useLiveQuery(() => db.rubricScores.where('rubricId').equals(id).count(), [id]) ?? 0;
  const [r, setR] = useState<Rubric | null>(null);
  useEffect(() => { if (saved && !r) setR(saved); }, [saved, r]);
  if (saved === undefined || !r) return saved === null ? <Page><Empty>404</Empty></Page> : null;

  const scores = r.criteria[0]?.levels.map((l) => l.score) ?? [4, 3, 2, 1];
  const setCrit = (i: number, patch: Partial<RubricCriterion>) => setR({ ...r, criteria: r.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setScores = (next: number[]) => setR({ ...r, criteria: r.criteria.map((c) => ({ ...c, levels: next.map((score, k) => ({ score, descriptor: c.levels[k]?.descriptor ?? '' })) })) });
  const save = async () => { await db.rubrics.put(r); toast(t('rubric.saved')); nav(-1); };
  const remove = async () => {
    if (used && !confirm(t('rubric.deleteUsed', { n: used }))) return;
    if (!used && !confirm(t('rubric.deleteConfirm'))) return;
    await db.transaction('rw', db.rubrics, db.rubricScores, async () => { await db.rubricScores.where('rubricId').equals(id).delete(); await db.rubrics.delete(id); });
    nav('/rubrics');
  };

  return (
    <>
      <Header back title={r.name} subtitle={t('rubric.summary', { c: r.criteria.length, m: rubricMax(r) })}
        actions={<button className="btn-icon text-rose-600" onClick={remove} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>} />
      <Page className="!max-w-5xl">
        <Field label={t('rubric.name')}><input className="input font-semibold" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></Field>
        <div className="mb-4">
          <span className="label">{t('rubric.levels')}</span>
          <div className="flex flex-wrap items-center gap-2">
            {scores.map((sc, k) => (
              <input key={k} className="input !w-16 text-center" type="number" inputMode="decimal" value={sc} aria-label={`${t('rubric.level')} ${k + 1}`}
                onChange={(e) => setScores(scores.map((x, j) => (j === k ? Number(e.target.value) || 0 : x)))} />
            ))}
            <button className="chip-off" onClick={() => setScores([...scores, Math.max(0, (scores[scores.length - 1] ?? 1) - 1)])} disabled={scores.length >= 6}>+ {t('rubric.level')}</button>
            <button className="chip-off" onClick={() => setScores(scores.slice(0, -1))} disabled={scores.length <= 2}>− {t('rubric.level')}</button>
          </div>
        </div>
        <div className="space-y-3">
          {r.criteria.map((c, i) => (
            <div key={c.id} className="card">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <input className="input min-w-[160px] flex-1 font-semibold" dir="auto" value={c.name} onChange={(e) => setCrit(i, { name: e.target.value })} aria-label={t('rubric.criterion')} />
                <select className="input !w-auto" value={c.skillId} onChange={(e) => setCrit(i, { skillId: Number(e.target.value) })} aria-label={t('words.skill')}>
                  {skills.map((s) => <option key={s.id} value={s.id}>{skillLabel(s, lang)}</option>)}
                </select>
                <button className="btn-icon text-rose-600" onClick={() => setR({ ...r, criteria: r.criteria.filter((_, j) => j !== i) })} disabled={r.criteria.length <= 1} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {c.levels.map((l, k) => (
                  <label key={k} className="block">
                    <span className="text-xs font-semibold text-slate-500">{l.score}</span>
                    <textarea className="input min-h-[60px] text-sm" dir="auto" value={l.descriptor} placeholder={t('rubric.descriptor')}
                      onChange={(e) => setCrit(i, { levels: c.levels.map((x, j) => (j === k ? { ...x, descriptor: e.target.value } : x)) })} />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button className="btn-soft mt-3 w-full" onClick={() => setR({ ...r, criteria: [...r.criteria, { id: `c${Date.now()}`, name: t('rubric.criterion'), skillId: r.criteria[r.criteria.length - 1]?.skillId ?? skills[0]?.id ?? 0, levels: scores.map((score) => ({ score, descriptor: '' })) }] })}>
          <Icon name="plus" className="h-5 w-5" />{t('rubric.addCriterion')}
        </button>
        <button className="btn-primary mt-4 w-full" onClick={save} disabled={!r.name.trim()}>{t('common.save')}</button>
      </Page>
    </>
  );
}

// ── Class: assessments and scoring ──

interface Assessment { rubric: Rubric; title: string; date: string; scored: number; avg: number | null }

/** A class's rubric assessments (e.g. "Paragraph writing · Writing 1"), and starting a new one. */
export function ClassRubrics() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const rubrics = useLiveQuery(() => db.rubrics.toArray(), []) ?? NONE;
  const scores = useLiveQuery(() => db.rubricScores.where('classId').equals(cid).toArray(), [cid]) ?? NONE;
  const [open, setOpen] = useState(false);
  const list = useMemo<Assessment[]>(() => {
    const m = new Map<string, Assessment>();
    for (const s of scores) {
      const r = rubrics.find((x) => x.id === s.rubricId);
      if (!r) continue;
      const k = `${r.id}|${s.title ?? ''}`;
      const a = m.get(k) ?? { rubric: r, title: s.title ?? '', date: s.date, scored: 0, avg: null };
      a.scored++;
      a.avg = (a.avg ?? 0) + (rubricTotal(r, s) / Math.max(1, rubricMax(r))) * 100;
      if (s.date > a.date) a.date = s.date;
      m.set(k, a);
    }
    return [...m.values()].map((a) => ({ ...a, avg: a.avg !== null ? Math.round(a.avg / a.scored) : null })).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [scores, rubrics]);
  if (!cls) return null;
  const open1 = (a: { rubric: Rubric; title: string }) => nav(`/classes/${cid}/rubrics/score?rubric=${a.rubric.id}&title=${encodeURIComponent(a.title)}`);

  return (
    <>
      <Header back={`/classes/${cid}`} title={t('rubric.title')} subtitle={cls.name}
        actions={<Link className="btn-icon" to="/rubrics" aria-label={t('rubric.library')}><Icon name="table" className="h-5 w-5" /></Link>} />
      <Page>
        <TipCard id="class-rubrics" title={t('tips.classRubrics.title')}>{t('tips.classRubrics.body')}</TipCard>
        {list.length === 0 && <Empty icon="table" action={<button className="btn-primary" onClick={() => setOpen(true)}><Icon name="plus" className="h-5 w-5" />{t('rubric.newAssessment')}</button>}>{t('rubric.noAssessments')}</Empty>}
        {list.length > 0 && (
          <div className="list">
            {list.map((a) => (
              <button key={`${a.rubric.id}|${a.title}`} className="row" onClick={() => open1(a)}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-lg dark:bg-violet-950">📐</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{a.title || a.rubric.name}</span>
                  <span className="text-xs text-slate-500">{a.rubric.name} · {niceDate(a.date, lang)} · {t('rubric.scoredN', { n: a.scored })}</span>
                </span>
                {a.avg !== null && <Badge color={a.avg >= 70 ? 'green' : 'red'}>{a.avg}%</Badge>}
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">{t('rubric.linkHint')}</p>
      </Page>
      <Fab onClick={() => setOpen(true)} label={t('rubric.newAssessment')} />
      <NewAssessment open={open} onClose={() => setOpen(false)} rubrics={rubrics} onStart={(r, title) => { setOpen(false); open1({ rubric: r, title }); }} />
    </>
  );
}

function NewAssessment({ open, onClose, rubrics, onStart }: { open: boolean; onClose: () => void; rubrics: Rubric[]; onStart: (r: Rubric, title: string) => void }) {
  const { t } = useT();
  const [rid, setRid] = useState<number | null>(null);
  const [title, setTitle] = useState('Writing 1');
  const r = rubrics.find((x) => x.id === rid) ?? rubrics[0];
  return (
    <Sheet open={open} onClose={onClose} title={t('rubric.newAssessment')}
      footer={<button className="btn-primary flex-1" onClick={() => r && onStart(r, title.trim())} disabled={!r || !title.trim()}>{t('rubric.startScoring')}</button>}>
      {rubrics.length === 0 ? <p className="text-sm text-slate-500">{t('rubric.empty')} <Link className="text-brand-700 underline" to="/rubrics">{t('rubric.library')}</Link></p> : (
        <>
          <Field label={t('rubric.rubric')}>
            <select className="input" value={r?.id ?? ''} onChange={(e) => setRid(Number(e.target.value))}>
              {rubrics.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label={t('rubric.assessmentTitle')} hint={t('rubric.assessmentHint')}><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        </>
      )}
    </Sheet>
  );
}

/** Score students one by one: tap a level for each criterion; saves at once. */
export function RubricScoring() {
  const { classId } = useParams();
  const cid = Number(classId);
  const [params] = useSearchParams();
  const rid = Number(params.get('rubric'));
  const title = params.get('title') ?? '';
  const { t, lang } = useT();
  const rubric = useLiveQuery(() => db.rubrics.get(rid), [rid]);
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('name'), [cid]) ?? [];
  const scores = useLiveQuery(() => db.rubricScores.where('rubricId').equals(rid).filter((s) => s.classId === cid && (s.title ?? '') === title).toArray(), [rid, cid, title]) ?? [];
  const [idx, setIdx] = useState(0);
  if (!rubric) return null;
  const st = students[Math.min(idx, students.length - 1)];
  const mine = st ? scores.find((s) => s.studentId === st.id) : undefined;
  const max = rubricMax(rubric);

  const setLevel = async (criterionId: string, level: number) => {
    if (!st) return;
    const levels = { ...(mine?.levels ?? {}), [criterionId]: mine?.levels[criterionId] === level ? undefined : level };
    Object.keys(levels).forEach((k) => levels[k] === undefined && delete levels[k]);
    const row: RubricScore = { ...(mine ?? { rubricId: rid, studentId: st.id!, classId: cid, date: todayISO(), termId: await termIdFor(todayISO()), comments: {} }), title, levels: levels as Record<string, number> };
    if (mine?.id) await db.rubricScores.put({ ...row, id: mine.id });
    else await db.rubricScores.add(row);
  };
  const setComment = async (text: string) => {
    if (!st) return;
    if (mine?.id) await db.rubricScores.update(mine.id, { comments: { ...mine.comments, all: text } });
    else await db.rubricScores.add({ rubricId: rid, studentId: st.id!, classId: cid, date: todayISO(), title, levels: {}, comments: { all: text } });
  };
  const done = new Set(scores.filter((s) => rubric.criteria.every((c) => s.levels[c.id] !== undefined)).map((s) => s.studentId));

  return (
    <>
      <Header back={`/classes/${cid}/rubrics`} title={title || rubric.name} subtitle={`${rubric.name} · ${t('rubric.doneN', { n: done.size, m: students.length })}`} />
      <Page>
        {!st ? <Empty icon="users">{t('student.empty')}</Empty> : (
          <>
            <div className="no-scrollbar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
              {students.map((s, i) => (
                <button key={s.id} onClick={() => setIdx(i)} className={`${i === idx ? 'chip-on' : 'chip-off'} ${done.has(s.id!) && i !== idx ? '!border-emerald-300 !text-emerald-700 dark:!text-emerald-300' : ''}`}>
                  {done.has(s.id!) && '✓ '}<span className="auto-dir">{displayName(s, lang).split(' ')[0]}</span>
                </button>
              ))}
            </div>
            <div className="card mb-3 flex items-center gap-3">
              <Avatar name={st.name} size="lg" />
              <div className="min-w-0 flex-1"><p className="auto-dir truncate text-lg font-bold">{displayName(st, lang)}</p><p className="text-sm text-slate-500">{idx + 1} / {students.length}</p></div>
              <div className="text-end"><p className="text-3xl font-bold tabular-nums">{mine ? rubricTotal(rubric, mine) : 0}<span className="text-base text-slate-500">/{max}</span></p></div>
            </div>
            <div className="space-y-3">
              {rubric.criteria.map((c) => (
                <div key={c.id} className="card">
                  <p className="auto-dir mb-2 font-semibold">{c.name}</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {c.levels.map((l) => {
                      const on = mine?.levels[c.id] === l.score;
                      return (
                        <button key={l.score} onClick={() => setLevel(c.id, l.score)}
                          className={`rounded-2xl border p-2 text-start transition active:scale-[0.98] ${on ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-950' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'}`}>
                          <span className="block text-xl font-bold tabular-nums">{l.score}</span>
                          {l.descriptor && <span className="auto-dir block text-xs leading-snug text-slate-500">{l.descriptor}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <textarea className="input mt-3 min-h-[64px]" dir="auto" placeholder={t('rubric.comment')} defaultValue={mine?.comments?.all ?? ''} key={`${st.id}-${mine?.id ?? 'new'}`} onBlur={(e) => { if (e.target.value !== (mine?.comments?.all ?? '')) void setComment(e.target.value); }} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="btn-soft" onClick={() => setIdx(Math.max(0, idx - 1))} disabled={idx === 0}><Icon name="back" className="h-5 w-5 rtl:rotate-180" />{t('rubric.prev')}</button>
              <button className="btn-primary" onClick={() => setIdx(Math.min(students.length - 1, idx + 1))} disabled={idx >= students.length - 1}>{t('rubric.next')}<Icon name="chevron" className="h-5 w-5 rtl:rotate-180" /></button>
            </div>
          </>
        )}
      </Page>
    </>
  );
}
