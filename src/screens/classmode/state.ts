import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { ClassModeState, ScoreTeam } from '../../db/types';
import { todayISO } from '../../utils/dates';
import { sounds } from '../../classmode/sound';

export const defaultTeams = (n = 4): ScoreTeam[] => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, name: `Team ${i + 1}`, points: 0 }));

/** Class Mode preferences + scoreboard for a class, with defaults until something is saved. */
export function useClassModeState(classId: number) {
  const row = useLiveQuery(() => db.classMode.get(classId).then((r) => r ?? null), [classId]);
  const state: ClassModeState | undefined = row === undefined ? undefined
    : { classId, teams: defaultTeams(), focus: false, sound: true, ...(row ?? {}) };
  const update = useCallback(async (patch: Partial<ClassModeState>) => {
    const current = (await db.classMode.get(classId)) ?? { classId, teams: defaultTeams(), focus: false, sound: true };
    await db.classMode.put({ ...current, ...patch, classId });
  }, [classId]);
  return { state, update };
}

/** Ids of students marked absent today in this class. */
export function useAbsentToday(classId: number): number[] {
  const today = todayISO();
  return useLiveQuery(async () => (await db.attendance.where('[classId+date+studentId]').between([classId, today, 0], [classId, today, Infinity]).toArray())
    .filter((r) => r.status === 'A').map((r) => r.studentId), [classId, today]) ?? [];
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export interface Timer {
  total: number;        // seconds the timer was set to
  left: number;         // seconds left
  running: boolean;
  finished: boolean;
  start: (seconds: number) => void;
  toggle: () => void;
  reset: () => void;
  add: (seconds: number) => void;
}

/** Countdown that keeps running while the teacher switches tools. Uses the clock, so it stays exact. */
export function useTimer(sound: boolean): Timer {
  const [total, setTotal] = useState(180);
  const [left, setLeft] = useState(180);
  const [endAt, setEndAt] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    if (endAt === null) return;
    const tick = () => {
      const s = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setEndAt(null);
        setFinished(true);
        if (soundRef.current) sounds.alarm();
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [endAt]);

  return {
    total, left, running: endAt !== null, finished,
    start: (seconds) => { setTotal(seconds); setLeft(seconds); setFinished(false); setEndAt(Date.now() + seconds * 1000); },
    toggle: () => {
      if (endAt !== null) { setEndAt(null); return; }               // pause
      if (left > 0) { setFinished(false); setEndAt(Date.now() + left * 1000); }   // resume
      else { setFinished(false); setLeft(total); setEndAt(Date.now() + total * 1000); } // restart
    },
    reset: () => { setEndAt(null); setLeft(total); setFinished(false); },
    add: (seconds) => {
      if (endAt !== null) setEndAt(endAt + seconds * 1000);
      else setLeft((l) => Math.max(0, l + seconds));
      setTotal((x) => Math.max(1, x + seconds));
    },
  };
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
