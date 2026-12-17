import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Template } from '../../db/types';
import { Field, Header, Page, Segmented, Sheet } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { PLACEHOLDERS } from '../../db/messageTemplates';

/** Edit the parent-message templates (English and Arabic). */
export function TemplatesScreen() {
  const { t } = useT();
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  const [edit, setEdit] = useState<Template | null>(null);
  const list = useLiveQuery(() => db.templates.where('kind').equals('parent-msg').filter((x) => x.lang === lang).toArray(), [lang]) ?? [];

  const save = async () => {
    if (!edit || !edit.title.trim()) return;
    await db.templates.put({ ...edit, title: edit.title.trim() });
    setEdit(null);
  };
  const remove = async () => {
    if (edit?.id && confirm(t('common.confirmDelete'))) { await db.templates.delete(edit.id); setEdit(null); }
  };

  return (
    <>
      <Header back="/settings" title={t('msg.templates')} />
      <Page>
        <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} />
        <div className="list mt-3">
          {list.map((x) => (
            <button key={x.id} className="row" onClick={() => setEdit(x)}>
              <span className="auto-dir flex-1 font-medium">{x.title}</span>
              <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
            </button>
          ))}
        </div>
        <button className="btn-primary mt-3 w-full" onClick={() => setEdit({ kind: 'parent-msg', lang, title: '', body: lang === 'ar' ? 'حضرة {parent} المحترم،\n\n\n\nمع خالص التحية،\n{teacher}' : 'Dear {parent},\n\n\n\nKind regards,\n{teacher}' })}>
          <Icon name="plus" className="h-5 w-5" />{t('msg.newTemplate')}
        </button>
        <p className="mt-4 text-xs text-slate-500">{t('msg.placeholders')} {PLACEHOLDERS.map((p) => `{${p}}`).join(' ')}</p>
      </Page>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('common.edit') : t('msg.newTemplate')}
        footer={<>
          {edit?.id && <button className="btn-soft text-rose-600" onClick={remove}>{t('common.delete')}</button>}
          <button className="btn-soft flex-1" onClick={() => setEdit(null)}>{t('common.cancel')}</button>
          <button className="btn-primary flex-1" onClick={save} disabled={!edit?.title.trim()}>{t('common.save')}</button>
        </>}>
        {edit && (
          <>
            <Field label={t('msg.templateTitle')}>
              <input className="input" dir={edit.lang === 'ar' ? 'rtl' : 'ltr'} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            </Field>
            <Field label={t('msg.templateBody')} hint={`${t('msg.placeholders')} ${PLACEHOLDERS.map((p) => `{${p}}`).join(' ')}`}>
              <textarea className="input min-h-[260px]" dir={edit.lang === 'ar' ? 'rtl' : 'ltr'} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
            </Field>
          </>
        )}
      </Sheet>
    </>
  );
}
