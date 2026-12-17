import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { OralResponse, Skill, StudentNote } from '../../db/types';
import { useSettings } from '../../db/settings';
import { Badge, Empty, Header, Page, Segmented, toast, useMediaQuery, TipCard } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { studentOral } from '../../games/mastery';
import { InterventionEditor } from '../assess/Interventions';
import { niceDate } from '../../utils/dates';
import { deleteStudent, displayName } from '../../db/repo';
import { addQuickTagNote, tagLabel } from '../../db/notes';
import { NoteEditor } from './NoteEditor';
import { StudentEditor } from './StudentEditor';
import { IncidentEditor } from '../incidents/IncidentEditor';
import { TodoEditor } from '../todo/TodoEditor';
import { StudentSkills } from './StudentSkills';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { studentOverall, testStats } from '../../analysis/engine';
import { useExcelExport } from '../../io/useExcelExport';
import { AiCard } from '../../ai/AiCard';
import { anonymizeStudent } from '../../ai/anonymize';

type Filter = 'all' | 'academic' | 'behavior';

/** One entry on the student's timeline (notes, incidents, tasks — later: marks, rubrics, exit tickets…). */
interface TimelineItem { key: string; date: string; icon: IconName; color: string; title: string; detail?: string; badge?: string; onClick?: () => void; kind: Filter }

export function StudentProfile() {
  const { classId, studentId } = useParams();
  const sid = Number(studentId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const wide = useMediaQuery('(min-width: 768px)');
  const { quickTags } = useSettings();
  const [filter, setFilter] = useState<Filter>('all');
  const [noteEdit, setNoteEdit] = useState<{ open: boolean; n?: StudentNote }>({ open: false });
  const [studentEdit, setStudentEdit] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [todoOpen, setTodoOpen] = useState(false);
  const [planSkill, setPlanSkill] = useState<number | null>(null);
  const tickets = useLiveQuery(() => db.exitTickets.where('classId').equals(Number(classId)).toArray(), [classId]) ?? [];
  const rubricScores = useLiveQuery(() => db.rubricScores.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const rubrics = useLiveQuery(() => db.rubrics.toArray(), []) ?? [];

  const student = useLiveQuery(() => db.students.get(sid).then((s) => s ?? null), [sid]);
  const cls = useLiveQuery(() => db.classes.get(Number(classId)), [classId]);
  const notes = useLiveQuery(() => db.notes.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const incidents = useLiveQuery(() => db.incidents.where('studentIds').equals(sid).toArray(), [sid]) ?? [];
  const todos = useLiveQuery(() => db.todos.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const attendance = useLiveQuery(() => db.attendance.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const responses = useLiveQuery(() => db.responses.where('studentId').equals(sid).toArray(), [sid]) ?? [];
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];
  const absences = attendance.filter((a) => a.status === 'A').length;
  const analysis = useClassAnalysis(Number(classId));
  const exportToExcel = useExcelExport();

  if (student === undefined || !cls) return null;
  if (student === null) return <Page><Empty>404</Empty></Page>;

  const skillScores = analysis?.byStudent.get(sid) ?? [];
  const pos = notes.filter((n) => n.kind === 'behavior' && n.tone === 'positive').length;
  const con = notes.filter((n) => n.kind === 'behavior' && n.tone === 'concern').length;
  const openInc = incidents.filter((i) => i.status === 'open').length;

  // Build the timeline, newest first.
  const items: TimelineItem[] = [
    ...notes.map((n): TimelineItem => ({
      key: `n${n.id}`, date: n.date, kind: n.kind, icon: n.kind === 'academic' ? 'note' : 'star',
      color: n.tone === 'positive' ? 'text-emerald-600' : n.tone === 'concern' ? 'text-rose-600' : 'text-slate-500',
      title: n.text, badge: n.kind === 'academic' ? t('note.academic') : t('note.behavior'),
      onClick: () => setNoteEdit({ open: true, n }),
    })),
    ...incidents.map((i): TimelineItem => ({
      key: `i${i.id}`, date: i.date, kind: 'behavior', icon: 'flag', color: i.status === 'open' ? 'text-amber-600' : 'text-slate-400',
      title: i.description, detail: i.actionTaken, badge: `${t('incident.title')} · ${i.status === 'open' ? t('incident.open') : t('incident.closed')}`,
      onClick: () => nav('/incidents'),
    })),
    // Test results (summative)
    ...(analysis?.data.tests ?? []).flatMap((test): TimelineItem[] => {
      const st = testStats(test, analysis!.data.questions, analysis!.data.marks, [student]);
      const r = st.results[0];
      return r ? [{
        key: `x${test.id}`, date: test.date, kind: 'academic', icon: 'chart', color: 'text-brand-700',
        title: `${test.title}: ${r.total} / ${st.maxTotal} (${r.pct}%)`, badge: t('classes.tests'),
        onClick: () => nav(`/classes/${classId}/tests/${test.id}`),
      }] : [];
    }),
    // Absences and late arrivals (present days are not listed).
    ...attendance.filter((a) => a.status !== 'P').map((a): TimelineItem => ({
      key: `a${a.date}`, date: a.date, kind: 'behavior', icon: 'calendar', color: a.status === 'A' ? 'text-rose-600' : 'text-amber-600',
      title: a.status === 'A' ? t('att.A') : t('att.L'), badge: t('att.title'),
    })),
    // Oral answers recorded in Class Mode (name picker).
    ...responses.map((r): TimelineItem => ({
      key: `r${r.id}`, date: r.date, kind: 'academic', icon: 'star',
      color: r.score === 1 ? 'text-emerald-600' : r.score === 0.5 ? 'text-amber-600' : r.score === 0 ? 'text-rose-600' : 'text-slate-400',
      title: `${t('cm.oralAnswer')}: ${t(r.score === 1 ? 'cm.correct' : r.score === 0.5 ? 'cm.partly' : r.score === 0 ? 'cm.incorrect' : 'cm.pass')}`,
      detail: r.skillId ? skillLabel(skills.find((x) => x.id === r.skillId), lang) : undefined, badge: t('cm.title'),
    })),
    // Exit tickets (this student's answers) and rubric results.
    ...tickets.flatMap((x): TimelineItem[] => {
      const a = (x.answers[sid] ?? []).filter((v): v is 1 | 0.5 | 0 => v !== null && v !== undefined);
      if (!a.length) return [];
      const pct = Math.round((a.reduce<number>((p, v) => p + v, 0) / a.length) * 100);
      return [{ key: `e${x.id}`, date: x.date, kind: 'academic', icon: 'clipboard', color: pct >= 70 ? 'text-emerald-600' : 'text-rose-600',
        title: `${t('exit.title')}: ${x.objective || '—'} · ${pct}%`, badge: t('exit.title'), onClick: () => nav(`/classes/${classId}/exit-tickets/${x.id}`) }];
    }),
    ...rubricScores.flatMap((r): TimelineItem[] => {
      const rb = rubrics.find((x) => x.id === r.rubricId);
      if (!rb || !Object.keys(r.levels).length) return [];
      const total = rb.criteria.reduce((p, c) => p + (r.levels[c.id] ?? 0), 0);
      const max = rb.criteria.reduce((p, c) => p + Math.max(0, ...c.levels.map((l) => l.score)), 0);
      return [{ key: `r${r.id}b`, date: r.date, kind: 'academic', icon: 'table', color: 'text-violet-600',
        title: `${r.title || rb.name}: ${total} / ${max}`, detail: r.comments?.all, badge: t('rubric.title') }];
    }),
    ...todos.map((td): TimelineItem => ({
      key: `t${td.id}`, date: td.dueDate ?? td.createdAt.slice(0, 10), kind: 'academic', icon: 'checkCircle',
      color: td.done ? 'text-brand-700' : 'text-slate-400', title: td.title, badge: t('todo.title'),
    })),
  ].filter((x) => filter === 'all' || x.kind === filter).sort((a, b) => (a.date < b.date ? 1 : -1));

  const quickTag = async (tagId: string) => {
    const tag = quickTags.find((x) => x.id === tagId)!;
    const id = await addQuickTagNote(student, tag, lang);
    toast(t('note.saved', { t: tagLabel(tag, lang) }));
    return id;
  };

  return (
    <>
      <Header back={wide ? `/classes/${classId}` : true} title={<span className="auto-dir">{displayName(student, lang)}</span>}
        subtitle={`${cls.name} · ${student.schoolId || '—'} · ${student.studentCode}`}
        actions={<>
          <button className="btn-icon" onClick={() => exportToExcel(cls.id!, sid)} aria-label={t('excel.exportStudent')}><Icon name="download" className="h-5 w-5" /></button>
          <button className="btn-icon" onClick={() => setStudentEdit(true)} aria-label={t('common.edit')}><Icon name="pencil" className="h-5 w-5" /></button>
          <button className="btn-icon text-rose-600" aria-label={t('common.delete')}
            onClick={async () => { if (confirm(t('student.deleteConfirm'))) { await deleteStudent(sid); nav(`/classes/${classId}`); } }}>
            <Icon name="trash" className="h-5 w-5" />
          </button>
        </>} />
      <Page>
        <TipCard id="profile" title={t('tips.profile.title')}>{t('tips.profile.body')}</TipCard>
        {/* Summary tiles */}
        <div className="grid grid-cols-4 gap-2">
          <Stat label={t('student.positives')} value={pos} color="text-emerald-600" />
          <Stat label={t('student.concerns')} value={con} color="text-rose-600" />
          <Stat label={t('home.openIncidents')} value={openInc} color="text-amber-600" />
          <Stat label={t('att.absencesShort')} value={absences} color="text-slate-700 dark:text-slate-200" />
        </div>
        {(student.parentName || student.parentPhone) && (
          <p className="mt-3 text-sm text-slate-500">
            {t('student.parentName')}: <span className="auto-dir">{student.parentName || '—'}</span>
            {student.parentPhone && <> · <a className="text-brand-700 underline" href={`tel:${student.parentPhone}`} dir="ltr">{student.parentPhone}</a></>}
          </p>
        )}

        <p className="section-title">{t('note.quickTags')}</p>
        <div className="flex flex-wrap gap-2">
          {quickTags.map((tag) => (
            <button key={tag.id} onClick={() => quickTag(tag.id)}
              className={`chip-off ${tag.tone === 'positive' ? '!text-emerald-700 dark:!text-emerald-400' : '!text-rose-700 dark:!text-rose-400'}`}>
              {tag.tone === 'positive' ? '+' : '−'} {tagLabel(tag, lang)}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button className="btn-primary" onClick={() => setNoteEdit({ open: true })}><Icon name="note" className="h-5 w-5" />{t('note.add')}</button>
          <button className="btn-soft" onClick={() => setIncidentOpen(true)}><Icon name="flag" className="h-5 w-5" />{t('incident.new')}</button>
          <button className="btn-soft" onClick={() => setTodoOpen(true)}><Icon name="checkCircle" className="h-5 w-5" />{t('todo.new')}</button>
        </div>
        <Link to={`/classes/${classId}/students/${sid}/message`} className="btn-soft mt-2 w-full"><Icon name="note" className="h-5 w-5" />{t('msg.title')}</Link>

        <OralCard responses={responses} studentId={sid} skills={skills} />
        <StudentSkills scores={skillScores} skills={analysis?.data.skills ?? []} onCreatePlan={(skillId) => setPlanSkill(skillId)}
          overall={analysis ? studentOverall(analysis.data, sid, analysis.thresholds.failBelow) : null} />
        {analysis && skillScores.length > 0 && (
          <AiCard kind="student" cacheKey={`student:${sid}`}
            buildData={() => anonymizeStudent(analysis.data, sid, skillScores, analysis.thresholds, { positive: pos, concern: con })} />
        )}

        <p className="section-title">{t('student.timeline')}</p>
        <Segmented<Filter> value={filter} onChange={setFilter} options={[
          { value: 'all', label: t('todo.filter.all') },
          { value: 'academic', label: t('note.academic') },
          { value: 'behavior', label: t('note.behavior') },
        ]} />
        {items.length === 0 ? <Empty>{t('note.empty')}</Empty> : (
          <ol className="relative mt-4 border-s-2 border-slate-200 ps-5 dark:border-slate-800">
            {items.map((it) => (
              <li key={it.key} className="relative mb-4">
                <span className={`absolute -start-[33px] top-3 flex h-6 w-6 items-center justify-center rounded-full bg-slate-50 dark:bg-slate-950 ${it.color}`}>
                  <Icon name={it.icon} className="h-5 w-5" />
                </span>
                <button className="card w-full text-start" onClick={it.onClick} disabled={!it.onClick}>
                  <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                    <span>{niceDate(it.date, lang, true)}</span>
                    {it.badge && <Badge>{it.badge}</Badge>}
                  </div>
                  <div className="auto-dir whitespace-pre-wrap">{it.title}</div>
                  {it.detail && <div className="auto-dir mt-1 text-sm text-slate-500">{it.detail}</div>}
                </button>
              </li>
            ))}
          </ol>
        )}
      </Page>
      {planSkill !== null && <PlanFor skillId={planSkill} classId={Number(classId)} studentId={sid} onClose={() => setPlanSkill(null)} />}
      <NoteEditor open={noteEdit.open} onClose={() => setNoteEdit({ open: false })} student={student} note={noteEdit.n} />
      <StudentEditor open={studentEdit} onClose={() => setStudentEdit(false)} cls={cls} student={student} />
      <IncidentEditor open={incidentOpen} onClose={() => setIncidentOpen(false)} defaults={{ classId: cls.id, studentIds: [sid] }} />
      <TodoEditor open={todoOpen} onClose={() => setTodoOpen(false)} defaults={{ classId: cls.id, studentId: sid }} />
    </>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card p-3 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

function PlanFor({ skillId, classId, studentId, onClose }: { skillId: number; classId: number; studentId: number; onClose: () => void }) {
  return <InterventionEditor open onClose={onClose} classId={classId} source={`skill:${skillId}`} skillId={skillId} studentIds={[studentId]} />;
}

/**
 * Class participation and games: oral answers from the name picker and vocabulary games, kept apart
 * from test-based mastery (unless "count games in mastery" is on in Settings).
 */
function OralCard({ responses, studentId, skills }: { responses: OralResponse[]; studentId: number; skills: Skill[] }) {
  const { t, lang } = useT();
  const o = studentOral(responses, studentId);
  if (!o.picker.answers && !o.games.answers) return null;
  const line = (label: string, x: { answers: number; pct: number | null }) => (
    <div className="flex items-center gap-2 py-1.5 text-sm">
      <span className="flex-1">{label}</span>
      <span className="text-xs text-slate-500">{t('oral.answersN', { n: x.answers })}</span>
      <Badge color={x.pct === null ? 'gray' : x.pct >= 70 ? 'green' : 'red'}>{x.pct === null ? '—' : `${x.pct}%`}</Badge>
    </div>
  );
  return (
    <>
      <p className="section-title">{t('oral.title')}</p>
      <div className="card divide-y divide-slate-100 dark:divide-slate-800">
        {o.picker.answers > 0 && line(t('oral.picker'), o.picker)}
        {o.games.answers > 0 && line(t('oral.games'), o.games)}
        {[...o.bySkill.entries()].map(([id, x]) => <div key={id} className="ps-4">{line(`· ${skillLabel(skills.find((s) => s.id === id), lang)}`, x)}</div>)}
        <p className="pt-2 text-xs text-slate-500">{t('oral.hint')}</p>
      </div>
    </>
  );
}
