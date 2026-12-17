import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { StatTile } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { loadClassData, useThresholds } from '../../analysis/useAnalysis';
import { classSkillSummary, testStats } from '../../analysis/engine';
import { todayISO } from '../../utils/dates';

/** Four numbers at the top of a class page: students, latest test, needing support, attendance today. */
export function ClassSummary({ classId }: { classId: number }) {
  const { t } = useT();
  const th = useThresholds();
  const today = todayISO();
  const info = useLiveQuery(async () => {
    const data = await loadClassData(classId);
    const last = data.tests[data.tests.length - 1];
    const lastAvg = last ? testStats(last, data.questions, data.marks, data.students, th.failBelow).avgPct : null;
    const { byStudent } = classSkillSummary(data, th);
    const needSupport = [...byStudent.values()].filter((sc) => sc.some((x) => x.band === 'weakness')).length;
    const att = await db.attendance.where('[classId+date+studentId]').between([classId, today, 0], [classId, today, Infinity]).toArray();
    return { students: data.students.length, last, lastAvg, needSupport, taken: att.length, absent: att.filter((a) => a.status === 'A').length };
  }, [classId, th, today]);
  if (!info || info.students === 0) return null;
  return (
    <div className="mb-4 grid grid-cols-4 gap-2">
      <StatTile value={info.students} label={t('classes.students')} icon="users" />
      <Link to={info.last ? `/classes/${classId}/tests/${info.last.id}` : `/classes/${classId}/tests/new`}>
        <StatTile value={info.lastAvg !== null ? `${Math.round(info.lastAvg)}%` : '—'} label={info.last ? info.last.title : t('summary.noTest')} tone={info.lastAvg === null ? 'default' : info.lastAvg >= th.developingMin ? 'good' : 'warn'} icon="clipboard" />
      </Link>
      <Link to={`/analysis?class=${classId}&tab=groups`}>
        <StatTile value={info.needSupport} label={t('summary.support')} tone={info.needSupport ? 'bad' : 'good'} icon="flag" />
      </Link>
      <Link to={`/classes/${classId}/attendance`}>
        <StatTile value={info.taken ? (info.absent ? t('summary.absent', { n: info.absent }) : '✓') : '—'} label={info.taken ? t('summary.attTaken') : t('summary.attTodo')} tone={info.taken ? (info.absent ? 'warn' : 'good') : 'warn'} icon="calendar" />
      </Link>
    </div>
  );
}
