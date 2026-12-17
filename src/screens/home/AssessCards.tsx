import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, SectionTitle } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { niceDate, todayISO } from '../../utils/dates';
import { reviewsDue, ticketStats } from '../../assess/assess';
import { useSourceLabel } from '../assess/Interventions';

/** Home: intervention plans whose review date has come (shown only when there are some). */
export function ReviewsDue() {
  const { t, lang } = useT();
  const label = useSourceLabel();
  const today = todayISO();
  const plans = useLiveQuery(() => db.interventions.where('status').equals('active').toArray(), []) ?? [];
  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];
  const due = reviewsDue(plans, today);
  if (!due.length) return null;
  return (
    <section>
      <SectionTitle title={t('home.interventions')} icon="users" count={due.length} />
      <div className="list">
        {due.slice(0, 4).map((p) => (
          <Link key={p.id} to={`/classes/${p.classId}/interventions/${p.id}`} className="row">
            <span className="text-lg">🎯</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{classes.find((c) => c.id === p.classId)?.name} · {label(p.source, p.skillId)}</span>
              <span className="text-xs text-slate-500">{t('plan.studentsN', { n: p.studentIds.length })} · {niceDate(p.reviewDate, lang)}</span>
            </span>
            <Badge color="amber">{t('plan.reviewDue')}</Badge>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Home: the most recent exit ticket with its class result. */
export function LatestExitTicket() {
  const { t, lang } = useT();
  const latest = useLiveQuery(async () => (await db.exitTickets.orderBy('date').reverse().limit(1).toArray())[0] ?? null, []);
  const cls = useLiveQuery(() => (latest ? db.classes.get(latest.classId) : undefined), [latest?.classId]);
  if (!latest) return null;
  const st = ticketStats(latest);
  return (
    <section>
      <SectionTitle title={t('home.latestExit')} icon="clipboard" to={`/classes/${latest.classId}/exit-tickets`} />
      <Link to={`/classes/${latest.classId}/exit-tickets/${latest.id}`} className="card flex items-center gap-3">
        <span className="text-2xl">🎟️</span>
        <span className="min-w-0 flex-1">
          <span className="auto-dir block truncate font-semibold">{latest.objective || t('exit.title')}</span>
          <span className="text-xs text-slate-500">{cls?.name} · {niceDate(latest.date, lang)} · {t('exit.markedN', { n: st.marked })}</span>
        </span>
        {st.classPct !== null ? <Badge color={st.classPct >= 70 ? 'green' : 'red'}>{st.classPct}%</Badge> : <Badge>{t('exit.notMarked')}</Badge>}
      </Link>
    </section>
  );
}
