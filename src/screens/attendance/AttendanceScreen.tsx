import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { AttendanceStatus } from '../../db/types';
import { Badge, Empty, Header, Page, Segmented, toast, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { displayName } from '../../db/repo';
import { addDaysISO, niceDate, todayISO } from '../../utils/dates';
import { parseISO } from 'date-fns';

type Tab = 'day' | 'history';
const STATUS: AttendanceStatus[] = ['P', 'A', 'L'];
const tone: Record<AttendanceStatus, string> = {
  P: 'bg-emerald-600 text-white',
  A: 'bg-rose-600 text-white',
  L: 'bg-amber-500 text-white',
};

/** Quick daily attendance (Present / Absent / Late) and a per-student history. */
export function AttendanceScreen() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const [tab, setTab] = useState<Tab>('day');
  const [date, setDate] = useState(todayISO());
  const cls = useLiveQuery(() => db.classes.get(cid), [cid]);
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('id'), [cid]) ?? [];
  const day = useLiveQuery(() => db.attendance.where('[classId+date+studentId]').between([cid, date, 0], [cid, date, Infinity]).toArray(), [cid, date]) ?? [];
  const all = useLiveQuery(() => db.attendance.where('classId').equals(cid).toArray(), [cid]) ?? [];

  const statusOf = (sid: number) => day.find((r) => r.studentId === sid)?.status;
  const set = (sid: number, status: AttendanceStatus) =>
    statusOf(sid) === status
      ? db.attendance.delete([cid, date, sid])                 // tap again to clear
      : db.attendance.put({ classId: cid, date, studentId: sid, status });
  const allPresent = async () => {
    const rows = students.filter((s) => !statusOf(s.id!)).map((s) => ({ classId: cid, date, studentId: s.id!, status: 'P' as const }));
    await db.attendance.bulkPut(rows);
    toast(t('att.markedPresent', { n: rows.length }));
  };
  const counts = STATUS.reduce((a, s) => ({ ...a, [s]: day.filter((r) => r.status === s).length }), {} as Record<AttendanceStatus, number>);
  const unmarked = students.length - day.length;
  const isWeekend = [5, 6].includes(parseISO(date).getDay()); // Fri/Sat school weekend

  // History: per student totals across all recorded days.
  const history = useMemo(() => {
    const days = new Set(all.map((r) => r.date)).size;
    return students.map((s) => {
      const mine = all.filter((r) => r.studentId === s.id);
      const a = mine.filter((r) => r.status === 'A').length;
      const l = mine.filter((r) => r.status === 'L').length;
      return { s, a, l, recorded: mine.length, pct: mine.length ? Math.round(((mine.length - a) / mine.length) * 100) : null, days };
    }).sort((x, y) => y.a - x.a || y.l - x.l);
  }, [all, students]);

  if (!cls) return null;
  return (
    <>
      <Header back={`/classes/${cid}`} title={t('att.title')} subtitle={cls.name} />
      <Page>
        <TipCard id="attendance" title={t('tips.att.title')}>{t('tips.att.body')}</TipCard>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'day', label: t('att.day') }, { value: 'history', label: t('att.history') }]} />

        {tab === 'day' && (
          <>
            {/* Date with previous/next day */}
            <div className="my-3 flex items-center gap-2">
              <button className="btn-icon" onClick={() => setDate(addDaysISO(-1, parseISO(date)))} aria-label="−1"><Icon name="back" className="h-5 w-5 rtl:rotate-180" /></button>
              <input type="date" className="input flex-1 text-center" value={date} onChange={(e) => setDate(e.target.value || todayISO())} />
              <button className="btn-icon" onClick={() => setDate(addDaysISO(1, parseISO(date)))} aria-label="+1"><Icon name="chevron" className="h-5 w-5 rtl:rotate-180" /></button>
            </div>
            <p className="mb-2 text-center text-sm text-slate-500">{niceDate(date, lang, true)}{isWeekend ? ` · ${t('att.weekend')}` : ''}</p>

            <div className="mb-3 grid grid-cols-4 gap-2 text-center">
              {STATUS.map((s) => (
                <div key={s} className="card p-2"><div className="text-xl font-bold tabular-nums">{counts[s]}</div><div className="text-[11px] text-slate-500">{t(`att.${s}`)}</div></div>
              ))}
              <div className="card p-2"><div className="text-xl font-bold tabular-nums text-slate-400">{unmarked}</div><div className="text-[11px] text-slate-500">{t('att.unmarked')}</div></div>
            </div>
            {unmarked > 0 && students.length > 0 && <button className="btn-primary mb-3 w-full" onClick={allPresent}><Icon name="check" className="h-5 w-5" />{t('att.allPresent')}</button>}

            {students.length === 0 ? <Empty icon="users">{t('student.empty')}</Empty> : (
              <div className="list">
                {students.map((s) => {
                  const st = statusOf(s.id!);
                  return (
                    <div key={s.id} className="row">
                      <span className="auto-dir min-w-0 flex-1 truncate font-medium">{displayName(s, lang)}</span>
                      <div className="flex gap-1.5" dir="ltr">
                        {STATUS.map((x) => (
                          <button key={x} onClick={() => set(s.id!, x)} aria-label={t(`att.${x}`)} aria-pressed={st === x}
                            className={`h-11 w-11 rounded-xl text-sm font-bold transition ${st === x ? tone[x] : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>
                            {t(`att.short.${x}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-center text-xs text-slate-400">{t('att.tapAgain')}</p>
          </>
        )}

        {tab === 'history' && (
          <div className="mt-3">
            <p className="mb-2 text-sm text-slate-500">{t('att.daysRecorded', { n: history[0]?.days ?? 0 })}</p>
            <div className="list">
              {history.map(({ s, a, l, pct }) => (
                <div key={s.id} className="row">
                  <span className="auto-dir min-w-0 flex-1 truncate">{displayName(s, lang)}</span>
                  {a > 0 && <Badge color="red">{t('att.absences', { n: a })}</Badge>}
                  {l > 0 && <Badge color="amber">{t('att.lates', { n: l })}</Badge>}
                  <span className="w-12 text-end tabular-nums text-slate-500">{pct === null ? '—' : `${pct}%`}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Page>
    </>
  );
}
