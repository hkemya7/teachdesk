import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../db/schema';
import type { SchoolClass } from '../../db/types';
import { Field, Sheet } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { academicYearFor } from '../../db/seed';

export function ClassEditor({ open, onClose, cls }: { open: boolean; onClose: () => void; cls?: SchoolClass }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const blank: SchoolClass = { name: '', subject: 'English', academicYear: academicYearFor() };
  const [form, setForm] = useState<SchoolClass>(cls ?? blank);
  useEffect(() => { if (open) setForm(cls ?? blank); }, [open, cls?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const row = { ...form, name: form.name.trim() };
    if (!row.name) return;
    if (row.id) { await db.classes.put(row); onClose(); return; }
    const id = await db.classes.add(row);
    onClose();
    nav(`/classes/${id}`);
  };

  return (
    <Sheet open={open} onClose={onClose} title={cls ? t('classes.edit') : t('classes.new')}
      footer={<>
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save} disabled={!form.name.trim()}>{t('common.save')}</button>
      </>}>
      <Field label={t('classes.name')}>
        <input className="input" autoFocus placeholder="7A" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label={t('classes.subject')}>
        <input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      </Field>
      <div className="mb-4">
        <span className="label">{t('classes.days')}</span>
        <div className="flex flex-wrap gap-1.5">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => {
            const on = form.days?.includes(d) ?? false;
            return <button key={d} type="button" className={on ? 'chip-on' : 'chip-off'} onClick={() => setForm({ ...form, days: on ? (form.days ?? []).filter((x) => x !== d) : [...(form.days ?? []), d].sort() })}>{dayName(d, lang)}</button>;
          })}
        </div>
        <span className="mt-1 block text-xs text-slate-500">{t('classes.daysHint')}</span>
      </div>
      <Field label={t('classes.year')}>
        <input className="input" placeholder="2026-2027" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
      </Field>
    </Sheet>
  );
}

/** Short weekday name (Sun, Mon… / الأحد، الإثنين…) for 0 = Sunday … 6 = Saturday. */
export function dayName(d: number, lang: 'en' | 'ar') {
  const date = new Date(2026, 0, 4 + d); // 4 Jan 2026 is a Sunday
  return date.toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { weekday: 'short' });
}
