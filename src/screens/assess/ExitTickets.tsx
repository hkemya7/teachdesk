import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { ExitQuestion, ExitTicket } from '../../db/types';
import { useSettings } from '../../db/settings';
import { displayName } from '../../db/repo';
import { Badge, Empty, Fab, Field, Header, Page, Sheet, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { niceDate, todayISO } from '../../utils/dates';
import { termIdFor } from '../../db/terms';
import { nextAnswer, questionsFromWords, ticketStats, type Answer } from '../../assess/assess';
import { wordMastery, wordsToReview } from '../../games/mastery';

/** One shared empty list, so memoized values do not recalculate on every render. */
const NONE: never[] = [];

/** Exit tickets of a class: newest first, with the class %. */
export function ExitTicketsScreen() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const tickets = useLiveQuery(() => db.exitTickets.where('classId').equals(cid).reverse().sortBy('date'), [cid]);
  // "Re-check with an exit ticket" from an intervention plan opens the editor straight away.
  const fromPlan = Number(params.get('intervention')) || undefined;
  const [open, setOpen] = useState(!!fromPlan);
  if (!cls) return null;
  return (
    <>
      <Header back={`/classes/${cid}`} title={t('exit.title')} subtitle={cls.name}
        actions={<button className="btn-icon" onClick={() => setOpen(true)} aria-label={t('exit.new')}><Icon name="plus" /></button>} />
      <Page>
        <TipCard id="exit-tickets" title={t('tips.exit.title')}>{t('tips.exit.body')}</TipCard>
        {tickets && tickets.length === 0 && (
          <Empty icon="clipboard" action={<button className="btn-primary" onClick={() => setOpen(true)}><Icon name="plus" className="h-5 w-5" />{t('exit.new')}</button>}>{t('exit.empty')}</Empty>
        )}
        {tickets && tickets.length > 0 && (
          <div className="list">
            {tickets.map((x) => {
              const st = ticketStats(x);
              return (
                <Link key={x.id} to={`/classes/${cid}/exit-tickets/${x.id}`} className="row">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-lg dark:bg-sky-950">🎟️</span>
                  <span className="min-w-0 flex-1">
                    <span className="auto-dir block truncate font-semibold">{x.objective || t('exit.title')}</span>
                    <span className="text-xs text-slate-500">{niceDate(x.date, lang)} · {t('exit.qN', { n: x.questions.length })} · {t('exit.markedN', { n: st.marked })}</span>
                  </span>
                  {st.classPct !== null && <Badge color={st.classPct >= 70 ? 'green' : 'red'}>{st.classPct}%</Badge>}
                </Link>
              );
            })}
          </div>
        )}
      </Page>
      <Fab onClick={() => setOpen(true)} label={t('exit.new')} />
      <TicketEditor open={open} onClose={() => setOpen(false)} classId={cid} interventionId={fromPlan} onSaved={(id) => nav(`/classes/${cid}/exit-tickets/${id}`, { replace: true })} />
    </>
  );
}

/** Create or edit an exit ticket: objective, date and 3–5 questions tagged to skills (or from a word set). */
function TicketEditor({ open, onClose, classId, ticket, interventionId, onSaved }: { open: boolean; onClose: () => void; classId: number; ticket?: ExitTicket; interventionId?: number; onSaved?: (id: number) => void }) {
  const { t, lang } = useT();
  const { developingMin } = useSettings();
  const skills = useLiveQuery(() => db.skills.orderBy('order').filter((s) => !s.archived).toArray(), []) ?? [];
  const sets = useLiveQuery(() => db.wordSets.where('classIds').equals(classId).toArray(), [classId]) ?? [];
  const plan = useLiveQuery(() => (interventionId ? db.interventions.get(interventionId) : undefined), [interventionId]);
  const [objective, setObjective] = useState('');
  const [date, setDate] = useState(todayISO());
  const [questions, setQuestions] = useState<ExitQuestion[]>([]);

  useEffect(() => {
    if (!open) return;
    if (ticket) { setObjective(ticket.objective); setDate(ticket.date); setQuestions(ticket.questions); return; }
    const skillId = plan?.skillId ?? skills[0]?.id ?? 0;
    setObjective(''); setDate(todayISO());
    setQuestions([1, 2, 3].map((n) => ({ label: `Question ${n}`, skillId })));
  }, [open, ticket, plan?.skillId, skills.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const fromSet = async (setId: number) => {
    const set = sets.find((x) => x.id === setId);
    const words = await db.words.where('setId').equals(setId).sortBy('order');
    const responses = await db.responses.where('setId').equals(setId).filter((r) => r.classId === classId).toArray();
    const review = wordsToReview(wordMastery(responses), developingMin);
    setQuestions(questionsFromWords(words, review, set?.skillId ?? skills[0]?.id ?? 0));
    if (!objective) setObjective(set?.name ?? '');
  };
  const save = async () => {
    const qs = questions.filter((q) => q.label.trim()).map((q) => ({ ...q, label: q.label.trim() }));
    if (!qs.length) return;
    if (ticket) {
      // Keep answers lined up with the questions that remain.
      await db.exitTickets.update(ticket.id!, { objective: objective.trim(), date, questions: qs, skillId: qs[0].skillId });
      onClose();
      return;
    }
    const id = await db.exitTickets.add({
      classId, date, objective: objective.trim(), questions: qs, skillId: qs[0].skillId, answers: {}, termId: await termIdFor(date),
      ...(interventionId ? { interventionId } : {}),
    });
    onClose();
    onSaved?.(id);
  };

  return (
    <Sheet open={open} onClose={onClose} title={ticket ? t('exit.edit') : t('exit.new')}
      footer={<button className="btn-primary flex-1" onClick={save} disabled={!questions.some((q) => q.label.trim())}>{t('common.save')}</button>}>
      {plan && <p className="mb-3 rounded-xl bg-brand-50 p-2 text-sm text-brand-800 dark:bg-brand-950 dark:text-brand-200">{t('exit.forPlan', { n: plan.studentIds.length })}</p>}
      <Field label={t('exit.objective')}><input className="input" value={objective} onChange={(e) => setObjective(e.target.value)} placeholder={t('exit.objectiveHint')} /></Field>
      <Field label={t('common.date')}><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      {!ticket && sets.length > 0 && (
        <label className="mb-4 block">
          <span className="label">{t('exit.fromSet')}</span>
          <select className="input" value="" onChange={(e) => e.target.value && fromSet(Number(e.target.value))}>
            <option value="">{t('exit.chooseSet')}</option>
            {sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      <p className="label">{t('exit.questions')}</p>
      <div className="space-y-2">
        {questions.map((q, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 p-2 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-6 text-center text-sm font-bold text-slate-400">{i + 1}</span>
              <input className="input flex-1" dir="auto" value={q.label} onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <button className="btn-icon h-9 w-9 text-rose-600" onClick={() => setQuestions(questions.filter((_, j) => j !== i))} disabled={questions.length <= 1} aria-label={t('common.delete')}><Icon name="trash" className="h-4 w-4" /></button>
            </div>
            <select className="input mt-2 text-sm" value={q.skillId} onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? { ...x, skillId: Number(e.target.value) } : x)))}>
              {skills.map((s) => <option key={s.id} value={s.id}>{skillLabel(s, lang)}{s.ccStandard ? ` (${s.ccStandard})` : ''}</option>)}
            </select>
          </div>
        ))}
      </div>
      {questions.length < 5 && <button className="btn-soft mt-2 w-full" onClick={() => setQuestions([...questions, { label: `Question ${questions.length + 1}`, skillId: questions[questions.length - 1]?.skillId ?? skills[0]?.id ?? 0 }])}><Icon name="plus" className="h-5 w-5" />{t('exit.addQuestion')}</button>}
      {ticket && <p className="mt-2 text-xs text-slate-500">{t('exit.editHint')}</p>}
    </Sheet>
  );
}

const SYMBOL: Record<string, string> = { '1': '✓', '0.5': '½', '0': '✗' };
const CELL: Record<string, string> = {
  '1': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  '0.5': 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  '0': 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
};

/** One exit ticket: questions, and a fast result grid (tap: ✓ → ½ → ✗ → empty). Saves every tap. */
export function ExitTicketDetail() {
  const { classId, ticketId } = useParams();
  const cid = Number(classId), tid = Number(ticketId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const ticket = useLiveQuery(() => db.exitTickets.get(tid).then((x) => x ?? null), [tid]);
  const allStudents = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('name'), [cid]) ?? NONE;
  const plan = useLiveQuery(() => (ticket?.interventionId ? db.interventions.get(ticket.interventionId) : undefined), [ticket?.interventionId]);
  const [edit, setEdit] = useState(false);
  const students = useMemo(() => (plan ? allStudents.filter((s) => plan.studentIds.includes(s.id!)) : allStudents), [allStudents, plan]);

  if (ticket === undefined) return null;
  if (ticket === null) return <Page><Empty>404</Empty></Page>;
  const st = ticketStats(ticket);
  const answersOf = (sid: number): Answer[] => ticket.questions.map((_, i) => ticket.answers[sid]?.[i] ?? null);
  const setAnswers = (sid: number, a: Answer[]) => db.exitTickets.update(tid, { answers: { ...ticket.answers, [sid]: a } });
  const tap = (sid: number, qi: number) => { const a = answersOf(sid); a[qi] = nextAnswer(a[qi]); void setAnswers(sid, a); };
  const allCorrect = (sid: number) => setAnswers(sid, ticket.questions.map(() => 1));
  const remove = async () => { if (confirm(t('exit.deleteConfirm'))) { await db.exitTickets.delete(tid); nav(`/classes/${cid}/exit-tickets`); } };

  return (
    <>
      <Header back={`/classes/${cid}/exit-tickets`} title={<span className="auto-dir">{ticket.objective || t('exit.title')}</span>} subtitle={`${niceDate(ticket.date, lang)} · ${st.classPct !== null ? `${st.classPct}%` : t('exit.notMarked')}`}
        actions={<>
          <button className="btn-icon" onClick={() => setEdit(true)} aria-label={t('common.edit')}><Icon name="pencil" className="h-5 w-5" /></button>
          <button className="btn-icon text-rose-600" onClick={remove} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>
        </>} />
      <Page className="!max-w-5xl">
        <ol className="card mb-4 space-y-1.5 text-sm">
          {ticket.questions.map((q, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="w-6 shrink-0 font-bold text-slate-400">Q{i + 1}</span>
              <span className="auto-dir flex-1">{q.label}</span>
              {st.perQuestion[i] !== null && <Badge color={st.perQuestion[i]! >= 70 ? 'green' : 'red'}>{st.perQuestion[i]}%</Badge>}
            </li>
          ))}
        </ol>
        {plan && <p className="mb-2 text-sm text-slate-500">{t('exit.planStudents', { n: students.length })} <Link className="text-brand-700 underline" to={`/classes/${cid}/interventions/${plan.id}`}>{t('plan.open')}</Link></p>}
        <p className="mb-2 text-xs text-slate-500">{t('exit.gridHint')}</p>
        <div className="overflow-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky start-0 top-0 z-20 min-w-[140px] bg-slate-100 px-3 py-2 text-start dark:bg-slate-800">{t('student.name')}</th>
                {ticket.questions.map((_, i) => <th key={i} className="sticky top-0 z-10 min-w-[56px] bg-slate-100 px-1 py-2 text-center dark:bg-slate-800">Q{i + 1}</th>)}
                <th className="sticky top-0 z-10 min-w-[56px] bg-slate-100 px-1 py-2 text-center dark:bg-slate-800">%</th>
                <th className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800" />
              </tr>
            </thead>
            <tbody>
              {students.map((s) => {
                const a = answersOf(s.id!);
                const pct = st.perStudent.get(s.id!);
                return (
                  <tr key={s.id}>
                    <th className="auto-dir sticky start-0 z-10 max-w-[180px] truncate border-t border-slate-100 bg-white px-3 py-1 text-start font-medium dark:border-slate-800 dark:bg-slate-900">{displayName(s, lang)}</th>
                    {a.map((v, qi) => (
                      <td key={qi} className="border-t border-slate-100 p-0.5 dark:border-slate-800">
                        <button onClick={() => tap(s.id!, qi)} aria-label={`${displayName(s, lang)} Q${qi + 1}`}
                          className={`h-11 w-full rounded-lg text-lg font-bold transition active:scale-95 ${v === null ? 'bg-slate-50 text-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-700' : CELL[String(v)]}`}>
                          {v === null ? '·' : SYMBOL[String(v)]}
                        </button>
                      </td>
                    ))}
                    <td className="border-t border-slate-100 px-1 text-center font-semibold tabular-nums dark:border-slate-800">{pct !== undefined ? `${pct}%` : '—'}</td>
                    <td className="border-t border-slate-100 px-1 dark:border-slate-800">
                      <button className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950" onClick={() => allCorrect(s.id!)} title={t('exit.allCorrect')}>✓✓</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {st.marked > 0 && <p className="mt-3 text-center text-sm font-semibold">{t('exit.classPct', { p: st.classPct ?? 0, n: st.marked })}</p>}
      </Page>
      <TicketEditor open={edit} onClose={() => setEdit(false)} classId={cid} ticket={ticket} />
    </>
  );
}

