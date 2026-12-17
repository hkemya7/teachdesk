import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { displayName } from '../../db/repo';
import { Badge, SectionTitle, colorFor } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { niceDate, todayISO } from '../../utils/dates';
import { loadClassData, useThresholds } from '../../analysis/useAnalysis';
import { classSkillSummary } from '../../analysis/engine';
import { withSource, wordMastery, wordsToReview } from '../../games/mastery';
import { ticketsAsResponses } from '../../assess/assess';
import { classesForDay, reteachNext, type Reteach, type SetReview } from '../../assess/today';

interface Today {
  classId: number; name: string;
  attendanceTaken: boolean; absent: string[];
  tasks: { id: number; title: string }[];
  plansDue: number[];
  reteach: Reteach | null;
}

/**
 * "Today" on Home: one compact card per class taught today (teaching days are set in the class editor):
 * attendance, absent students, tasks due, intervention reviews due, and what to reteach next with
 * one-tap Start game / 3-minute timer / Class Mode.
 */
export function TodayCards() {
  const { t, lang } = useT();
  const th = useThresholds();
  const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  const weekday = new Date().getDay();
  const classes = useLiveQuery(() => db.classes.orderBy('name').filter((c) => !c.archived).toArray(), []);
  const { list, usesDays } = classesForDay(classes ?? [], weekday);
  const shown = showAll ? classes ?? [] : list;
  const ids = shown.map((c) => c.id!).join(',');

  const cards = useLiveQuery(async (): Promise<Today[]> => {
    const out: Today[] = [];
    for (const c of shown) {
      const cid = c.id!;
      const [att, todos, plans, responses, tickets, sets, students] = await Promise.all([
        db.attendance.where('[classId+date+studentId]').between([cid, today, 0], [cid, today, Infinity]).toArray(),
        db.todos.where('classId').equals(cid).filter((x) => !x.done && !!x.dueDate && x.dueDate <= today).toArray(),
        db.interventions.where('classId').equals(cid).filter((p) => p.status === 'active' && p.reviewDate <= today).toArray(),
        db.responses.where('classId').equals(cid).toArray(),
        db.exitTickets.where('classId').equals(cid).toArray(),
        db.wordSets.where('classIds').equals(cid).toArray(),
        db.students.where('classId').equals(cid).toArray(),
      ]);
      const activity = [...responses, ...ticketsAsResponses(tickets)];
      const data = await loadClassData(cid);
      const { rows } = classSkillSummary(withSource(data, activity, 'both'), th);
      const setReviews: SetReview[] = [];
      for (const set of sets) {
        const stats = wordMastery(activity.filter((r) => r.setId === set.id));
        const reviewIds = wordsToReview(stats, th.developingMin);
        if (!reviewIds.length) continue;
        const words = await db.words.bulkGet(reviewIds);
        setReviews.push({ setId: set.id!, name: set.name, skillId: set.skillId, words: words.flatMap((w) => (w ? [{ wordId: w.id!, word: w.word, pct: stats.get(w.id!)!.pct }] : [])) });
      }
      const absentIds = att.filter((a) => a.status === 'A').map((a) => a.studentId);
      out.push({
        classId: cid, name: c.name, attendanceTaken: att.length > 0,
        absent: students.filter((s) => absentIds.includes(s.id!)).map((s) => displayName(s, lang).split(' ')[0]),
        tasks: todos.map((x) => ({ id: x.id!, title: x.title })),
        plansDue: plans.map((p) => p.id!),
        reteach: reteachNext(rows, setReviews, th.developingMin),
      });
    }
    return out;
  }, [ids, today, th, lang]);
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];

  if (!classes?.length) return null;
  return (
    <section>
      <SectionTitle title={`${t('today.title')} · ${niceDate(today, lang)}`} icon="calendar"
        action={usesDays && list.length !== classes.length ? <button className="text-[13px] font-semibold text-brand-700 dark:text-brand-300" onClick={() => setShowAll(!showAll)}>{showAll ? t('today.onlyToday') : t('today.showAll')}</button> : undefined} />
      {shown.length === 0 && (
        <p className="card text-sm text-slate-500">{t('today.none')} <button className="font-semibold text-brand-700 underline dark:text-brand-300" onClick={() => setShowAll(true)}>{t('today.showAll')}</button></p>
      )}
      {!usesDays && <p className="mb-2 px-1 text-xs text-slate-500">{t('today.daysTip')}</p>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(cards ?? []).map((c) => {
          const r = c.reteach;
          const gameLink = r?.words ? `/classes/${c.classId}/class-mode?tool=games&set=${r.words.setId}&words=${r.words.items.map((w) => w.wordId).join(',')}` : `/classes/${c.classId}/class-mode?tool=games`;
          return (
            <div key={c.classId} className="card p-3.5">
              <div className="mb-2 flex items-center gap-2">
                <Link to={`/classes/${c.classId}`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sm font-bold ${colorFor(c.name)}`}>{c.name.slice(0, 3)}</Link>
                <Link to={`/classes/${c.classId}`} className="min-w-0 flex-1 truncate text-[17px] font-bold">{c.name}</Link>
                {c.attendanceTaken
                  ? <Badge color="green">{t('today.attDone')}</Badge>
                  : <Link to={`/classes/${c.classId}/attendance`} className="btn-tint !min-h-[34px] !px-3 text-xs"><Icon name="calendar" className="h-4 w-4" />{t('today.takeAtt')}</Link>}
              </div>
              <ul className="space-y-1 text-sm">
                {c.attendanceTaken && (
                  <li className="flex gap-2"><span className="w-5 text-center">👥</span>
                    <span className="auto-dir min-w-0 flex-1">{c.absent.length ? `${t('today.absentN', { n: c.absent.length })}: ${c.absent.join(', ')}` : t('today.allPresent')}</span>
                  </li>
                )}
                {c.tasks.length > 0 && (
                  <li className="flex gap-2"><span className="w-5 text-center">✅</span>
                    <Link to="/todo" className="auto-dir min-w-0 flex-1 truncate">{t('today.tasksN', { n: c.tasks.length })}: {c.tasks.map((x) => x.title).join(' · ')}</Link>
                  </li>
                )}
                {c.plansDue.length > 0 && (
                  <li className="flex gap-2"><span className="w-5 text-center">🎯</span>
                    <Link to={c.plansDue.length === 1 ? `/classes/${c.classId}/interventions/${c.plansDue[0]}` : `/classes/${c.classId}/interventions`} className="min-w-0 flex-1 font-semibold text-amber-700 dark:text-amber-300">{t('today.plansDue', { n: c.plansDue.length })}</Link>
                  </li>
                )}
                {r && (
                  <li className="flex gap-2"><span className="w-5 text-center">🔁</span>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{t('today.reteach')}</span>{' '}
                      {r.skill && <span>{skillLabel(skills.find((s) => s.id === r.skill!.skillId), lang)} ({r.skill.pct}%)</span>}
                      {r.skill && r.words && ' · '}
                      {r.words && <span dir="ltr" className="text-slate-600 dark:text-slate-300">{r.words.items.map((w) => w.word).join(', ')}</span>}
                    </span>
                  </li>
                )}
                {!r && !c.tasks.length && !c.plansDue.length && <li className="flex gap-2 text-slate-500"><span className="w-5 text-center">✨</span>{t('today.allGood')}</li>}
              </ul>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Link to={gameLink} className="btn-primary !min-h-[42px] !px-2 text-sm"><Icon name="play" className="h-4 w-4" />{t('today.startGame')}</Link>
                <Link to={`/classes/${c.classId}/class-mode?tool=timer&timer=180`} className="btn-soft !min-h-[42px] !px-2 text-sm"><Icon name="timer" className="h-4 w-4" />{t('today.timer3')}</Link>
                <Link to={`/classes/${c.classId}/class-mode`} className="btn-soft !min-h-[42px] !px-2 text-sm"><Icon name="present" className="h-4 w-4" />{t('cm.title')}</Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
