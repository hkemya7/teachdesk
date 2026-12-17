import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { GroupKind, GroupSet } from '../../db/types';
import { Badge, Segmented, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { niceDate, todayISO } from '../../utils/dates';
import { mixedGroups, needGroups, overallLevel, randomGroups, type MadeGroups } from '../../classmode/groups';
import type { ToolProps } from './types';

/** Random, mixed-ability or same-need groups. Groups can be saved and reused (also as teams). */
export function GroupsTool(p: ToolProps) {
  const { t, lang } = useT();
  const skills = useLiveQuery(() => db.skills.toArray(), []) ?? [];
  const [kind, setKind] = useState<GroupKind>('random');
  const [size, setSize] = useState(4);
  const [made, setMade] = useState<(MadeGroups & { kind: GroupKind; size: number }) | null>(null);
  const [viewId, setViewId] = useState<number | null>(null);
  // With nothing new on screen, show the saved set that is used as teams.
  const viewing = p.groupSets.find((g) => g.id === (viewId ?? (made ? null : p.state.activeGroupSetId))) ?? null;
  const shown: MadeGroups | null = viewing ?? made;

  const ids = p.students.map((s) => s.id!).filter((id) => !(p.skipAbsent && p.absent.includes(id)));
  const make = () => {
    if (!ids.length) return;
    const by = p.byStudent ?? new Map();
    const g = kind === 'random' ? randomGroups(ids, size)
      : kind === 'mixed' ? mixedGroups(ids, (id) => overallLevel(by.get(id)), size)
      : needGroups(ids, by, size);
    setMade({ ...g, kind, size });
    setViewId(null);
  };
  const kindName = (k: GroupKind) => t(k === 'random' ? 'cm.random' : k === 'mixed' ? 'cm.mixed' : 'cm.need');
  const save = async () => {
    if (!made) return;
    const name = `${kindName(made.kind)} · ${t('cm.ofN', { n: made.size })} · ${niceDate(todayISO(), lang)}`;
    const id = await db.groupSets.add({ classId: p.classId, name, kind: made.kind, groups: made.groups, skillIds: made.skillIds, createdAt: new Date().toISOString() });
    await p.update({ activeGroupSetId: id });
    setMade(null);
    setViewId(id);
    toast(t('cm.groupsSaved'));
  };
  const remove = async (g: GroupSet) => {
    if (!confirm(t('cm.deleteGroups'))) return;
    await db.groupSets.delete(g.id!);
    if (p.state.activeGroupSetId === g.id) await p.update({ activeGroupSetId: undefined });
    setViewId(null);
  };

  return (
    <div>
      {!p.projector && <TipCard id="cm-groups" title={t('tips.cmGroups.title')}>{t('tips.cmGroups.body')}</TipCard>}

      {!p.projector && (
        <div className="card mb-4">
          <Segmented<GroupKind> value={kind} onChange={setKind} options={[
            { value: 'random', label: t('cm.random') }, { value: 'mixed', label: t('cm.mixed') }, { value: 'need', label: t('cm.need') },
          ]} />
          <p className="mt-2 text-xs text-slate-500">{t(kind === 'random' ? 'cm.randomHint' : kind === 'mixed' ? 'cm.mixedHint' : 'cm.needHint')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium">{t('cm.groupSize')}</span>
            <button className="btn-soft h-11 w-11 !px-0" onClick={() => setSize(Math.max(2, size - 1))} aria-label="−">−</button>
            <span className="w-6 text-center text-lg font-bold tabular-nums">{size}</span>
            <button className="btn-soft h-11 w-11 !px-0" onClick={() => setSize(Math.min(10, size + 1))} aria-label="+">+</button>
            <button className="btn-primary ms-auto" onClick={make}><Icon name="refresh" className="h-5 w-5" />{t('cm.makeGroups')}</button>
          </div>
          {p.skipAbsent && p.absent.length > 0 && <p className="mt-2 text-xs text-slate-500">{t('cm.absentLeftOut', { n: p.absent.length })}</p>}
        </div>
      )}

      {shown ? (
        <>
          {!p.projector && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex-1 font-semibold">{viewing ? viewing.name : t('cm.newGroups')}</span>
              {viewing && p.state.activeGroupSetId === viewing.id && <Badge color="teal">{t('cm.activeTeams')}</Badge>}
              {viewing && p.state.activeGroupSetId !== viewing.id && <button className="btn-soft !min-h-[38px] text-sm" onClick={() => p.update({ activeGroupSetId: viewing.id })}>{t('cm.useAsTeams')}</button>}
              {viewing && <button className="btn-icon text-rose-600" onClick={() => remove(viewing)} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>}
              {made && !viewing && <button className="btn-tint !min-h-[38px] text-sm" onClick={save}>{t('cm.saveGroups')}</button>}
            </div>
          )}
          <div className={`grid gap-3 ${p.projector ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
            {shown.groups.map((members, i) => {
              const skillId = shown.skillIds?.[i];
              return (
                <div key={i} className="card">
                  <div className="mb-2 flex items-center gap-2">
                    <span className={`font-bold ${p.projector ? 'text-3xl' : 'text-lg'}`}>{t('cm.groupN', { n: i + 1 })}</span>
                    {/* The weak skill is a private label: never shown on the projector. */}
                    {!p.projector && skillId != null && <Badge color="amber">{skillLabel(skills.find((s) => s.id === skillId), lang)}</Badge>}
                    {!p.projector && skillId === null && <Badge>{t('cm.mixedGroup')}</Badge>}
                  </div>
                  <ul className={p.projector ? 'space-y-1 text-2xl' : 'space-y-0.5'}>
                    {members.map((id) => <li key={id} className="auto-dir">{p.nameOf(id)}</li>)}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      ) : <p className={`py-6 text-center text-slate-500 ${p.projector ? 'text-2xl' : 'text-sm'}`}>{t(p.projector ? 'cm.groupsNoneProjector' : 'cm.groupsEmpty')}</p>}

      {!p.projector && p.groupSets.length > 0 && (
        <>
          <p className="section-title">{t('cm.savedGroups')}</p>
          <div className="list">
            {p.groupSets.map((g) => (
              <button key={g.id} className="row" onClick={() => { setViewId(g.id!); setMade(null); }}>
                <Icon name="users" className="h-5 w-5 text-slate-400" />
                <span className="flex-1 truncate">{g.name}</span>
                <span className="text-xs text-slate-500">{t('cm.groupsN', { n: g.groups.length })}</span>
                {p.state.activeGroupSetId === g.id && <Badge color="teal">{t('cm.activeTeams')}</Badge>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
