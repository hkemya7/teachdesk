import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { showWelcomeGuide } from '../onboarding/WelcomeGuide';
import { setSetting, useSettings, type QuickTag } from '../../db/settings';
import { clearDemoData, loadDemoData } from '../../db/demoData';
import { Header, Page, Segmented, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';

/** Number field that saves when you leave it, so typing "75" isn't clamped after the "7". */
function NumberSetting({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const n = Number(text); if (Number.isFinite(n) && text !== '') onCommit(Math.round(n)); else setText(String(value)); };
  return (
    <label><span className="label">{label}</span>
      <input className="input" type="number" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)}
        onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></label>
  );
}

export function SettingsScreen() {
  const { t } = useT();
  const s = useSettings();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(false)); }, []);

  const updateTag = (i: number, patch: Partial<QuickTag>) =>
    setSetting('quickTags', s.quickTags.map((tag, j) => (j === i ? { ...tag, ...patch } : tag)));
  const removeTag = (i: number) => setSetting('quickTags', s.quickTags.filter((_, j) => j !== i));
  const addTag = () => setSetting('quickTags', [...s.quickTags, { id: `tag-${Date.now()}`, label: 'New tag', labelAr: '', tone: 'positive' }]);

  const demo = async (load: boolean) => {
    setBusy(true);
    if (load) { await loadDemoData(); toast(t('settings.demoLoaded')); }
    else { await clearDemoData(); toast(t('settings.demoCleared')); }
    setBusy(false);
  };

  return (
    <>
      <Header title={t('settings.title')} subtitle={`TeachDesk v${__APP_VERSION__}`} />
      <Page>
        {/* Help: reopen the welcome guide or bring back hidden tips. */}
        <div className="mb-4 grid grid-cols-2 gap-3">
          <button className="card flex flex-col items-start gap-2 text-start transition hover:shadow-lift" onClick={showWelcomeGuide}>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200"><Icon name="sparkles" className="h-5 w-5" /></span>
            <span className="text-sm font-semibold">{t('guide.open')}</span>
          </button>
          <button className="card flex flex-col items-start gap-2 text-start transition hover:shadow-lift" onClick={async () => { await setSetting('dismissedTips', []); await setSetting('hideGettingStarted', false); toast(t('tips.restored')); }}>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">💡</span>
            <span className="text-sm font-semibold">{t('tips.showAgain')}</span>
          </button>
        </div>
        {/* Data safety first: backup and app lock. */}
        <div className="grid gap-3">
          <Link to="/settings/backup" className="card flex items-center gap-3">
            <Icon name="shield" className="h-6 w-6 text-brand-700" />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{t('backup.title')}</div>
              <div className="truncate text-xs text-slate-500">{s.lastBackupAt ? t('backup.last', { d: s.lastBackupAt.slice(0, 10) }) : t('backup.never')}</div>
            </div>
            <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
          </Link>
          <Link to="/settings/security" className="card flex items-center gap-3">
            <Icon name="check" className="h-6 w-6 text-brand-700" />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{t('lock.title')}</div>
              <div className="text-xs text-slate-500">{s.security ? t('lock.on', { n: s.security.pinLength }) : t('lock.off')}</div>
            </div>
            <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
          </Link>
        </div>

        <p className="section-title">{t('settings.you')}</p>
        <div className="card grid grid-cols-2 gap-3">
          <label><span className="label">{t('settings.teacherName')}</span>
            <input className="input" defaultValue={s.teacherName} placeholder="Mr. Ahmad" onBlur={(e) => setSetting('teacherName', e.target.value.trim())} /></label>
          <label><span className="label">{t('settings.teacherNameAr')}</span>
            <input className="input" dir="rtl" defaultValue={s.teacherNameAr} placeholder="أ. أحمد" onBlur={(e) => setSetting('teacherNameAr', e.target.value.trim())} /></label>
        </div>
        <div className="mt-3 grid gap-3">
          <Link to="/settings/templates" className="card flex items-center gap-3">
            <Icon name="note" className="h-6 w-6 text-brand-700" />
            <span className="flex-1 font-medium">{t('msg.templates')}</span>
            <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
          </Link>
          <Link to="/settings/ai" className="card flex items-center gap-3">
            <Icon name="star" className="h-6 w-6 text-brand-700" />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{t('ai.settingsTitle')}</div>
              <div className="text-xs text-slate-500">{s.aiEnabled ? t('ai.on') : t('ai.off')}</div>
            </div>
            <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
          </Link>
        </div>

        <p className="section-title">{t('settings.language')}</p>
        <Segmented value={s.language} onChange={(v) => setSetting('language', v)}
          options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} />

        <p className="section-title">{t('settings.theme')}</p>
        <Segmented value={s.theme} onChange={(v) => setSetting('theme', v)} options={[
          { value: 'system', label: t('settings.system') }, { value: 'light', label: t('settings.light') }, { value: 'dark', label: t('settings.dark') },
        ]} />

        <p className="section-title">{t('settings.thresholds')}</p>
        <div className="card">
          <div className="grid grid-cols-3 gap-3">
            <NumberSetting label={t('settings.developingMin')} value={s.developingMin}
              onCommit={(n) => setSetting('developingMin', Math.max(0, Math.min(s.strengthMin - 1, n)))} />
            <NumberSetting label={t('settings.strengthMin')} value={s.strengthMin}
              onCommit={(n) => setSetting('strengthMin', Math.min(100, Math.max(s.developingMin + 1, n)))} />
            <NumberSetting label={t('settings.failBelow')} value={s.failBelow}
              onCommit={(n) => setSetting('failBelow', Math.max(0, Math.min(100, n)))} />
          </div>
          <p className="mt-2 text-xs text-slate-500">{t('settings.rulesHelp')}</p>
          <label className="mt-3 flex items-start gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-700" checked={s.gamesInMastery} onChange={(e) => setSetting('gamesInMastery', e.target.checked)} />
            <span className="text-sm"><span className="font-medium">{t('settings.gamesInMastery')}</span><span className="mt-0.5 block text-xs text-slate-500">{t('settings.gamesInMasteryHint')}</span></span>
          </label>
        </div>

        <p className="section-title">{t('rubric.library')}</p>
        <Link to="/rubrics" className="card flex items-center gap-3">
          <Icon name="table" className="h-6 w-6 text-brand-700" />
          <span className="flex-1 text-sm">{t('rubric.libraryHelp')}</span>
          <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
        </Link>

        <p className="section-title">{t('settings.skills')}</p>
        <Link to="/settings/skills" className="card flex items-center gap-3">
          <Icon name="chart" className="h-6 w-6 text-brand-700" />
          <span className="flex-1 text-sm">{t('settings.skillsHelp')}</span>
          <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
        </Link>

        <p className="section-title">{t('settings.quickTags')}</p>
        <div className="card space-y-3">
          {s.quickTags.map((tag, i) => (
            <div key={tag.id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3 last:border-0 dark:border-slate-800">
              <button onClick={() => updateTag(i, { tone: tag.tone === 'positive' ? 'concern' : 'positive' })}
                className={`h-11 w-11 shrink-0 rounded-full text-lg font-bold text-white ${tag.tone === 'positive' ? 'bg-emerald-600' : 'bg-rose-600'}`}>
                {tag.tone === 'positive' ? '+' : '−'}
              </button>
              <input className="input min-w-[120px] flex-1" aria-label={t('settings.tagLabel')} value={tag.label} onChange={(e) => updateTag(i, { label: e.target.value })} />
              <input className="input min-w-[120px] flex-1" dir="rtl" aria-label={t('settings.tagLabelAr')} placeholder={t('settings.tagLabelAr')} value={tag.labelAr} onChange={(e) => updateTag(i, { labelAr: e.target.value })} />
              <button className="btn-icon text-rose-600" onClick={() => removeTag(i)} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>
            </div>
          ))}
          <button className="btn-soft w-full" onClick={addTag}><Icon name="plus" className="h-5 w-5" />{t('settings.addTag')}</button>
        </div>

        <p className="section-title">{t('settings.storage')}</p>
        <div className={`card text-sm ${persisted ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
          {persisted === null ? '…' : persisted ? t('settings.persisted') : t('settings.notPersisted')}
        </div>

        <p className="section-title">{t('settings.demo')}</p>
        <div className="card">
          <p className="mb-3 text-sm text-slate-500">{t('settings.demoHelp')}</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy} onClick={() => demo(true)}>{t('settings.loadDemo')}</button>
            <button className="btn-soft flex-1" disabled={busy || !s.demo} onClick={() => demo(false)}>{t('settings.clearDemo')}</button>
          </div>
        </div>

        <p className="section-title">{t('settings.danger')}</p>
        <div className="card">
          <p className="mb-3 text-sm text-slate-500">{t('settings.eraseHelp')}</p>
          <button className="btn-danger w-full" onClick={async () => {
            if (prompt(t('lock.typeErase'))?.trim().toUpperCase() !== 'ERASE') return;
            const { eraseAllData } = await import('../../io/backup');
            await eraseAllData();
            location.reload();
          }}>{t('lock.eraseAll')}</button>
        </div>

        <p className="section-title">{t('settings.about')}</p>
        <div className="card text-sm text-slate-500">
          <p>{t('settings.aboutText')}</p>
          <p className="mt-1">{t('settings.version')} {__APP_VERSION__}</p>
        </div>
      </Page>
    </>
  );
}
