import { useEffect, useState } from 'react';
import { Field, Header, Page, toast } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { setSetting, useSettings } from '../../db/settings';

/** Settings → AI analysis: on/off, your own API key (stored on this device only), model. */
export function AiSettingsScreen() {
  const { t } = useT();
  const s = useSettings();
  const [key, setKey] = useState(s.aiKey);
  const [model, setModel] = useState(s.aiModel);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  useEffect(() => { setKey(s.aiKey); setModel(s.aiModel); }, [s.aiKey, s.aiModel]);

  const save = async () => {
    await setSetting('aiKey', key.trim());
    await setSetting('aiModel', model.trim() || 'claude-opus-5-5');
    toast(t('ai.saved'));
  };
  const test = async () => {
    setTesting(true);
    try {
      const { testConnection } = await import('../../ai/anthropic');
      await testConnection(key.trim(), model.trim() || 'claude-opus-5-5');
      await save();
      toast(t('ai.testOk'));
    } catch (e) {
      toast(t(`ai.err.${(e as { kind?: 'offline' | 'auth' | 'rate' | 'model' | 'refusal' | 'other' }).kind ?? 'other'}`));
    } finally { setTesting(false); }
  };

  return (
    <>
      <Header back="/settings" title={t('ai.settingsTitle')} />
      <Page>
        <div className="card mb-4 text-sm text-slate-600 dark:text-slate-300">
          <p className="mb-2">{t('ai.about1')}</p>
          <p className="mb-2">{t('ai.about2')}</p>
          <p>{t('ai.about3')}</p>
        </div>
        <label className="card mb-4 flex items-center gap-3">
          <input type="checkbox" className="h-6 w-6 accent-brand-700" checked={s.aiEnabled} onChange={(e) => setSetting('aiEnabled', e.target.checked)} />
          <span className="font-medium">{t('ai.enable')}</span>
        </label>
        {s.aiEnabled && (
          <div className="card">
            <Field label={t('ai.key')} hint={t('ai.keyHint')}>
              <div className="flex gap-2">
                <input className="input flex-1" dir="ltr" type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} />
                <button className="btn-soft" onClick={() => setShow(!show)}>{show ? t('ai.hide') : t('ai.show')}</button>
              </div>
            </Field>
            <Field label={t('ai.model')} hint={t('ai.modelHint')}>
              <input className="input" dir="ltr" list="ai-models" value={model} onChange={(e) => setModel(e.target.value)} />
              <datalist id="ai-models">
                <option value="claude-opus-5-5" />
                <option value="claude-sonnet-5-5" />
                <option value="claude-haiku-5-5" />
              </datalist>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-soft" onClick={save}>{t('common.save')}</button>
              <button className="btn-primary" onClick={test} disabled={!key.trim() || testing}>{testing ? '…' : t('ai.test')}</button>
            </div>
          </div>
        )}
      </Page>
    </>
  );
}
