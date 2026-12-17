import { useEffect, useRef, useState } from 'react';
import { Field, Header, Page, Sheet, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { useSettings } from '../../db/settings';
import { niceDate, daysFromToday } from '../../utils/dates';
import { shareOrDownload } from '../../io/share';
import { useThresholds } from '../../analysis/useAnalysis';
import type { BackupPreview } from '../../io/backup';

/** Back up everything to one file, restore from a file, and export everything to Excel. */
export function BackupScreen() {
  const { t, lang } = useT();
  const { lastBackupAt } = useSettings();
  const th = useThresholds();
  const [usePassword, setUsePassword] = useState(false);
  const [pw, setPw] = useState({ a: '', b: '' });
  const [busy, setBusy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePw, setRestorePw] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(false)); }, []);

  const age = lastBackupAt ? -daysFromToday(lastBackupAt.slice(0, 10)) : null;
  const pwOk = !usePassword || (pw.a.length >= 4 && pw.a === pw.b);

  const backup = async () => {
    setBusy(true);
    try {
      const { createBackup } = await import('../../io/backup');
      const { blob, filename } = await createBackup(usePassword ? pw.a : undefined);
      await shareOrDownload(blob, filename);
      toast(t('backup.done'));
    } finally { setBusy(false); }
  };

  const openFile = async (f: File | undefined, password?: string) => {
    if (!f) return;
    setRestoreFile(f);
    setError('');
    const { readBackup, NeedsPassword, WrongPassword } = await import('../../io/backup');
    try {
      setPreview(await readBackup(f, password));
      setNeedPw(false);
    } catch (e) {
      if (e instanceof NeedsPassword) setNeedPw(true);
      else if (e instanceof WrongPassword) { setNeedPw(true); setError(t('backup.wrongPw')); }
      else setError(t('backup.notBackup'));
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const restore = async () => {
    if (!preview || !confirm(t('backup.confirmRestore'))) return;
    setBusy(true);
    const { restoreBackup } = await import('../../io/backup');
    await restoreBackup(preview);
    toast(t('backup.restored'));
    setTimeout(() => location.reload(), 800); // reload so every screen picks up the restored data
  };

  const excelAll = async () => {
    toast(t('excel.preparing'));
    const { exportAllWorkbook } = await import('../../io/excel');
    const { blob, filename } = await exportAllWorkbook(lang, th);
    await shareOrDownload(blob, filename);
  };

  const total = preview ? Object.entries(preview.counts).filter(([k]) => k !== 'settings').reduce((a, [, n]) => a + n, 0) : 0;

  return (
    <>
      <Header back="/settings" title={t('backup.title')} />
      <Page>
        <div className={`card mb-4 ${age === null || age >= 7 ? 'bg-amber-50 ring-amber-200 dark:bg-amber-950 dark:ring-amber-900' : ''}`}>
          <div className="flex items-center gap-3">
            <Icon name="shield" className={`h-8 w-8 ${age === null || age >= 7 ? 'text-amber-600' : 'text-emerald-600'}`} />
            <div className="text-sm">
              <div className="font-semibold">{lastBackupAt ? t('backup.last', { d: niceDate(lastBackupAt.slice(0, 10), lang, true) }) : t('backup.never')}</div>
              <div className="text-slate-500">{t('backup.why')}</div>
            </div>
          </div>
        </div>

        <p className="section-title">{t('backup.make')}</p>
        <div className="card">
          <label className="mb-3 flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={usePassword} onChange={(e) => setUsePassword(e.target.checked)} />
            <span className="text-sm">{t('backup.usePassword')}</span>
          </label>
          {usePassword && (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('backup.password')}><input className="input" type="password" autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
              <Field label={t('backup.password2')}><input className="input" type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
              <p className="col-span-2 -mt-2 mb-3 text-xs text-amber-700">{t('backup.pwWarning')}</p>
            </div>
          )}
          <button className="btn-primary w-full" disabled={busy || !pwOk} onClick={backup}><Icon name="download" className="h-5 w-5" />{t('backup.now')}</button>
          <p className="mt-2 text-xs text-slate-500">{t('backup.howSave')}</p>
        </div>

        <p className="section-title">{t('backup.restore')}</p>
        <div className="card">
          <p className="mb-3 text-sm text-slate-500">{t('backup.restoreHelp')}</p>
          <input ref={fileRef} type="file" className="hidden" accept=".json,application/json" onChange={(e) => openFile(e.target.files?.[0])} />
          <button className="btn-soft w-full" onClick={() => fileRef.current?.click()}><Icon name="upload" className="h-5 w-5" />{t('backup.choose')}</button>
          {error && !needPw && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        </div>

        <p className="section-title">{t('backup.excel')}</p>
        <div className="card">
          <p className="mb-3 text-sm text-slate-500">{t('backup.excelHelp')}</p>
          <button className="btn-soft w-full" onClick={excelAll}><Icon name="download" className="h-5 w-5" />{t('backup.excelAll')}</button>
        </div>

        <p className="section-title">{t('settings.storage')}</p>
        <div className={`card text-sm ${persisted ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
          {persisted === null ? '…' : persisted ? t('settings.persisted') : t('settings.notPersisted')}
        </div>
      </Page>

      {/* Password for a locked backup */}
      <Sheet open={needPw} onClose={() => setNeedPw(false)} title={t('backup.enterPw')}
        footer={<button className="btn-primary flex-1" disabled={!restorePw} onClick={() => openFile(restoreFile ?? undefined, restorePw)}>{t('backup.unlock')}</button>}>
        <input className="input" type="password" autoFocus value={restorePw} onChange={(e) => setRestorePw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && openFile(restoreFile ?? undefined, restorePw)} />
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
      </Sheet>

      {/* Preview before replacing everything */}
      <Sheet open={!!preview} onClose={() => setPreview(null)} title={t('backup.preview')}
        footer={<>
          <button className="btn-soft flex-1" onClick={() => setPreview(null)}>{t('common.cancel')}</button>
          <button className="btn-danger flex-1" disabled={busy} onClick={restore}>{t('backup.replace')}</button>
        </>}>
        {preview && (
          <>
            <p className="mb-2 text-sm">{t('backup.from', { d: niceDate(preview.exportedAt.slice(0, 10), lang, true) })} · {t('backup.records', { n: total })}</p>
            <ul className="mb-3 grid grid-cols-2 gap-1 text-sm">
              {(['classes', 'students', 'notes', 'tests', 'marks', 'gradeItems', 'grades', 'todos', 'incidents', 'tracker', 'audioClips'] as const).map((k) => (
                <li key={k} className="flex justify-between rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800"><span>{t(`backup.t.${k}`)}</span><span className="tabular-nums">{preview.counts[k] ?? 0}</span></li>
              ))}
            </ul>
            <p className="text-sm font-medium text-rose-600">{t('backup.replaceWarning')}</p>
          </>
        )}
      </Sheet>
    </>
  );
}
