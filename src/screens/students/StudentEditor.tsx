import { useEffect, useState } from 'react';
import { db } from '../../db/schema';
import type { SchoolClass, Student } from '../../db/types';
import { Field, Sheet } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { addStudent } from '../../db/repo';

type Form = Omit<Student, 'studentCode'> & { studentCode?: string };

export function StudentEditor({ open, onClose, cls, student }: { open: boolean; onClose: () => void; cls: SchoolClass; student?: Student }) {
  const { t } = useT();
  const blank: Form = { classId: cls.id!, schoolId: '', name: '' };
  const [form, setForm] = useState<Form>(student ?? blank);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setForm(student ?? blank); setError(''); } }, [open, student?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const save = async () => {
    const row = { ...form, name: form.name.trim(), schoolId: form.schoolId.trim() };
    if (!row.name) return;
    // Duplicate check on Student ID within the class.
    if (row.schoolId) {
      const dup = await db.students.where('classId').equals(cls.id!).filter((s) => s.schoolId === row.schoolId && s.id !== row.id).count();
      if (dup) { setError(t('student.duplicateId')); return; }
    }
    if (row.id) await db.students.put(row as Student);
    else await addStudent(row, cls.name);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={student ? t('student.edit') : t('student.add')}
      footer={<>
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save} disabled={!form.name.trim()}>{t('common.save')}</button>
      </>}>
      <Field label={t('student.name')}>
        <input className="input auto-dir" autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label={`${t('student.nameAr')} (${t('common.optional')})`}>
        <input className="input" dir="rtl" value={form.nameAr ?? ''} onChange={(e) => set({ nameAr: e.target.value })} />
      </Field>
      <Field label={t('student.id')}>
        <input className="input" inputMode="numeric" value={form.schoolId} onChange={(e) => { set({ schoolId: e.target.value }); setError(''); }} />
        {error && <span className="mt-1 block text-sm text-rose-600">{error}</span>}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('student.parentName')}>
          <input className="input auto-dir" value={form.parentName ?? ''} onChange={(e) => set({ parentName: e.target.value })} />
        </Field>
        <Field label={t('student.parentPhone')}>
          <input className="input" type="tel" dir="ltr" value={form.parentPhone ?? ''} onChange={(e) => set({ parentPhone: e.target.value })} />
        </Field>
      </div>
      {student?.studentCode && <p className="text-xs text-slate-500">{t('student.code')}: {student.studentCode}</p>}
    </Sheet>
  );
}
