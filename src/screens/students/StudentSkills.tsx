import { useState } from 'react';
import type { Skill } from '../../db/types';
import type { SkillScore } from '../../analysis/engine';
import { PercentBars } from '../../components/PercentBars';
import { TrendChart } from '../../components/lazyCharts';
import { Badge } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { bandColor, skillLabel } from '../../i18n/skills';
import { niceDate } from '../../utils/dates';
import { StrategyList } from '../analysis/StrategyList';

/** Skill mastery for one student: bars, a trend chart for the tapped skill, and strategies for weaknesses. */
export function StudentSkills({ scores, skills, overall, onCreatePlan }: { scores: SkillScore[]; skills: Skill[]; overall?: { pct: number; pass: boolean; tests: number } | null; onCreatePlan?: (skillId: number) => void }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState<number | null>(null);
  const skill = (id: number) => skills.find((s) => s.id === id);
  const selected = scores.find((s) => s.skillId === open);
  const weaknesses = scores.filter((s) => s.band === 'weakness').sort((a, b) => a.pct - b.pct);

  return (
    <>
      <p className="section-title">{t('analysis.skillMastery')}</p>
      {scores.length === 0 ? <p className="card text-sm text-slate-500">{t('analysis.noStudentMarks')}</p> : (
        <div className="card">
          {overall && (
            <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <span className="flex-1 text-sm text-slate-500">{t('analysis.overall')} · {overall.tests} {t('analysis.tests')}</span>
              <span className="text-2xl font-bold tabular-nums">{overall.pct}%</span>
              <Badge color={overall.pass ? 'green' : 'red'}>{overall.pass ? t('test.pass') : t('test.fail')}</Badge>
            </div>
          )}
          <PercentBars rows={scores.map((s) => ({
            key: s.skillId, label: skillLabel(skill(s.skillId), lang), pct: s.pct, band: s.band, trend: s.trend,
            onClick: () => setOpen(open === s.skillId ? null : s.skillId),
          }))} />
          {selected && selected.history.length >= 2 && (
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="mb-1 text-sm font-semibold">{skillLabel(skill(selected.skillId), lang)}</p>
              <TrendChart points={selected.history.map((h) => ({ label: niceDate(h.date, lang).replace(/^\S+\s/, ''), pct: h.pct }))} />
            </div>
          )}
        </div>
      )}

      {/* One compact card: the weakest skill is open, the others expand on tap. */}
      {weaknesses.length > 0 && (
        <div className="card mt-3 divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {weaknesses.map((w, i) => (
            <details key={w.skillId} open={i === 0} className="group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-2">
                <span className="text-slate-400 transition group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90">›</span>
                <span className="flex-1 font-semibold">{skillLabel(skill(w.skillId), lang)}</span>
                <Badge color={bandColor.weakness}>{t('band.weakness')} · {Math.round(w.pct)}%</Badge>
              </summary>
              <StrategyList skillId={w.skillId} limit={3} />
              {onCreatePlan && <button className="btn-soft mt-3 w-full" onClick={() => onCreatePlan(w.skillId)}>{t('analysis.createPlan')}</button>}
            </details>
          ))}
        </div>
      )}
    </>
  );
}
