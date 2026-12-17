import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { AttendanceStatus, SeatingChart, Student } from '../../db/types';
import { useSettings } from '../../db/settings';
import { addQuickTagNote, tagLabel } from '../../db/notes';
import { displayName } from '../../db/repo';
import { Sheet, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { todayISO } from '../../utils/dates';
import { NoteEditor } from '../students/NoteEditor';
import { ResultControls } from './PickerTool';
import { autoChart, placeStudent } from '../../classmode/seating';
import type { ToolProps } from './types';

/** A drop in the gap between desks goes to the closest desk (if the pointer is over the chart). */
function nearestCell(x: number, y: number): HTMLElement | null {
  const cells = [...document.querySelectorAll<HTMLElement>('[data-cell]')];
  const grid = cells[0]?.parentElement?.getBoundingClientRect();
  if (!grid || x < grid.left - 16 || x > grid.right + 16 || y < grid.top - 16 || y > grid.bottom + 16) return null;
  let best: HTMLElement | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    const r = c.getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** Short name for a desk: the first two words. */
const shortName = (name: string) => name.trim().split(/\s+/).slice(0, 2).join(' ');

export function SeatingTool(p: ToolProps & { onPick: () => void }) {
  const { t, lang } = useT();
  const saved = useLiveQuery(() => db.seating.get(p.classId).then((c) => c ?? null), [p.classId]);
  // Until the teacher arranges seats, everyone sits in class-list order in a grid that fits the class.
  const chart: SeatingChart = saved ?? autoChart(p.classId, p.students.map((x) => x.id!));
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [open, setOpen] = useState<Student | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ id: number; x: number; y: number } | null>(null);
  const justDragged = useRef(false);
  // Seats are never edited on the projector.
  useEffect(() => { if (p.projector) { setEditing(false); setSelected(null); setOpen(null); } }, [p.projector]);

  const save = (patch: Partial<SeatingChart>) => db.seating.put({ ...chart, ...patch, classId: p.classId });
  const byId = new Map(p.students.map((s) => [s.id!, s]));
  const desks = chart.desks.filter((d) => byId.has(d.studentId) && d.col < chart.cols && d.row < chart.rows);
  const seated = new Set(desks.map((d) => d.studentId));
  const unseated = p.students.filter((s) => !seated.has(s.id!));
  const picked = new Set(p.picker.cards.map((c) => c.studentId));
  const name = (s: Student) => shortName(displayName(s, lang));

  const place = (studentId: number, col: number, row: number) => { void save({ desks: placeStudent(desks, studentId, col, row) }); setSelected(null); };
  const unseat = (studentId: number) => { void save({ desks: desks.filter((d) => d.studentId !== studentId) }); setSelected(null); };
  const autoFill = () => {
    const free: [number, number][] = [];
    for (let r = 0; r < chart.rows; r++) for (let c = 0; c < chart.cols; c++) if (!desks.some((d) => d.col === c && d.row === r)) free.push([c, r]);
    const added = unseated.slice(0, free.length).map((s, i) => ({ studentId: s.id!, col: free[i][0], row: free[i][1] }));
    void save({ desks: [...desks, ...added] });
  };
  const resize = (cols: number, rows: number) => save({ cols: Math.min(10, Math.max(2, cols)), rows: Math.min(10, Math.max(1, rows)) });

  // Drag a student (desk or tray) with mouse or finger; a short tap selects instead.
  const onDown = (e: RPointerEvent, id: number) => {
    if (!editing) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, x: e.clientX, y: e.clientY, moved: false };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
    d.moved = true;
    setGhost({ id: d.id, x: e.clientX, y: e.clientY });
  };
  const onUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    if (!d || !d.moved) return; // a tap: handled by onClick
    justDragged.current = true;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cell],[data-tray]') ?? nearestCell(e.clientX, e.clientY);
    if (!target) return;
    if (target.dataset.tray !== undefined) { unseat(d.id); return; }
    const [c, r] = target.dataset.cell!.split(',').map(Number);
    place(d.id, c, r);
  };

  /** Tap-to-place: tap a student, then a desk. Tapping the same student again deselects. */
  const tapStudent = (id: number) => { if (justDragged.current) { justDragged.current = false; return; } setSelected(selected === id ? null : id); };
  const onCell = (col: number, row: number, student?: Student) => {
    if (justDragged.current) { justDragged.current = false; return; }
    if (editing) {
      if (selected !== null && selected !== student?.id) place(selected, col, row);
      else if (student) setSelected(selected === student.id ? null : student.id!);
      return;
    }
    if (!student) return;
    // On the projector a tap simply asks that student (nothing private opens); otherwise show the student's options.
    if (p.projector) p.picker.choose(student.id!);
    else setOpen(student);
  };

  const card = p.picker.cards[0];

  return (
    <div>
      {!p.projector && <TipCard id="cm-seating" title={t('tips.cmSeating.title')}>{t('tips.cmSeating.body')}</TipCard>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
          {!p.projector && (
            <button className={editing ? 'chip-on' : 'chip-off'} onClick={() => { setEditing(!editing); setSelected(null); }}>
              <Icon name="pencil" className="h-4 w-4" />{editing ? t('cm.doneEditing') : t('cm.editSeats')}
            </button>
          )}
          {editing && (
            <>
              <Stepper label={t('cm.cols')} value={chart.cols} onChange={(v) => resize(v, chart.rows)} />
              <Stepper label={t('cm.rows')} value={chart.rows} onChange={(v) => resize(chart.cols, v)} />
              <button className="chip-off" onClick={autoFill} disabled={!unseated.length}>{t('cm.autoFill')}</button>
              <button className="chip-off" onClick={() => { if (confirm(t('cm.clearSeatsConfirm'))) void save({ desks: [] }); }}>{t('cm.clearSeats')}</button>
            </>
          )}
          {!editing && (
            <button className={`btn-primary ms-auto ${p.projector ? 'h-14 px-6 text-xl' : '!min-h-[42px]'}`} onClick={p.onPick} disabled={p.picker.spinning || !p.students.length}>
              <Icon name="star" className="h-5 w-5" />{t('picker.pick')}
            </button>
          )}
      </div>
      {!editing && !p.projector && unseated.length > 0 && (
        <p className="mb-2 rounded-xl bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">{t('cm.noDesk', { n: unseated.length })}</p>
      )}
      {!editing && !p.projector && unseated.length === 0 && <p className="mb-2 text-xs text-slate-500">{t('cm.seatHint')}</p>}
      {editing && <p className="mb-2 text-xs text-slate-500">{selected !== null ? t('cm.tapDesk', { name: name(byId.get(selected)!) }) : t('cm.dragHint')}</p>}

      {/* Front of the class (the board) is at the top. */}
      <div className="mb-2 rounded-xl bg-slate-200/70 py-1 text-center text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800">{t('cm.board')}</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${chart.cols}, minmax(0, 1fr))` }} onPointerMove={onMove} onPointerUp={onUp}>
        {Array.from({ length: chart.rows * chart.cols }, (_, i) => {
          const col = i % chart.cols;
          const row = Math.floor(i / chart.cols);
          const desk = desks.find((d) => d.col === col && d.row === row);
          const s = desk ? byId.get(desk.studentId) : undefined;
          const isPicked = s && picked.has(s.id!);
          const absent = s && !p.projector && p.absent.includes(s.id!);
          return (
            <button key={i} data-cell={`${col},${row}`} onClick={() => onCell(col, row, s)}
              onPointerDown={(e) => s && onDown(e, s.id!)}
              className={`flex items-center justify-center rounded-2xl border p-1 text-center leading-tight transition ${p.projector ? 'min-h-[13vh] text-[clamp(0.9rem,1.8vw,1.6rem)]' : 'min-h-[64px] text-[12px] sm:text-sm'}
                ${s ? 'border-slate-200 bg-white font-semibold shadow-soft dark:border-slate-700 dark:bg-slate-900' : 'border-dashed border-slate-300 text-slate-300 dark:border-slate-700 dark:text-slate-700'}
                ${isPicked ? '!border-brand-500 !bg-brand-50 ring-4 ring-brand-500/40 motion-safe:animate-pop dark:!bg-brand-950' : ''}
                ${s && selected === s.id ? 'ring-4 ring-amber-400' : ''} ${absent ? 'opacity-40' : ''} ${editing && s ? 'cursor-grab touch-none' : ''}`}>
              {s ? <span className="auto-dir line-clamp-2 break-words">{name(s)}</span> : editing ? '+' : ''}
            </button>
          );
        })}
      </div>

      {editing && (
        <div data-tray="" className="mt-4 min-h-[64px] rounded-2xl border border-dashed border-slate-300 p-2 dark:border-slate-700">
          <p className="mb-1 px-1 text-xs font-semibold text-slate-500">{t('cm.unseated', { n: unseated.length })}</p>
          <div className="flex flex-wrap gap-1.5">
            {unseated.map((s) => (
              <button key={s.id} onClick={() => tapStudent(s.id!)} onPointerDown={(e) => onDown(e, s.id!)} onPointerMove={onMove} onPointerUp={onUp}
                className={`chip-off touch-none ${selected === s.id ? 'ring-4 ring-amber-400' : ''}`}><span className="auto-dir">{name(s)}</span></button>
            ))}
          </div>
        </div>
      )}

      {/* The picked student's result buttons, under the chart. */}
      {!editing && card && !p.picker.spinning && (
        <div className="card mt-4 flex flex-col items-center gap-3 text-center">
          <span className="auto-dir text-2xl font-bold">{p.nameOf(card.studentId)}</span>
          <ResultControls p={p} card={card} index={0} visible active picker={p.picker} />
        </div>
      )}

      {ghost && byId.get(ghost.id) && (
        <div className="pointer-events-none fixed z-[70] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-brand-700 px-3 py-2 text-sm font-semibold text-white shadow-lift" style={{ left: ghost.x, top: ghost.y }}>
          {name(byId.get(ghost.id)!)}
        </div>
      )}

      <StudentSheet student={open} classId={p.classId} onClose={() => setOpen(null)} onAsk={(id) => { p.picker.choose(id); setOpen(null); }} />
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-1 text-sm dark:border-slate-700 dark:bg-slate-900">
      <button className="h-9 w-9 rounded-full" onClick={() => onChange(value - 1)} aria-label={`${label} −`}>−</button>
      <span className="min-w-[56px] text-center">{label} {value}</span>
      <button className="h-9 w-9 rounded-full" onClick={() => onChange(value + 1)} aria-label={`${label} +`}>+</button>
    </span>
  );
}

/** Tap a desk: today's attendance, a quick tag or a note for that student. */
function StudentSheet({ student, classId, onClose, onAsk }: { student: Student | null; classId: number; onClose: () => void; onAsk: (id: number) => void }) {
  const { t, lang } = useT();
  const { quickTags } = useSettings();
  const [noteOpen, setNoteOpen] = useState(false);
  const today = todayISO();
  const status = useLiveQuery(async () => (student ? (await db.attendance.get([classId, today, student.id!]))?.status ?? null : null), [student?.id, classId, today]);
  if (!student) return null;
  const setStatus = (s: AttendanceStatus) => db.attendance.put({ classId, date: today, studentId: student.id!, status: s });
  return (
    <>
      <Sheet open={!noteOpen} onClose={onClose} title={<span className="auto-dir">{displayName(student, lang)}</span>}>
        <button className="btn-primary mb-4 w-full" onClick={() => onAsk(student.id!)}><Icon name="star" className="h-5 w-5" />{t('cm.askStudent')}</button>
        <p className="label">{t('att.title')}</p>
        <div className="mb-4 flex gap-2">
          {(['P', 'L', 'A'] as const).map((s) => (
            <button key={s} onClick={() => setStatus(s)}
              className={`btn flex-1 ${status === s ? (s === 'P' ? 'bg-emerald-600 text-white' : s === 'L' ? 'bg-amber-500 text-white' : 'bg-rose-600 text-white') : 'btn-soft'}`}>
              {t(`att.${s}`)}
            </button>
          ))}
        </div>
        <p className="label">{t('note.quickTags')}</p>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {quickTags.map((tag) => (
            <button key={tag.id} className={`chip-off ${tag.tone === 'positive' ? '!text-emerald-700 dark:!text-emerald-400' : '!text-rose-700 dark:!text-rose-400'}`}
              onClick={async () => { await addQuickTagNote(student, tag, lang); toast(t('note.saved', { t: tagLabel(tag, lang) })); }}>
              {tag.tone === 'positive' ? '+' : '−'} {tagLabel(tag, lang)}
            </button>
          ))}
        </div>
        <button className="btn-soft w-full" onClick={() => setNoteOpen(true)}><Icon name="note" className="h-5 w-5" />{t('note.add')}</button>
      </Sheet>
      <NoteEditor open={noteOpen} onClose={() => { setNoteOpen(false); onClose(); }} student={student} />
    </>
  );
}
