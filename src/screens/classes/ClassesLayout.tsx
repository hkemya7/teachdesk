import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { NavLink, Outlet } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, Empty, Fab, Header, Page, TipCard, colorFor, useMediaQuery } from '../../components/ui';
import { loadClassData, useThresholds } from '../../analysis/useAnalysis';
import { classSkillSummary, testStats } from '../../analysis/engine';
import { todayISO } from '../../utils/dates';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { ClassEditor } from './ClassEditor';

/** Phone: one screen at a time. iPad / wide: class list on the left, details on the right. */
export function ClassesLayout() {
  const wide = useMediaQuery('(min-width: 768px)');
  if (!wide) return <Outlet />;
  return (
    <div className="flex">
      <aside className="sticky top-0 h-screen w-80 shrink-0 overflow-y-auto border-e border-slate-200 dark:border-slate-800">
        <ClassList />
      </aside>
      <div className="min-w-0 flex-1"><Outlet /></div>
    </div>
  );
}

/** /classes route. On wide screens the list is already in the sidebar. */
export function ClassesIndex() {
  const { t } = useT();
  const wide = useMediaQuery('(min-width: 768px)');
  if (wide) return <div className="pt-24"><Empty icon="users">{t('classes.title')}</Empty></div>;
  return <ClassList />;
}

function ClassList() {
  const { t } = useT();
  const wide = useMediaQuery('(min-width: 768px)');
  const [editorOpen, setEditorOpen] = useState(false);
  const th = useThresholds();
  const today = todayISO();
  // One summary per class: students, latest test average, students needing support, attendance today.
  const summaries = useLiveQuery(async () => {
    const classes = await db.classes.orderBy('name').toArray();
    const takenToday = new Set((await db.attendance.where('date').equals(today).toArray()).map((a) => a.classId));
    return Promise.all(classes.map(async (c) => {
      const data = await loadClassData(c.id!);
      const last = data.tests[data.tests.length - 1];
      const lastAvg = last ? testStats(last, data.questions, data.marks, data.students, th.failBelow).avgPct : null;
      const { byStudent } = classSkillSummary(data, th);
      const needSupport = [...byStudent.values()].filter((sc) => sc.some((x) => x.band === 'weakness')).length;
      return { c, students: data.students.length, last, lastAvg, needSupport, attendance: takenToday.has(c.id!) };
    }));
  }, [today, th]);

  return (
    <>
      <Header title={t('classes.title')} subtitle={summaries?.length ? t('classes.countClasses', { n: summaries.length }) : undefined}
        actions={<button className="btn-icon" onClick={() => setEditorOpen(true)} aria-label={t('classes.new')}><Icon name="plus" /></button>} />
      <Page>
        {summaries && summaries.length === 0 && (
          <>
            <TipCard id="classes-first" title={t('tips.classes.title')}>{t('tips.classes.body')}</TipCard>
            <Empty icon="users" action={<button className="btn-primary" onClick={() => setEditorOpen(true)}><Icon name="plus" className="h-5 w-5" />{t('classes.new')}</button>}>{t('classes.empty')}</Empty>
          </>
        )}
        <div className="grid gap-3">
          {summaries?.map(({ c, students, last, lastAvg, needSupport, attendance }) => (
            <NavLink key={c.id} to={`/classes/${c.id}`}
              className={({ isActive }) => `card flex items-center gap-3.5 transition hover:shadow-lift ${isActive ? 'ring-2 ring-brand-500' : ''}`}>
              <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold ${colorFor(c.name)}`}>{c.name.slice(0, 3)}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[17px] font-bold">{c.name}</span>
                  {students > 0 && (attendance
                    ? <Badge color="green">{t('classes.attDone')}</Badge>
                    : <Badge color="amber">{t('classes.attTodo')}</Badge>)}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-medium text-slate-500">
                  <span>👥 {t('classes.count', { n: students })}</span>
                  {last && lastAvg !== null && <span>📝 {last.title}: {Math.round(lastAvg)}%</span>}
                  {needSupport > 0 && <span className="text-rose-600 dark:text-rose-400">⚠ {t('classes.needSupport', { n: needSupport })}</span>}
                </div>
              </div>
              <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
            </NavLink>
          ))}
        </div>
      </Page>
      {/* In split view the sidebar header "+" is enough; a floating button would cover the details pane. */}
      {!wide && <Fab onClick={() => setEditorOpen(true)} label={t('classes.new')} />}
      <ClassEditor open={editorOpen} onClose={() => setEditorOpen(false)} />
    </>
  );
}
