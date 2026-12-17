import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { setSetting, useSettings } from '../../db/settings';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import type { TKey } from '../../i18n/en';

/**
 * Home checklist for a new teacher: each step ticks itself when it's done.
 * Disappears when everything is done (or when hidden).
 */
export function GettingStarted() {
  const { t } = useT();
  const s = useSettings();
  const facts = useLiveQuery(async () => {
    const [classes, students, attendance, tests, grades] = await Promise.all([
      db.classes.toArray(), db.students.count(), db.attendance.count(), db.tests.count(), db.grades.count(),
    ]);
    return { firstClass: classes[0]?.id, classes: classes.length, students, attendance, marks: tests + grades };
  }, []);
  if (!facts || s.hideGettingStarted) return null;

  const cls = facts.firstClass ? `/classes/${facts.firstClass}` : '/classes';
  const steps: { done: boolean; label: TKey; hint: TKey; to: string }[] = [
    { done: facts.classes > 0, label: 'start.class', hint: 'start.classHint', to: '/classes' },
    { done: facts.students > 0, label: 'start.students', hint: 'start.studentsHint', to: facts.firstClass ? `${cls}/import` : '/classes' },
    { done: facts.attendance > 0, label: 'start.attendance', hint: 'start.attendanceHint', to: facts.firstClass ? `${cls}/attendance` : '/classes' },
    { done: facts.marks > 0, label: 'start.marks', hint: 'start.marksHint', to: cls },
    { done: !!s.teacherName || !!s.teacherNameAr, label: 'start.name', hint: 'start.nameHint', to: '/settings' },
    { done: !!s.lastBackupAt, label: 'start.backup', hint: 'start.backupHint', to: '/settings/backup' },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  const next = steps.find((x) => !x.done)!;

  return (
    <div className="card mb-4 overflow-hidden p-0">
      <div className="bg-gradient-to-br from-brand-600 to-brand-800 px-4 pb-4 pt-3.5 text-white dark:from-brand-700 dark:to-brand-900">
        <div className="flex items-center gap-2">
          <span className="text-lg">🚀</span>
          <p className="flex-1 font-semibold">{t('start.title')}</p>
          <button className="rounded-full px-2 py-0.5 text-xs font-medium text-white/80 hover:bg-white/15" onClick={() => setSetting('hideGettingStarted', true)}>{t('tips.hide')}</button>
        </div>
        <p className="mt-0.5 text-sm text-white/85">{t('start.progress', { n: done, m: steps.length })}</p>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-white transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {steps.map((x) => (
          <li key={x.label}>
            <Link to={x.to} className={`flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${x === next ? 'bg-brand-50/60 dark:bg-brand-950/40' : ''}`}>
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${x.done ? 'bg-emerald-500 text-white' : x === next ? 'border-2 border-brand-600 text-brand-700' : 'border-2 border-slate-300 dark:border-slate-600'}`}>
                {x.done && <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${x.done ? 'text-slate-400 line-through' : ''}`}>{t(x.label)}</p>
                {!x.done && <p className="text-xs text-slate-500">{t(x.hint)}</p>}
              </div>
              {!x.done && <Icon name="chevron" className="h-4 w-4 text-slate-400 rtl:rotate-180" />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
