import { useEffect, useState } from 'react';
import { db } from '../../db/schema';
import type { NoteKind, Student, StudentNote, Tone } from '../../db/types';
import { Field, Segmented, Sheet } from '../../components/ui';
import { MicButton, appendText } from '../../components/MicButton';
import { useT } from '../../i18n/useT';
import { todayISO } from '../../utils/dates';

export function NoteEditor({ open, onClose, student, note }: { open: boolean; onClose: () => void; student: Student; note?: StudentNote }) {
  const { t } = useT();
  const blank: StudentNote = { studentId: student.id!, classId: student.classId, date: todayISO(), kind: 'academic', tone: 'neutral', text: '', tags: [] };
  const [form, setForm] = useState<StudentNote>(note ?? blank);
  useEffect(() => { if (open) setForm(note ?? blank); }, [open, note?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<StudentNote>) => setForm((f) => ({ ...f, ...p }));

  const save = async () => {
    if (!form.text.trim()) return;
    await db.notes.put({ ...form, text: form.text.trim() });
    onClose();
  };
  const remove = async () => {
    if (note?.id && confirm(t('common.confirmDelete'))) { await db.notes.delete(note.id); onClose(); }
  };

  return (
    <Sheet open={open} onClose={onClose} title={note ? t('note.edit') : t('note.add')}
      footer={<>
        {note && <button className="btn-soft text-rose-600" onClick={remove}>{t('common.delete')}</button>}
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save} disabled={!form.text.trim()}>{t('common.save')}</button>
      </>}>
      <div className="mb-4">
        <span className="label">{t('note.kind')}</span>
        <Segmented<NoteKind> value={form.kind} onChange={(kind) => set({ kind })}
          options={[{ value: 'academic', label: t('note.academic') }, { value: 'behavior', label: t('note.behavior') }]} />
      </div>
      <div className="mb-4">
        <span className="label">{t('note.tone')}</span>
        <Segmented<Tone> value={form.tone} onChange={(tone) => set({ tone })}
          options={[{ value: 'positive', label: t('note.positive') }, { value: 'neutral', label: t('note.neutral') }, { value: 'concern', label: t('note.concern') }]} />
      </div>
      <div className="mb-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="label mb-0">{t('note.text')}</span>
          <MicButton onText={(x) => set({ text: appendText(form.text, x) })} />
        </div>
        <textarea className="input auto-dir min-h-[130px]" autoFocus value={form.text} onChange={(e) => set({ text: e.target.value })} />
      </div>
      <Field label={t('common.date')}>
        <input type="date" className="input" value={form.date} onChange={(e) => set({ date: e.target.value || todayISO() })} />
      </Field>
    </Sheet>
  );
}
