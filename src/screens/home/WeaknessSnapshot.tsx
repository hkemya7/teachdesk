import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { bandColor, skillLabel } from '../../i18n/skills';
import { classSkillSummary } from '../../analysis/engine';
import { loadClassData, useThresholds } from '../../analysis/useAnalysis';

/** Home card: the weakest skill in each class (based on test marks). */
export function WeaknessSnapshot() {
  const { t, lang } = useT();
  const th = useThresholds();
  const all = useLiveQuery(async () => {
    const classes = await db.classes.orderBy('name').toArray();
    return Promise.all(classes.map(async (c) => ({ cls: c, data: await loadClassData(c.id!) })));
  }, []);
  const rows = useMemo(() => (all ?? []).map(({ cls, data }) => {
    const { rows } = classSkillSummary(data, th);
    const weakest = [...rows].sort((a, b) => a.avg - b.avg)[0];
    return weakest ? { cls, weakest, skill: data.skills.find((s) => s.id === weakest.skillId) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x), [all, th]);

  if (!all) return null;
  if (!rows.length) return <p className="card text-sm text-slate-500">{t('home.noMarks')}</p>;
  return (
    <div className="list">
      {rows.map(({ cls, weakest, skill }) => (
        <Link key={cls.id} to={`/analysis?class=${cls.id}&tab=groups`} className="row">
          <span className="w-14 font-semibold">{cls.name}</span>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-slate-500">{t('home.weakestIn')}</div>
            <div className="truncate font-medium">{skillLabel(skill, lang)}</div>
          </div>
          <span className="tabular-nums">{Math.round(weakest.avg)}%</span>
          <Badge color={bandColor[weakest.band]}>{t(`band.${weakest.band}`)}</Badge>
        </Link>
      ))}
    </div>
  );
}
