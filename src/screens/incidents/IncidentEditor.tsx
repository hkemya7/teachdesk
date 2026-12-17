import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Incident } from '../../db/types';
import { Field, Segmented, Sheet } from '../../components/ui';
import { MicButton, appendText } from '../../components/MicButton';
import { useT } from '../../i18n/useT';
import { todayISO } from '../../utils/dates';
import { displayName } from '../../db/repo';

export function IncidentEditor({ open, onClose, incident, defaults }: { open: boolean; onClose: () => void; incident?: Incident; defaults?: Partial<Incident> }) {
  const { t, lang } = useT();
  const blank: Incident = { date: todayISO(), studentIds: [], description: '', actionTaken: '', followUp: '', status: 'open', ...defaults };
  const [form, setForm] = useState<Incident>(incident ?? blank);
  useEffect(() => { if (open) setForm(incident ?? blank); }, [open, incident?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Incident>) => setForm((f) => ({ ...f, ...p }));

  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []) ?? [];
  const students = useLiveQuery(async () => (form.classId ? db.students.where('classId').equals(form.classId).sortBy('name') : []), [form.classId]) ?? [];

  const toggleStudent = (id: number) =>
    set({ studentIds: form.studentIds.includes(id) ? form.studentIds.filter((x) => x !== id) : [...form.studentIds, id] });

  const save = async () => {
    if (!form.description.trim()) return;
    await db.incidents.put(form);
    onClose();
  };
  const remove = async () => {
    if (incident?.id && confirm(t('common.confirmDelete'))) { await db.incidents.delete(incident.id); onClose(); }
  };

  const textArea = (key: 'description' | 'actionTaken' | 'followUp', label: string, rows = 3) => (
    <div className="mb-4">
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">{label}</span>
        <MicButton onText={(x) => set({ [key]: appendText(form[key], x) } as Partial<Incident>)} />
      </div>
      <textarea className="input auto-dir" rows={rows} value={form[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<Incident>)} />
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={incident ? t('incident.edit') : t('incident.new')}
      footer={<>
        {incident && <button className="btn-soft text-rose-600" onClick={remove}>{t('common.delete')}</button>}
        <button className="btn-soft flex-1" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn-primary flex-1" onClick={save} disabled={!form.description.trim()}>{t('common.save')}</button>
      </>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('common.date')}>
          <input type="date" className="input" value={form.date} onChange={(e) => set({ date: e.target.value || todayISO() })} />
        </Field>
        <Field label={t('todo.class')}>
          <select className="input" value={form.classId ?? ''} onChange={(e) => set({ classId: e.target.value ? Number(e.target.value) : undefined, studentIds: [] })}>
            <option value="">{t('common.none')}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      {students.length > 0 && (
        <div className="mb-4">
          <span className="label">{t('incident.students')}</span>
          <div className="flex flex-wrap gap-2">
            {students.map((s) => (
              <button key={s.id} type="button" onClick={() => toggleStudent(s.id!)} className={form.studentIds.includes(s.id!) ? 'chip-on' : 'chip-off'}>
                {displayName(s, lang)}
              </button>
            ))}
          </div>
        </div>
      )}
      {textArea('description', t('incident.description'), 4)}
      {textArea('actionTaken', t('incident.action'))}
      {textArea('followUp', t('incident.followUp'), 2)}
      <span className="label">{t('incident.status')}</span>
      <Segmented<Incident['status']> value={form.status} onChange={(status) => set({ status })}
        options={[{ value: 'open', label: t('incident.open') }, { value: 'closed', label: t('incident.closed') }]} />
    </Sheet>
  );
}
