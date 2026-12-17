import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Todo } from '../../db/types';
import { setSetting, useSettings } from '../../db/settings';
import { Avatar, Badge, QuickAction, SectionTitle, StatTile, colorFor } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { daysFromToday, niceDate, todayISO } from '../../utils/dates';
import { displayName } from '../../db/repo';
import { currentQuarter } from '../../db/terms';
import { TodoRow } from '../todo/TodoRow';
import { TodoEditor } from '../todo/TodoEditor';
import { matchesFilter, sortTodos } from '../todo/todoUtils';
import { WeaknessSnapshot } from './WeaknessSnapshot';
import { LatestExitTicket, ReviewsDue } from './AssessCards';
import { TodayCards } from './TodayCards';
import { GettingStarted } from '../onboarding/GettingStarted';
import { showWelcomeGuide } from '../onboarding/WelcomeGuide';

export function HomeScreen() {
  const { t, lang } = useT();
  const s = useSettings();
  const [edit, setEdit] = useState<{ open: boolean; td?: Todo }>({ open: false });
  const [query, setQuery] = useState('');
  const today = todayISO();

  const todos = useLiveQuery(() => db.todos.where('done').equals(0).toArray(), []) ?? [];
  const incidents = useLiveQuery(() => db.incidents.where('status').equals('open').reverse().sortBy('date'), []) ?? [];
  // Home shows only today's notes (a fresh list every day); all notes stay on each student's profile.
  const notes = useLiveQuery(() => db.notes.where('date').equals(today).reverse().limit(6).toArray(), [today]) ?? [];
  const doneToday = useLiveQuery(() => db.todos.where('done').equals(1).filter((x) => (x.doneAt ?? '').slice(0, 10) === today).toArray(), [today]) ?? [];
  const [showDone, setShowDone] = useState(true);
  const students = useLiveQuery(() => db.students.toArray(), []) ?? [];
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []);
  const attendanceToday = useLiveQuery(() => db.attendance.where('date').equals(today).toArray(), [today]) ?? [];
  const quarter = useLiveQuery(() => currentQuarter(), []) ?? 1;

  // Quick actions work on one class; remember the last one chosen.
  const [classId, setClassId] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!classes?.length) return;
    const saved = Number(localStorageGet('homeClass'));
    setClassId(classes.some((c) => c.id === saved) ? saved : classes[0].id);
  }, [classes?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickClass = (id: number) => { setClassId(id); localStorageSet('homeClass', String(id)); };

  const dueToday = todos.filter((x) => matchesFilter(x, 'today'));
  const overdue = todos.filter((x) => matchesFilter(x, 'overdue'));
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('home.morning') : hour < 17 ? t('home.afternoon') : t('home.evening');
  const name = (lang === 'ar' ? s.teacherNameAr || s.teacherName : s.teacherName || s.teacherNameAr).trim();
  const backupAge = s.lastBackupAt ? -daysFromToday(s.lastBackupAt.slice(0, 10)) : null;
  const studentById = (id: number) => students.find((x) => x.id === id);
  const classesWithAttendance = new Set(attendanceToday.map((a) => a.classId)).size;
  const absentToday = attendanceToday.filter((a) => a.status === 'A').length;

  // Global student search (2+ letters), across all classes, English or Arabic names or student number.
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return students.filter((x) => `${x.name} ${x.nameAr ?? ''} ${x.schoolId}`.toLowerCase().includes(q)).slice(0, 8);
  }, [query, students]);

  const c = classId;
  return (
    <>
      {/* ── Hero ── */}
      <header className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-700 to-brand-900 pb-16 pt-safe-t text-white dark:from-brand-900 dark:via-brand-950 dark:to-slate-950">
        <div aria-hidden className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 start-10 h-48 w-48 rounded-full bg-amber-300/20 blur-3xl" />
        <div className="relative mx-auto flex max-w-3xl items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white/75">{niceDate(today, lang, true)}</p>
            <h1 className="mt-0.5 truncate text-[26px] font-bold tracking-tight">{greeting}{name ? `, ${name}` : ''}</h1>
          </div>
          <button onClick={showWelcomeGuide} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-lg font-bold hover:bg-white/25" aria-label={t('guide.open')}>?</button>
        </div>
        <div className="relative mx-auto mt-4 max-w-3xl px-5">
          <div className="relative">
            <Icon name="search" className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('home.search')}
              className="w-full rounded-2xl border-0 bg-white py-3 pe-3 ps-11 text-slate-900 shadow-lift placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-white/30 dark:bg-slate-900 dark:text-white" />
            {results.length > 0 && (
              <ul className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lift dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                {results.map((st) => (
                  <li key={st.id}>
                    <Link to={`/classes/${st.classId}/students/${st.id}`} className="row" onClick={() => setQuery('')}>
                      <Avatar name={st.name} size="sm" />
                      <span className="auto-dir min-w-0 flex-1 truncate font-medium">{displayName(st, lang)}</span>
                      <Badge>{classes?.find((x) => x.id === st.classId)?.name}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </header>

      <main className="relative mx-auto -mt-10 w-full max-w-3xl animate-rise px-4 pb-32">
        {/* ── Today at a glance ── */}
        <div className="mb-4 grid grid-cols-3 gap-2.5">
          <Link to={`/todo?f=${overdue.length ? 'overdue' : 'today'}`}><StatTile value={dueToday.length + overdue.length} label={overdue.length ? t('home.statTasksLate', { n: overdue.length }) : t('home.statTasks')} tone={overdue.length ? 'bad' : 'brand'} icon="checkCircle" /></Link>
          <StatTile value={classes?.length ? `${classesWithAttendance}/${classes.length}` : '—'} label={absentToday ? t('home.statAbsent', { n: absentToday }) : t('home.statAttendance')} tone={classes?.length && classesWithAttendance < classes.length ? 'warn' : 'good'} icon="calendar" />
          <Link to="/incidents"><StatTile value={incidents.length} label={t('home.openIncidents')} tone={incidents.length ? 'warn' : 'default'} icon="flag" /></Link>
        </div>

        <GettingStarted />

        {backupAge !== null && backupAge >= 7 && (
          <Link to="/settings/backup" className="mb-4 flex items-center gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-3.5 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <Icon name="shield" className="h-6 w-6 shrink-0" />
            <span className="flex-1 text-sm font-semibold">{t('home.backupOld', { n: backupAge })}</span>
            <Icon name="chevron" className="h-4 w-4 rtl:rotate-180" />
          </Link>
        )}

        {/* ── Quick actions for one class ── */}
        <TodayCards />

        {classes && classes.length > 0 && c && (
          <section className="card mb-2 mt-3 p-3">
            <div className="no-scrollbar -mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
              {classes.map((cl) => (
                <button key={cl.id} onClick={() => pickClass(cl.id!)}
                  className={`chip ${cl.id === c ? `${colorFor(cl.name)} ring-2 ring-brand-600/60` : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}>
                  {cl.name}
                  {attendanceToday.some((a) => a.classId === cl.id) && <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} />}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1">
              <QuickAction to={`/classes/${c}/attendance`} icon="calendar" label={t('att.title')} color="bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" />
              <QuickAction to={`/classes/${c}`} icon="users" label={t('classes.students')} color="bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" />
              <QuickAction to={`/classes/${c}/grades/${quarter}`} icon="table" label={`${t('grades.title')} Q${quarter}`} color="bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200" />
              <QuickAction to={`/classes/${c}/tests/new`} icon="clipboard" label={t('test.new')} color="bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" />
              <QuickAction to={`/classes/${c}/class-mode`} icon="present" label={t('cm.title')} color="bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" />
              <QuickAction to={`/classes/${c}/import`} icon="upload" label={t('smart.button')} color="bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" />
              <QuickAction to={`/analysis?class=${c}`} icon="chart" label={t('analysis.title')} color="bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" />
              <QuickAction onClick={() => setEdit({ open: true })} icon="plus" label={t('todo.new')} color="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" />
            </div>
          </section>
        )}

        {classes && classes.length === 0 && (
          <Link to="/classes" className="card mb-2 flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200"><Icon name="plus" className="h-6 w-6" /></span>
            <div className="flex-1"><p className="font-semibold">{t('home.firstClass')}</p><p className="text-sm text-slate-500">{t('home.firstClassHint')}</p></div>
          </Link>
        )}

        <div className="grid grid-cols-1 gap-x-4 md:grid-cols-2">
          <section>
            <SectionTitle title={t('home.todayTasks')} icon="checkCircle" to="/todo" />
            {dueToday.length + overdue.length === 0
              ? <p className="card text-sm text-slate-500">{t('home.noTasks')}</p>
              : <div className="list">{[...overdue, ...dueToday].sort(sortTodos).slice(0, 6).map((td) => <TodoRow key={td.id} todo={td} onEdit={(x) => setEdit({ open: true, td: x })} />)}</div>}
            {/* Ticked tasks move here (tap the circle again to bring one back). */}
            {doneToday.length > 0 && (
              <div className="mt-2">
                <button className="mb-1.5 flex w-full items-center gap-2 px-1 text-start text-[13px] font-semibold text-slate-500" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
                  <Icon name="chevron" className={`h-4 w-4 transition ${showDone ? 'rotate-90' : 'rtl:rotate-180'}`} />{t('home.doneToday', { n: doneToday.length })}
                </button>
                {showDone && <div className="list opacity-80">{doneToday.sort((a, b) => ((b.doneAt ?? '') < (a.doneAt ?? '') ? -1 : 1)).map((td) => <TodoRow key={td.id} todo={td} onEdit={(x) => setEdit({ open: true, td: x })} />)}</div>}
              </div>
            )}
          </section>

          <section>
            <SectionTitle title={t('home.weakness')} icon="chart" to="/analysis" />
            <WeaknessSnapshot />
          </section>

          <ReviewsDue />
          <LatestExitTicket />

          <section>
            <SectionTitle title={t('home.todayNotes')} icon="note" />
            {notes.length === 0 ? <p className="card text-sm text-slate-500">{t('home.noNotesToday')}</p> : (
              <div className="list">
                {notes.map((n) => {
                  const st = studentById(n.studentId);
                  return (
                    <Link key={n.id} to={`/classes/${n.classId}/students/${n.studentId}`} className="row">
                      <Avatar name={st?.name ?? '?'} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="auto-dir truncate text-sm font-semibold">{st ? displayName(st, lang) : '—'}</div>
                        <div className="auto-dir truncate text-sm text-slate-500">{n.text}</div>
                      </div>
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${n.tone === 'positive' ? 'bg-emerald-500' : n.tone === 'concern' ? 'bg-rose-500' : 'bg-slate-300'}`} />
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <SectionTitle title={t('home.openIncidents')} icon="flag" to="/incidents" count={incidents.length} />
            {incidents.length === 0 ? <p className="card text-sm text-slate-500">{t('home.noIncidents')}</p> : (
              <div className="list">
                {incidents.slice(0, 3).map((i) => (
                  <Link key={i.id} to="/incidents" className="row">
                    <Icon name="flag" className="h-5 w-5 shrink-0 text-amber-600" />
                    <div className="min-w-0 flex-1">
                      <div className="auto-dir truncate text-sm font-semibold">{i.description}</div>
                      <div className="truncate text-xs text-slate-500">{niceDate(i.date, lang)} · {i.studentIds.map((id) => studentById(id)).filter(Boolean).map((x) => displayName(x!, lang)).join(', ')}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Never backed up and the checklist is hidden: still remind gently. */}
        {backupAge === null && s.hideGettingStarted && (
          <Link to="/settings/backup" className="mt-4 flex items-center gap-2 text-sm font-semibold text-amber-700" onClick={() => setSetting('hideGettingStarted', true)}>
            <Icon name="shield" className="h-4 w-4" />{t('home.backupNever')}
          </Link>
        )}
      </main>
      <TodoEditor open={edit.open} onClose={() => setEdit({ open: false })} todo={edit.td} defaults={classId ? { classId } : undefined} />
    </>
  );
}

// Small helpers: localStorage can be blocked (private mode), so never let it throw.
function localStorageGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
