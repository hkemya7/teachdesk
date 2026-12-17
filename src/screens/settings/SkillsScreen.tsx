import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Skill } from '../../db/types';
import { Badge, Header, Page, Sheet, Field } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';

/** Edit the skill list (used to tag questions) and each skill's strategy library. */
export function SkillsScreen() {
  const { t, lang } = useT();
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) ?? [];
  const strategies = useLiveQuery(() => db.strategies.toArray(), []) ?? [];
  const [openId, setOpenId] = useState<number | null>(null);
  const [newStrategy, setNewStrategy] = useState<{ skillId: number; title: string; steps: string } | null>(null);

  const addSkill = async () => {
    const name = prompt(t('settings.skillName'))?.trim();
    if (!name) return;
    if (skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    await db.skills.add({ name, order: (skills[skills.length - 1]?.order ?? 0) + 1 });
  };
  const update = (s: Skill, patch: Partial<Skill>) => db.skills.update(s.id!, patch);

  return (
    <>
      <Header back="/settings" title={t('settings.skills')} />
      <Page>
        <p className="mb-3 text-sm text-slate-500">{t('settings.skillsHelp')}</p>
        <div className="space-y-3">
          {skills.map((s) => {
            const mine = strategies.filter((x) => x.skillId === s.id);
            const isOpen = openId === s.id;
            return (
              <div key={s.id} className={`card ${s.archived ? 'opacity-50' : ''}`}>
                <button className="flex w-full items-center gap-2 text-start" onClick={() => setOpenId(isOpen ? null : s.id!)}>
                  <span className="flex-1 font-semibold">{skillLabel(s, lang)}</span>
                  {s.ccStandard && <Badge>{s.ccStandard}</Badge>}
                  <Badge color="teal">{mine.length}</Badge>
                  <Icon name="chevron" className={`h-5 w-5 text-slate-400 transition ${isOpen ? 'rotate-90' : 'rtl:rotate-180'}`} />
                </button>
                {isOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <input className="input" aria-label={t('settings.skillName')} defaultValue={s.name}
                        onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && update(s, { name: e.target.value.trim() })} />
                      <input className="input" placeholder={t('settings.standard')} defaultValue={s.ccStandard ?? ''}
                        onBlur={(e) => update(s, { ccStandard: e.target.value.trim() || undefined })} />
                    </div>
                    <ul className="space-y-2">
                      {mine.map((st) => (
                        <li key={st.id} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                          <div className="flex items-start gap-2">
                            <span className="flex-1 font-medium" dir="auto">{st.title}</span>
                            {st.builtIn ? <Badge>{t('settings.builtIn')}</Badge> : null}
                            <button className="text-rose-600" aria-label={t('common.delete')} onClick={() => confirm(t('common.confirmDelete')) && db.strategies.delete(st.id!)}>
                              <Icon name="trash" className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="mt-1 text-slate-600 dark:text-slate-300" dir="auto">{st.steps}</p>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-2">
                      <button className="btn-soft flex-1" onClick={() => setNewStrategy({ skillId: s.id!, title: '', steps: '' })}>
                        <Icon name="plus" className="h-5 w-5" />{t('settings.addStrategy')}
                      </button>
                      <button className="btn-soft" onClick={() => update(s, { archived: !s.archived })}>
                        {s.archived ? t('settings.showSkill') : t('settings.hideSkill')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button className="btn-primary mt-4 w-full" onClick={addSkill}><Icon name="plus" className="h-5 w-5" />{t('settings.addSkill')}</button>
      </Page>

      <Sheet open={!!newStrategy} onClose={() => setNewStrategy(null)} title={t('settings.addStrategy')}
        footer={<>
          <button className="btn-soft flex-1" onClick={() => setNewStrategy(null)}>{t('common.cancel')}</button>
          <button className="btn-primary flex-1" disabled={!newStrategy?.title.trim()} onClick={async () => {
            if (!newStrategy) return;
            await db.strategies.add({ skillId: newStrategy.skillId, title: newStrategy.title.trim(), steps: newStrategy.steps.trim(), builtIn: 0 });
            setNewStrategy(null);
          }}>{t('common.save')}</button>
        </>}>
        {newStrategy && (
          <>
            <Field label={t('settings.strategyTitle')}>
              <input className="input auto-dir" autoFocus value={newStrategy.title} onChange={(e) => setNewStrategy({ ...newStrategy, title: e.target.value })} />
            </Field>
            <Field label={t('settings.strategySteps')}>
              <textarea className="input auto-dir min-h-[120px]" value={newStrategy.steps} onChange={(e) => setNewStrategy({ ...newStrategy, steps: e.target.value })} />
            </Field>
          </>
        )}
      </Sheet>
    </>
  );
}
