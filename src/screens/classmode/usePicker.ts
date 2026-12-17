import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import type { OralResponse, ResponseScore, Student } from '../../db/types';
import type { QuickTag } from '../../db/settings';
import { addQuickTagNote } from '../../db/notes';
import { todayISO } from '../../utils/dates';
import { pickStudents, roundRemaining, secureRandom, weightedChoice } from '../../classmode/picker';
import { sounds } from '../../classmode/sound';

/** One picked student on screen, with what the teacher recorded for them. */
export interface PickCard {
  studentId: number;
  score?: ResponseScore;
  responseId?: number;
  noteIds: number[];
  tags: string[];
}
export interface TeamPick { index: number; members: number[] }

interface Options {
  classId: number;
  students: Student[];
  absent: number[];
  skipAbsent: boolean;
  weights?: Map<number, number>;
  sound: boolean;
  reduced: boolean;
  skillId?: number;
  lang: 'en' | 'ar';
}

/** Fair picking (rounds, absent skipping, focus weights), the shuffle animation and result recording. */
export function usePicker(o: Options) {
  const saved = useLiveQuery(() => db.pickerState.get(o.classId).then((s) => s ?? null), [o.classId]);
  const [cards, setCards] = useState<PickCard[]>([]);
  const [team, setTeam] = useState<TeamPick | null>(null);
  const [shuffle, setShuffle] = useState<string[] | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearInterval(timer.current), []);

  const ids = o.students.map((s) => s.id!);
  const remaining = roundRemaining(saved?.remainingIds, ids);
  const available = remaining.filter((id) => !(o.skipAbsent && o.absent.includes(id)));
  const spinning = shuffle !== null;

  /** Show random names for a moment, then the real result (instant with reduced motion). */
  const animate = useCallback((count: number, done: () => void) => {
    if (o.reduced || o.students.length < 2) { done(); if (o.sound) sounds.chime(); return; }
    let n = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      n++;
      if (n < 14) {
        setShuffle(Array.from({ length: count }, () => o.students[Math.floor(Math.random() * o.students.length)].name));
        if (o.sound) sounds.tick();
        return;
      }
      window.clearInterval(timer.current);
      setShuffle(null);
      done();
      if (o.sound) sounds.chime();
    }, 70);
  }, [o.reduced, o.students, o.sound]);

  /** Pick `n` students. `weights` overrides the focus weights (games use spaced-review weights). */
  const pick = useCallback((n = 1, weights?: Map<number, number>) => {
    if (spinning || saved === undefined || !ids.length) return;
    const r = pickStudents({ classIds: ids, remaining, n, absent: o.absent, skipAbsent: o.skipAbsent, weights: weights ?? o.weights });
    if (!r.picked.length) return;
    setTeam(null);
    animate(r.picked.length, () => setCards(r.picked.map((studentId) => ({ studentId, noteIds: [], tags: [] }))));
    void db.pickerState.put({ classId: o.classId, remainingIds: r.remaining });
  }, [spinning, saved, ids, remaining, o.absent, o.skipAbsent, o.weights, o.classId, animate]);

  /**
   * Pick a team at random (not the same one twice in a row), or the team at `fixedIndex`, then a fair
   * student from that team.
   */
  const pickTeam = useCallback((groups: number[][], weights?: Map<number, number>, fixedIndex?: number) => {
    if (spinning || saved === undefined) return;
    const usable = groups.map((g, index) => ({ index, members: g.filter((id) => ids.includes(id)) })).filter((g) => g.members.length);
    if (!usable.length) return;
    const fixed = fixedIndex !== undefined ? usable.find((g) => g.index === fixedIndex) : undefined;
    const choices = usable.length > 1 && team ? usable.filter((g) => g.index !== team.index) : usable;
    const chosen = fixed ?? choices[Math.floor(secureRandom() * choices.length)];
    const present = chosen.members.filter((id) => !(o.skipAbsent && o.absent.includes(id)));
    const pool = present.filter((id) => remaining.includes(id));
    const from = pool.length ? pool : present;
    const student = from.length ? weightedChoice(from, weights ?? o.weights, secureRandom) : undefined;
    animate(1, () => {
      setTeam(chosen);
      setCards(student !== undefined ? [{ studentId: student, noteIds: [], tags: [] }] : []);
    });
    if (student !== undefined) {
      const left = remaining.filter((id) => id !== student);
      void db.pickerState.put({ classId: o.classId, remainingIds: left.length ? left : ids.filter((id) => id !== student) });
    }
  }, [spinning, saved, ids, team, o.skipAbsent, o.absent, remaining, o.weights, animate, o.classId]);

  /** The teacher chooses a student directly (e.g. a tap on the seating chart). Counts as their turn this round. */
  const choose = useCallback((studentId: number) => {
    if (spinning || saved === undefined) return;
    setTeam(null);
    setCards([{ studentId, noteIds: [], tags: [] }]);
    const left = remaining.filter((id) => id !== studentId);
    void db.pickerState.put({ classId: o.classId, remainingIds: left.length ? left : ids.filter((id) => id !== studentId) });
    if (o.sound) sounds.chime();
  }, [spinning, saved, remaining, ids, o.classId, o.sound]);

  /** Save (or change) the result for a picked student. `extra` adds game details (word, set, game, session). */
  const record = useCallback(async (index: number, score: ResponseScore, extra?: Partial<OralResponse>) => {
    const card = cards[index];
    if (!card) return;
    let responseId = card.responseId;
    if (responseId !== undefined) await db.responses.update(responseId, { score });
    else responseId = await db.responses.add({
      classId: o.classId, studentId: card.studentId, date: todayISO(), at: new Date().toISOString(),
      score, source: 'picker', ...(o.skillId ? { skillId: o.skillId } : {}), ...extra,
    });
    setCards((cs) => cs.map((c, i) => (i === index ? { ...c, score, responseId } : c)));
    return responseId;
  }, [cards, o.classId, o.skillId]);

  const tag = useCallback(async (index: number, t: QuickTag) => {
    const card = cards[index];
    const s = o.students.find((x) => x.id === card?.studentId);
    if (!card || !s) return;
    const noteId = await addQuickTagNote(s, t, o.lang);
    setCards((cs) => cs.map((c, i) => (i === index ? { ...c, noteIds: [...c.noteIds, noteId], tags: [...c.tags, t.id] } : c)));
  }, [cards, o.students, o.lang]);

  /** Remove what was recorded for this card (answer and quick tags). */
  const undo = useCallback(async (index: number) => {
    const card = cards[index];
    if (!card) return;
    if (card.responseId !== undefined) await db.responses.delete(card.responseId);
    if (card.noteIds.length) await db.notes.bulkDelete(card.noteIds);
    setCards((cs) => cs.map((c, i) => (i === index ? { studentId: c.studentId, noteIds: [], tags: [] } : c)));
  }, [cards]);

  /** Clear the picked names from the screen (the round itself continues). */
  const clear = useCallback(() => { setCards([]); setTeam(null); }, []);

  const newRound = useCallback(async () => {
    await db.pickerState.put({ classId: o.classId, remainingIds: ids });
    setCards([]);
    setTeam(null);
  }, [o.classId, ids]);

  /** The card that keyboard shortcuts 1 / 2 / 3 / P apply to: the first one without a result. */
  const activeIndex = cards.findIndex((c) => c.score === undefined);

  return {
    cards, team, shuffle, spinning, pick, pickTeam, choose, record, clear, tag, undo, newRound, activeIndex,
    pickedCount: ids.length - remaining.length, total: ids.length, available: available.length,
  };
}

export type Picker = ReturnType<typeof usePicker>;
