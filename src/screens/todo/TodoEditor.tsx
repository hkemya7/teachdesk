import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Priority, Todo } from '../../db/types';
import { Field, Segmented, Sheet } from '../../components/ui';
import { MicButton, appendText } from '../../components/MicButton';
import { useT } from '../../i18n/useT';
import { todayISO } from '../../utils/dates';
import { displayName } from '../../db/repo';

/** Create or edit a task. Pass `todo` to edit, or `defaults` to prefill a new one. */
export function TodoEditor({ open, onClose, todo, defaults }: { open: boolean; onClose: () => void; todo?: Todo; defaults?: Partial<Todo> }) {
  const { t, lang } = useT();
  const blank: Todo = { title: '', notes: '', dueDate: todayISO(), priority: 'medium', done: 0, createdAt: '', ...defaults };
  const [form, setForm] = useState<Todo>(todo ?? blank);
  useEffect(() => { if (open) setForm(todo ?? blank); }, [open, todo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];
  const students = useLiveQuery(async () => (form.classId ? db.students.where('classId').equals(form.classId).sortBy('name') : []), [form.classId]) ?? [];
  const set = (patch: Partial<Todo>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    if (!form.title.trim()) return;
    const row = { ...form, title: form.title.trim() };
    if (row.id) await db.todos.put(row);
    else await db.todos.add({ ...row, createdAt: new Date().toISOString() });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={todo ? t('todo.edit') : t('todo.new')}
      footer={<>
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save} disabled={!form.title.trim()}>{t('common.save')}</button>
      </>}>
      <Field label={t('todo.taskTitle')}>
        <input className="input auto-dir" autoFocus value={form.title} onChange={(e) => set({ title: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <div className="mb-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="label mb-0">{t('todo.notes')}</span>
          <MicButton onText={(x) => set({ notes: appendText(form.notes, x) })} />
        </div>
        <textarea className="input auto-dir min-h-[110px]" value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('todo.due')}>
          <input type="date" className="input" value={form.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || undefined })} />
        </Field>
        <Field label={t('todo.class')}>
          <select className="input" value={form.classId ?? ''} onChange={(e) => set({ classId: e.target.value ? Number(e.target.value) : undefined, studentId: undefined })}>
            <option value="">{t('common.none')}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      {form.classId && (
        <Field label={t('todo.student')}>
          <select className="input" value={form.studentId ?? ''} onChange={(e) => set({ studentId: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">{t('common.none')}</option>
            {students.map((s) => <option key={s.id} value={s.id}>{displayName(s, lang)}</option>)}
          </select>
        </Field>
      )}
      <span className="label">{t('todo.priority')}</span>
      <Segmented<Priority> value={form.priority} onChange={(v) => set({ priority: v })}
        options={[{ value: 'high', label: t('todo.high') }, { value: 'medium', label: t('todo.medium') }, { value: 'low', label: t('todo.low') }]} />
    </Sheet>
  );
}
