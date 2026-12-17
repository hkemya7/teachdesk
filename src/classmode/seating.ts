import type { SeatingChart } from '../db/types';

export type Desk = SeatingChart['desks'][number];

/** Move a student to a cell. Whoever sat there swaps into the student's old place (or is unseated). */
export function placeStudent(desks: Desk[], studentId: number, col: number, row: number): Desk[] {
  const from = desks.find((d) => d.studentId === studentId);
  const other = desks.find((d) => d.col === col && d.row === row && d.studentId !== studentId);
  const next = desks.filter((d) => d.studentId !== studentId && d !== other);
  next.push({ studentId, col, row });
  if (other && from) next.push({ studentId: other.studentId, col: from.col, row: from.row });
  return next;
}

/**
 * A starting layout that fits the class: about 5 desks per row for 20, 6 for 25–30, up to 8 per row.
 * Students are seated in class-list order, so a pick can light up a desk straight away.
 */
export function autoChart(classId: number, studentIds: number[]): SeatingChart {
  const n = studentIds.length;
  const cols = Math.min(8, Math.max(4, Math.ceil(Math.sqrt(n * 1.25))));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { classId, cols, rows, desks: studentIds.map((studentId, i) => ({ studentId, col: i % cols, row: Math.floor(i / cols) })) };
}
