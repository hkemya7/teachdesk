import { useState } from 'react';
import { TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { sounds } from '../../classmode/sound';
import type { ScoreTeam } from '../../db/types';
import { defaultTeams } from './state';
import type { ToolProps } from './types';

const TEAM_COLORS = [
  'from-sky-500 to-sky-600', 'from-rose-500 to-rose-600', 'from-amber-500 to-amber-600', 'from-emerald-500 to-emerald-600',
  'from-violet-500 to-violet-600', 'from-brand-500 to-brand-600', 'from-orange-500 to-orange-600', 'from-indigo-500 to-indigo-600',
];

/** Team points with + / −, for any activity. Saved per class. */
export function ScoreTool(p: ToolProps) {
  const { t } = useT();
  const teams = p.state.teams;
  const save = (next: ScoreTeam[]) => p.update({ teams: next });
  const add = (id: string, d: number) => {
    void save(teams.map((x) => (x.id === id ? { ...x, points: Math.max(0, x.points + d) } : x)));
    if (d > 0 && p.state.sound) sounds.plus();
  };
  const activeSet = p.groupSets.find((g) => g.id === p.state.activeGroupSetId);
  const top = Math.max(...teams.map((x) => x.points));

  return (
    <div>
      {!p.projector && <TipCard id="cm-score" title={t('tips.cmScore.title')}>{t('tips.cmScore.body')}</TipCard>}

      <div className={`grid gap-3 ${teams.length <= 2 ? 'grid-cols-2' : teams.length <= 4 ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {teams.map((team, i) => (
          <div key={team.id} className={`flex flex-col items-center rounded-3xl bg-gradient-to-b p-4 text-white shadow-soft ${TEAM_COLORS[i % TEAM_COLORS.length]}`}>
            {p.projector ? <span className="text-2xl font-bold">{team.name}</span> : (
              <TeamName key={team.name} name={team.name} label={t('cm.teamName')}
                onSave={(name) => save(teams.map((x) => (x.id === team.id ? { ...x, name } : x)))} />
            )}
            <span className="my-2 font-bold tabular-nums leading-none" style={{ fontSize: p.projector ? 'clamp(4rem, 10vw, 9rem)' : '3.5rem' }}>
              {team.points}{team.points === top && top > 0 && <span className="ms-1 align-top text-2xl">★</span>}
            </span>
            <div className="flex w-full gap-2">
              <button className="btn flex-1 bg-white/20 text-2xl text-white hover:bg-white/30" onClick={() => add(team.id, -1)} aria-label={`${team.name} −1`}>−</button>
              <button className="btn flex-[2] bg-white text-2xl text-slate-900 hover:bg-white/90" onClick={() => add(team.id, 1)} aria-label={`${team.name} +1`}>+</button>
            </div>
          </div>
        ))}
      </div>

      {!p.projector && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="chip-off" onClick={() => save([...teams, { id: `t${Date.now()}`, name: `Team ${teams.length + 1}`, points: 0 }])} disabled={teams.length >= 8}>
            <Icon name="plus" className="h-4 w-4" />{t('cm.addTeam')}
          </button>
          <button className="chip-off" onClick={() => save(teams.slice(0, -1))} disabled={teams.length <= 2}>{t('cm.removeTeam')}</button>
          <button className="chip-off" onClick={() => { if (confirm(t('cm.resetScoresConfirm'))) void save(teams.map((x) => ({ ...x, points: 0 }))); }}>
            <Icon name="refresh" className="h-4 w-4" />{t('cm.resetScores')}
          </button>
          {activeSet && (
            <button className="chip-off" onClick={() => save(activeSet.groups.slice(0, 8).map((_, i) => ({ id: `g${i + 1}`, name: t('cm.groupN', { n: i + 1 }), points: 0 })))}>
              <Icon name="users" className="h-4 w-4" />{t('cm.teamsFromGroups')}
            </button>
          )}
          {!activeSet && teams.length !== 4 && <button className="chip-off" onClick={() => save(defaultTeams())}>{t('cm.fourTeams')}</button>}
        </div>
      )}
    </div>
  );
}

/** Team name, edited locally and saved when the field loses focus (or on Return). */
function TeamName({ name, label, onSave }: { name: string; label: string; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);
  const commit = () => { const v = value.trim(); if (v && v !== name) onSave(v); else setValue(name); };
  return (
    <input className="w-full rounded-xl bg-white/15 px-2 py-1 text-center text-lg font-bold text-white placeholder:text-white/60 focus:bg-white/25 focus:outline-none"
      value={value} aria-label={label} onChange={(e) => setValue(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}
