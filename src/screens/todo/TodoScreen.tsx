import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Todo } from '../../db/types';
import { Empty, Fab, Header, Page } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { todayISO } from '../../utils/dates';
import { displayName } from '../../db/repo';
import { matchesFilter, sortTodos, type TodoFilter } from './todoUtils';
import { TodoRow } from './TodoRow';
import { TodoEditor } from './TodoEditor';

const FILTERS: TodoFilter[] = ['today', 'upcoming', 'overdue', 'completed', 'all'];

export function TodoScreen() {
  const { t, lang } = useT();
  const [params, setParams] = useSearchParams();
  const filter = (params.get('f') as TodoFilter) || 'today';
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState('');
  const [editing, setEditing] = useState<Todo | undefined>();
  const [editorOpen, setEditorOpen] = useState(false);

  const todos = useLiveQuery(() => db.todos.toArray(), []) ?? [];
  const classes = useLiveQuery(() => db.classes.toArray(), []) ?? [];
  const students = useLiveQuery(() => db.students.toArray(), []) ?? [];

  // Small label like "7A · Sara" for tasks linked to a class or student.
  const linkLabel = (td: Todo) => {
    const c = classes.find((x) => x.id === td.classId);
    const s = students.find((x) => x.id === td.studentId);
    return [c?.name, s && displayName(s, lang)].filter(Boolean).join(' · ');
  };

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f, todos.filter((x) => matchesFilter(x, f)).length])), [todos]);
  const q = query.trim().toLowerCase();
  const list = todos
    .filter((x) => matchesFilter(x, filter))
    .filter((x) => !q || `${x.title} ${x.notes} ${linkLabel(x)}`.toLowerCase().includes(q))
    .sort(sortTodos);

  const quickAdd = async () => {
    if (!quick.trim()) return;
    await db.todos.add({ title: quick.trim(), notes: '', dueDate: filter === 'upcoming' ? undefined : todayISO(), priority: 'medium', done: 0, createdAt: new Date().toISOString() });
    setQuick('');
  };
  const openEditor = (td?: Todo) => { setEditing(td); setEditorOpen(true); };

  return (
    <>
      <Header title={t('todo.title')} />
      <Page>
        {/* Filter chips */}
        <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {FILTERS.map((f) => (
            <button key={f} onClick={() => setParams({ f }, { replace: true })} className={filter === f ? 'chip-on' : 'chip-off'}>
              {t(`todo.filter.${f}`)}
              {f !== 'all' && counts[f] > 0 && <span className={`rounded-full px-1.5 text-xs ${filter === f ? 'bg-white/25' : f === 'overdue' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 dark:bg-slate-800'}`}>{counts[f]}</span>}
            </button>
          ))}
        </div>

        <div className="relative mb-3">
          <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input className="input ps-10" placeholder={t('common.search')} value={query} onChange={(e) => setQuery(e.target.value)} type="search" />
        </div>

        {/* Quick add: type and press return. */}
        <div className="mb-4 flex gap-2">
          <input className="input auto-dir" placeholder={t('todo.quickAdd')} value={quick}
            onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && quickAdd()} enterKeyHint="done" />
          <button className="btn-primary" onClick={quickAdd} disabled={!quick.trim()} aria-label={t('common.add')}><Icon name="plus" /></button>
        </div>

        {list.length === 0 ? <Empty icon="checkCircle">{t('todo.empty')}</Empty> : (
          <>
            <div className="list">{list.map((td) => <TodoRow key={td.id} todo={td} onEdit={openEditor} linkLabel={linkLabel(td)} />)}</div>
            <p className="mt-2 text-center text-xs text-slate-400">{t('common.swipeHint')}</p>
          </>
        )}
      </Page>
      <Fab onClick={() => openEditor()} label={t('todo.new')} />
      <TodoEditor open={editorOpen} onClose={() => setEditorOpen(false)} todo={editing} />
    </>
  );
}
