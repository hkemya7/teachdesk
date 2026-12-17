import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, Empty, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { niceDate } from '../../utils/dates';
import { testStats } from '../../analysis/engine';

/** Tests for one class, newest first, with class average. */
export function TestList({ classId }: { classId: number }) {
  const { t, lang } = useT();
  const data = useLiveQuery(async () => {
    const tests = await db.tests.where('classId').equals(classId).reverse().sortBy('date');
    const ids = tests.map((x) => x.id!);
    const [questions, marks, students] = await Promise.all([
      db.questions.where('testId').anyOf(ids).toArray(),
      db.marks.where('testId').anyOf(ids).toArray(),
      db.students.where('classId').equals(classId).toArray(),
    ]);
    return tests.map((test) => ({ test, stats: testStats(test, questions, marks, students), qCount: questions.filter((q) => q.testId === test.id).length }));
  }, [classId]);

  return (
    <>
      <TipCard id="tests" title={t('tips.tests.title')}>{t('tips.tests.body')}</TipCard>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <Link to={`/classes/${classId}/tests/new`} className="btn-primary"><Icon name="plus" className="h-5 w-5" />{t('test.new')}</Link>
        <Link to={`/classes/${classId}/import`} className="btn-soft"><Icon name="upload" className="h-5 w-5" />{t('smart.button')}</Link>
      </div>
      {data && data.length === 0 && <Empty icon="chart">{t('test.empty')}</Empty>}
      {data && data.length > 0 && (
        <div className="list">
          {data.map(({ test, stats, qCount }) => (
            <Link key={test.id} to={`/classes/${classId}/tests/${test.id}`} className="row">
              <div className="min-w-0 flex-1">
                <div className="auto-dir truncate font-medium">{test.title}</div>
                <div className="text-xs text-slate-500">{niceDate(test.date, lang, true)} · {t('test.summary', { q: qCount, m: stats.maxTotal })}</div>
              </div>
              {stats.avgPct !== null ? <Badge color="teal">{stats.avgPct}%</Badge> : <Badge>{t('test.marks')}</Badge>}
              <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
