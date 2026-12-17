import type { Todo } from '../../db/types';
import { daysFromToday } from '../../utils/dates';
import { Badge, type BadgeColor } from '../../components/ui';
import type { TKey } from '../../i18n/en';

export type TodoFilter = 'today' | 'upcoming' | 'overdue' | 'completed' | 'all';

/** Which filter tab a task belongs to. */
export function matchesFilter(t: Todo, f: TodoFilter): boolean {
  if (f === 'all') return true;
  if (f === 'completed') return t.done === 1;
  if (t.done === 1) return false;
  if (!t.dueDate) return f === 'upcoming';
  const d = daysFromToday(t.dueDate);
  if (f === 'today') return d === 0;
  if (f === 'overdue') return d < 0;
  return d > 0; // upcoming
}

const prioRank = { high: 0, medium: 1, low: 2 };
/** Sort: open first, then by due date (no date last), then priority. */
export function sortTodos(a: Todo, b: Todo) {
  if (a.done !== b.done) return a.done - b.done;
  const ad = a.dueDate ?? '9999', bd = b.dueDate ?? '9999';
  if (ad !== bd) return ad < bd ? -1 : 1;
  return prioRank[a.priority] - prioRank[b.priority];
}

export function DueBadge({ todo, t }: { todo: Todo; t: (k: TKey, v?: Record<string, string | number>) => string }) {
  if (todo.done || !todo.dueDate) return null;
  const d = daysFromToday(todo.dueDate);
  let color: BadgeColor = 'gray';
  let text: string;
  if (d < 0) { color = 'red'; text = t('todo.overdue', { n: -d }); }
  else if (d === 0) { color = 'amber'; text = t('todo.dueToday'); }
  else if (d === 1) { color = 'blue'; text = t('todo.dueTomorrow'); }
  else text = t('todo.inDays', { n: d });
  return <Badge color={color}>{text}</Badge>;
}

export const priorityDot: Record<Todo['priority'], string> = {
  high: 'bg-rose-500', medium: 'bg-amber-400', low: 'bg-slate-300 dark:bg-slate-600',
};
