import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { Incident } from '../../db/types';
import { Badge, Empty, Fab, Header, Page, Segmented } from '../../components/ui';
import { SwipeRow } from '../../components/SwipeRow';
import { useT } from '../../i18n/useT';
import { niceDate } from '../../utils/dates';
import { displayName } from '../../db/repo';
import { IncidentEditor } from './IncidentEditor';

/** Incident list, optionally limited to one class or one student. */
export function IncidentList({ classId, studentId, showAdd = true }: { classId?: number; studentId?: number; showAdd?: boolean }) {
  const { t, lang } = useT();
  const [status, setStatus] = useState<'open' | 'closed' | 'all'>('open');
  const [edit, setEdit] = useState<{ open: boolean; i?: Incident }>({ open: false });

  const incidents = useLiveQuery(async () => {
    let list = await db.incidents.orderBy('date').reverse().toArray();
    if (classId) list = list.filter((i) => i.classId === classId);
    if (studentId) list = list.filter((i) => i.studentIds.includes(studentId));
    return list;
  }, [classId, studentId]) ?? [];
  const students = useLiveQuery(() => db.students.toArray(), []) ?? [];
  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];

  const shown = incidents.filter((i) => status === 'all' || i.status === status);
  const names = (i: Incident) => i.studentIds.map((id) => students.find((s) => s.id === id)).filter(Boolean).map((s) => displayName(s!, lang)).join(', ');

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <div className="flex-1">
          <Segmented value={status} onChange={setStatus} options={[
            { value: 'open', label: `${t('incident.open')} (${incidents.filter((i) => i.status === 'open').length})` },
            { value: 'closed', label: t('incident.closed') },
            { value: 'all', label: t('todo.filter.all') },
          ]} />
        </div>
        {showAdd && <button className="btn-primary" onClick={() => setEdit({ open: true })}>+</button>}
      </div>
      {shown.length === 0 ? <Empty icon="flag">{t('incident.empty')}</Empty> : (
        <div className="list">
          {shown.map((i) => (
            <SwipeRow key={i.id} onTap={() => setEdit({ open: true, i })} actions={[
              { label: i.status === 'open' ? t('incident.closed') : t('incident.open'), color: 'bg-brand-700', onClick: () => db.incidents.update(i.id!, { status: i.status === 'open' ? 'closed' : 'open' }) },
            ]}>
              <div className="row items-start">
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center gap-2 text-xs text-slate-500">
                    <span>{niceDate(i.date, lang)}</span>
                    {!classId && i.classId && <span>· {classes.find((c) => c.id === i.classId)?.name}</span>}
                  </div>
                  <div className="auto-dir line-clamp-2 font-medium">{i.description}</div>
                  {names(i) && <div className="auto-dir truncate text-sm text-slate-500">{names(i)}</div>}
                </div>
                <Badge color={i.status === 'open' ? 'amber' : 'gray'}>{i.status === 'open' ? t('incident.open') : t('incident.closed')}</Badge>
              </div>
            </SwipeRow>
          ))}
        </div>
      )}
      <IncidentEditor open={edit.open} onClose={() => setEdit({ open: false })} incident={edit.i}
        defaults={{ classId, studentIds: studentId ? [studentId] : [] }} />
    </>
  );
}

export function IncidentsScreen() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Header back title={t('incident.title')} />
      <Page><IncidentList showAdd={false} /></Page>
      <Fab onClick={() => setOpen(true)} label={t('incident.new')} />
      <IncidentEditor open={open} onClose={() => setOpen(false)} />
    </>
  );
}
