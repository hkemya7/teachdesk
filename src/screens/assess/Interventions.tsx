import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Intervention, InterventionStatus } from '../../db/types';
import { useSettings } from '../../db/settings';
import { displayName } from '../../db/repo';
import { Badge, Empty, Field, Header, Page, Sheet, TipCard, toast, type BadgeColor } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { addDaysISO, niceDate, todayISO } from '../../utils/dates';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { GROUPS, type GroupKey } from '../../grades/gradebook';
import { useGradebookQuarters } from '../analysis/GradebookAnalysis';
import { planProgress } from '../../assess/assess';
import { mergeList } from '../../io/trackerImport';

/**
 * How a plan's progress is measured: "skill:3" = test skill + class activities (games, answers, exit
 * tickets); "part:hw" etc. = a part of the latest gradebook quarter; "analysis" / "total" likewise.
 */
export function usePlanMeasure(classId: number) {
  const analysis = useClassAnalysis(classId, 'both');
  const { gb, quarters } = useGradebookQuarters(classId);
  const q = quarters?.length ? quarters[quarters.length - 1] : undefined;
  const ready = !!analysis && !!gb;
  const measure = useCallback((source: string, studentId: number): number | null => {
    if (source.startsWith('skill:')) {
      const id = Number(source.slice(6));
      return analysis?.byStudent.get(studentId)?.find((x) => x.skillId === id)?.pct ?? null;
    }
    const g = q ? gb?.byQuarter.get(q)?.get(studentId) : undefined;
    if (!g) return null;
    if (source === 'analysis') return g.analysisPct;
    if (source === 'total') return g.total;
    const key = source.slice(5) as GroupKey;
    const v = g.groups[key];
    const max = GROUPS.find((x) => x.key === key)?.max;
    return v === undefined || !max ? null : Math.round((v / max) * 1000) / 10;
  }, [analysis, gb, q]);
  return { measure, ready, skills: analysis?.data.skills ?? [] };
}

/** Name of what a plan works on, e.g. "Vocabulary" or "Homework". */
export function useSourceLabel() {
  const { lang } = useT();
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];
  return (source: string | undefined, skillId?: number) => {
    if (!source || source.startsWith('skill:')) return skillLabel(skills.find((s) => s.id === (source ? Number(source.slice(6)) : skillId)), lang);
    if (source === 'analysis') return lang === 'ar' ? 'الاختبارات القصيرة والاختبارات' : 'Quizzes and tests';
    if (source === 'total') return lang === 'ar' ? 'الدرجة الكلية' : 'Overall mark';
    const g = GROUPS.find((x) => x.key === source.slice(5));
    return g ? (lang === 'ar' ? g.labelAr : g.label) : source;
  };
}

/** Create an intervention plan for a group of students (from Smart Groups or the gradebook's need-support lists). */
export function InterventionEditor({ open, onClose, classId, source, skillId, studentIds }: {
  open: boolean; onClose: () => void; classId: number; source: string; skillId?: number; studentIds: number[];
}) {
  const { t } = useT();
  const nav = useNavigate();
  const { developingMin } = useSettings();
  const { measure } = usePlanMeasure(classId);
  const label = useSourceLabel();
  const sid = skillId ?? (source.startsWith('skill:') ? Number(source.slice(6)) : undefined);
  const strategies = useLiveQuery(() => (sid ? db.strategies.where('skillId').equals(sid).toArray() : []), [sid]) ?? [];
  const students = useLiveQuery(() => db.students.where('classId').equals(classId).toArray(), [classId]) ?? [];
  const [picked, setPicked] = useState<number[]>([]);
  const [review, setReview] = useState(addDaysISO(14));
  const [goal, setGoal] = useState('');
  const [chosen, setChosen] = useState<number[]>([]);
  useEffect(() => {
    if (!open) return;
    setPicked(studentIds);
    setReview(addDaysISO(14));
    setGoal(t('plan.goalDefault', { area: label(source, sid), p: developingMin, d: niceDate(addDaysISO(14), 'en') }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && !chosen.length && strategies.length) setChosen(strategies.slice(0, 2).map((s) => s.id!)); }, [open, strategies.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const baseline: Record<number, number> = {};
    picked.forEach((id) => { const v = measure(source, id); if (v !== null) baseline[id] = Math.round(v); });
    const id = await db.interventions.add({
      status: 'active', classId, skillId: sid ?? 0, source, studentIds: picked, smartGoal: goal.trim(), strategyIds: chosen,
      startDate: todayISO(), reviewDate: review, baseline, goalPct: developingMin, groupLabel: label(source, sid),
    });
    toast(t('plan.created'));
    onClose();
    nav(`/classes/${classId}/interventions/${id}`);
  };

  return (
    <Sheet open={open} onClose={onClose} title={`${t('plan.new')} · ${label(source, sid)}`}
      footer={<button className="btn-primary flex-1" onClick={save} disabled={!picked.length || !goal.trim()}>{t('plan.create')}</button>}>
      <p className="label">{t('plan.students')}</p>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {students.filter((s) => studentIds.includes(s.id!) || picked.includes(s.id!)).map((s) => (
          <button key={s.id} className={picked.includes(s.id!) ? 'chip-on' : 'chip-off'} onClick={() => setPicked(picked.includes(s.id!) ? picked.filter((x) => x !== s.id) : [...picked, s.id!])}>
            <span className="auto-dir">{s.name.split(' ').slice(0, 2).join(' ')}</span>
            {measure(source, s.id!) !== null && <span className="text-xs opacity-75">{Math.round(measure(source, s.id!)!)}%</span>}
          </button>
        ))}
      </div>
      <Field label={t('plan.goal')}><textarea className="input min-h-[70px]" dir="auto" value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
      <Field label={t('plan.reviewDate')}><input className="input" type="date" value={review} onChange={(e) => setReview(e.target.value)} /></Field>
      {strategies.length > 0 && (
        <>
          <p className="label">{t('plan.strategies')}</p>
          <div className="space-y-1.5">
            {strategies.map((s) => (
              <label key={s.id} className="flex items-start gap-2 rounded-xl border border-slate-200 p-2 text-sm dark:border-slate-800">
                <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-700" checked={chosen.includes(s.id!)} onChange={() => setChosen(chosen.includes(s.id!) ? chosen.filter((x) => x !== s.id) : [...chosen, s.id!])} />
                <span><span className="font-semibold">{s.title}</span><span className="block text-xs text-slate-500">{s.steps}</span></span>
              </label>
            ))}
          </div>
        </>
      )}
      <p className="mt-3 text-xs text-slate-500">{t('plan.baselineHint')}</p>
    </Sheet>
  );
}

const STATUS_COLOR: Record<InterventionStatus, BadgeColor> = { active: 'blue', achieved: 'green', extended: 'amber', closed: 'gray' };

/** A class's intervention plans: reviews due first, then active, then finished. */
export function InterventionsScreen() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const label = useSourceLabel();
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const plans = useLiveQuery(() => db.interventions.where('classId').equals(cid).toArray(), [cid]);
  const today = todayISO();
  if (!cls) return null;
  const rank = (p: Intervention) => (p.status === 'active' || p.status === 'extended' ? (p.reviewDate <= today ? 0 : 1) : 2);
  const sorted = [...(plans ?? [])].sort((a, b) => rank(a) - rank(b) || (a.reviewDate < b.reviewDate ? -1 : 1));
  return (
    <>
      <Header back={`/classes/${cid}`} title={t('plan.title')} subtitle={cls.name} />
      <Page>
        <TipCard id="interventions" title={t('tips.plans.title')}>{t('tips.plans.body')}</TipCard>
        {plans && plans.length === 0 && <Empty icon="users" action={<Link className="btn-primary" to={`/analysis?class=${cid}&tab=groups`}><Icon name="chart" className="h-5 w-5" />{t('plan.fromGroups')}</Link>}>{t('plan.empty')}</Empty>}
        {sorted.length > 0 && (
          <div className="list">
            {sorted.map((p) => {
              const due = rank(p) === 0;
              return (
                <Link key={p.id} to={`/classes/${cid}/interventions/${p.id}`} className="row">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-lg ${due ? 'bg-amber-100 dark:bg-amber-950' : 'bg-brand-50 dark:bg-brand-950'}`}>🎯</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{label(p.source, p.skillId)} · {t('plan.studentsN', { n: p.studentIds.length })}</span>
                    <span className="auto-dir block truncate text-xs text-slate-500">{p.smartGoal}</span>
                  </span>
                  {due ? <Badge color="amber">{t('plan.reviewDue')}</Badge> : <span className="text-end text-xs text-slate-500">{niceDate(p.reviewDate, lang)}<br /><Badge color={STATUS_COLOR[p.status]}>{t(`plan.status.${p.status}`)}</Badge></span>}
                </Link>
              );
            })}
          </div>
        )}
      </Page>
    </>
  );
}

/** One plan: goal, before → now per student, strategies, check-ins, re-checks and the review decision. */
export function InterventionDetail() {
  const { classId, planId } = useParams();
  const cid = Number(classId), pid = Number(planId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const { developingMin } = useSettings();
  const plan = useLiveQuery(() => db.interventions.get(pid).then((x) => x ?? null), [pid]);
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).toArray(), [cid]) ?? [];
  const strategies = useLiveQuery(async () => (plan ? (await db.strategies.bulkGet(plan.strategyIds)).filter(Boolean) : []), [plan?.strategyIds.join(',')]) ?? [];
  const checkIns = useLiveQuery(() => db.checkIns.where('interventionId').equals(pid).reverse().sortBy('date'), [pid]) ?? [];
  const tickets = useLiveQuery(() => db.exitTickets.where('classId').equals(cid).filter((x) => x.interventionId === pid).toArray(), [cid, pid]) ?? [];
  const { measure } = usePlanMeasure(cid);
  const label = useSourceLabel();
  const [note, setNote] = useState('');
  const [mini, setMini] = useState('');
  if (plan === undefined) return null;
  if (plan === null) return <Page><Empty>404</Empty></Page>;

  const source = plan.source ?? `skill:${plan.skillId}`;
  const rows = planProgress(plan, (id) => measure(source, id), developingMin);
  const met = rows.filter((r) => r.met).length;
  const name = (id: number) => { const s = students.find((x) => x.id === id); return s ? displayName(s, lang) : '—'; };
  const setStatus = async (status: InterventionStatus) => {
    await db.interventions.update(pid, status === 'extended' ? { status: 'active', reviewDate: addDaysISO(14) } : { status });
    toast(t(status === 'extended' ? 'plan.extendedMsg' : 'plan.savedMsg'));
  };
  const addCheckIn = async () => {
    if (!note.trim()) return;
    const n = Number(mini);
    await db.checkIns.add({ interventionId: pid, date: todayISO(), note: note.trim(), ...(mini.trim() && !Number.isNaN(n) ? { miniScore: n } : {}) });
    setNote(''); setMini('');
  };
  /** Copy the plan into the Tracker 70% (action plan + a progress line) for each student. */
  const toTracker = async () => {
    for (const id of plan.studentIds) {
      const prev = await db.tracker.get([cid, id]);
      const line = `${niceDate(todayISO(), 'en')}: ${plan.smartGoal}`;
      await db.tracker.put({
        classId: cid, studentId: id, cases: prev?.cases ?? [], reasons: prev?.reasons ?? [], comments: prev?.comments ?? '',
        actions: mergeList(prev?.actions ?? [], strategies.map((s) => s!.title)),
        progress: prev?.progress ? `${prev.progress}\n${line}` : line,
      });
    }
    toast(t('plan.trackerDone', { n: plan.studentIds.length }));
  };
  const remove = async () => {
    if (!confirm(t('plan.deleteConfirm'))) return;
    await db.transaction('rw', db.interventions, db.checkIns, async () => { await db.checkIns.where('interventionId').equals(pid).delete(); await db.interventions.delete(pid); });
    nav(`/classes/${cid}/interventions`);
  };
  const due = plan.status === 'active' && plan.reviewDate <= todayISO();

  return (
    <>
      <Header back={`/classes/${cid}/interventions`} title={`${label(source, plan.skillId)} · ${t('plan.studentsN', { n: plan.studentIds.length })}`}
        subtitle={`${t('plan.reviewOn', { d: niceDate(plan.reviewDate, lang) })} · ${t(`plan.status.${plan.status}`)}`}
        actions={<button className="btn-icon text-rose-600" onClick={remove} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>} />
      <Page>
        {due && <p className="mb-3 rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">{t('plan.dueBanner')}</p>}
        <div className="card mb-4">
          <p className="text-xs font-semibold uppercase text-slate-500">{t('plan.goal')}</p>
          <p className="auto-dir mt-1">{plan.smartGoal}</p>
          <p className="mt-2 text-xs text-slate-500">{t('plan.started', { d: niceDate(plan.startDate, lang) })}</p>
        </div>

        <p className="section-title">{t('plan.progress')} <Badge color={met === rows.length ? 'green' : 'amber'}>{t('plan.metN', { n: met, m: rows.length })}</Badge></p>
        <div className="list">
          {rows.map((r) => (
            <Link key={r.studentId} to={`/classes/${cid}/students/${r.studentId}`} className="row">
              <span className="auto-dir min-w-0 flex-1 truncate font-medium">{name(r.studentId)}</span>
              <span className="text-sm tabular-nums text-slate-500">{r.before !== null ? `${r.before}%` : '—'} → <b className="text-slate-900 dark:text-white">{r.now !== null ? `${Math.round(r.now)}%` : '—'}</b></span>
              {r.change !== null && <Badge color={r.change > 0 ? 'green' : r.change < 0 ? 'red' : 'gray'}>{r.change > 0 ? '+' : ''}{r.change}</Badge>}
              {r.met && <span title={t('plan.met')}>✅</span>}
            </Link>
          ))}
        </div>
        <p className="mt-1 px-1 text-xs text-slate-500">{t('plan.progressHint', { p: plan.goalPct ?? developingMin })}</p>

        {strategies.length > 0 && (
          <>
            <p className="section-title">{t('plan.strategies')}</p>
            <div className="card space-y-2 text-sm">{strategies.map((s) => <p key={s!.id}><b>{s!.title}</b>: {s!.steps}</p>)}</div>
          </>
        )}

        <p className="section-title">{t('plan.recheck')}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Link className="btn-soft" to={`/classes/${cid}/exit-tickets?intervention=${pid}`}><Icon name="clipboard" className="h-5 w-5" />{t('plan.recheckExit')}</Link>
          <Link className="btn-soft" to={`/classes/${cid}/class-mode?tool=games`}><Icon name="sparkles" className="h-5 w-5" />{t('plan.recheckGame')}</Link>
          <button className="btn-soft" onClick={toTracker}><Icon name="table" className="h-5 w-5" />{t('plan.toTracker')}</button>
        </div>
        {tickets.length > 0 && <p className="mt-2 text-xs text-slate-500">{t('plan.ticketsN', { n: tickets.length })} {tickets.map((x) => <Link key={x.id} className="me-2 text-brand-700 underline" to={`/classes/${cid}/exit-tickets/${x.id}`}>{niceDate(x.date, lang)}</Link>)}</p>}

        <p className="section-title">{t('plan.checkIns')}</p>
        <div className="card mb-2 flex flex-wrap gap-2">
          <input className="input min-w-[180px] flex-1" dir="auto" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('plan.checkInNote')} />
          <input className="input !w-24" inputMode="decimal" value={mini} onChange={(e) => setMini(e.target.value)} placeholder={t('plan.miniScore')} />
          <button className="btn-primary" onClick={addCheckIn} disabled={!note.trim()}>{t('common.add')}</button>
        </div>
        {checkIns.length > 0 && (
          <div className="list">
            {checkIns.map((c) => (
              <div key={c.id} className="row">
                <span className="w-20 shrink-0 text-xs text-slate-500">{niceDate(c.date, lang)}</span>
                <span className="auto-dir flex-1 text-sm">{c.note}</span>
                {c.miniScore !== undefined && <Badge>{c.miniScore}%</Badge>}
              </div>
            ))}
          </div>
        )}

        <p className="section-title">{t('plan.decision')}</p>
        <div className="grid grid-cols-3 gap-2">
          <button className="btn bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setStatus('achieved')}>{t('plan.achieved')}</button>
          <button className="btn bg-amber-500 text-white hover:bg-amber-600" onClick={() => setStatus('extended')}>{t('plan.extend')}</button>
          <button className="btn-soft" onClick={() => setStatus('closed')}>{t('plan.close')}</button>
        </div>
      </Page>
    </>
  );
}
