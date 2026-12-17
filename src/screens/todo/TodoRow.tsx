import { db } from '../../db/schema';
import type { Todo } from '../../db/types';
import { Icon } from '../../components/Icon';
import { SwipeRow } from '../../components/SwipeRow';
import { useT } from '../../i18n/useT';
import { DueBadge, priorityDot } from './todoUtils';

/** Mark a task done / not done. */
export function toggleTodo(todo: Todo) {
  return db.todos.update(todo.id!, todo.done ? { done: 0, doneAt: undefined } : { done: 1, doneAt: new Date().toISOString() });
}

/** One task in a list: tap circle to complete, tap row to edit, swipe for actions. */
export function TodoRow({ todo, onEdit, linkLabel }: { todo: Todo; onEdit: (t: Todo) => void; linkLabel?: string }) {
  const { t } = useT();
  return (
    <SwipeRow onTap={() => onEdit(todo)} actions={[
      { label: todo.done ? t('todo.reopen') : t('todo.complete'), color: 'bg-brand-700', onClick: () => toggleTodo(todo) },
      { label: t('common.delete'), color: 'bg-rose-600', onClick: () => { if (confirm(t('common.confirmDelete'))) db.todos.delete(todo.id!); } },
    ]}>
      <div className="row">
        <button className={`shrink-0 ${todo.done ? 'text-brand-700' : 'text-slate-400'}`} aria-label={t('todo.complete')}
          onClick={(e) => { e.stopPropagation(); toggleTodo(todo); }}>
          <Icon name={todo.done ? 'checkCircle' : 'circle'} className="h-7 w-7" />
        </button>
        <div className="min-w-0 flex-1">
          <div className={`auto-dir truncate font-medium ${todo.done ? 'text-slate-400 line-through' : ''}`}>{todo.title}</div>
          {(todo.notes || linkLabel) && (
            <div className="auto-dir truncate text-sm text-slate-500">{[linkLabel, todo.notes].filter(Boolean).join(' · ')}</div>
          )}
        </div>
        <DueBadge todo={todo} t={t} />
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${priorityDot[todo.priority]}`} title={todo.priority} />
      </div>
    </SwipeRow>
  );
}
