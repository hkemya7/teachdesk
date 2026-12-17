import { db } from '../../db/schema';
import type { GradeComponent, GradeItem, Test } from '../../db/types';

/** A rubric assessment a column can take its value from (e.g. "Paragraph writing · Writing 1"). */
export interface RubricLink { rubricId: number; title: string; label: string }
import { Sheet } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { COMPONENTS } from '../../grades/gradebook';

/**
 * Edit a quarter's columns: rename, change the max mark, add or remove a column,
 * or link a column to a test or a rubric assessment in the app (its total is then copied in automatically).
 */
export function ColumnsEditor({ open, onClose, classId, quarter, items, tests, rubrics = [] }: {
  open: boolean; onClose: () => void; classId: number; quarter: 1 | 2 | 3 | 4; items: GradeItem[]; tests: Test[]; rubrics?: RubricLink[];
}) {
  const { t, lang } = useT();

  const add = async (component: GradeComponent) => {
    const def = COMPONENTS.find((c) => c.key === component)!;
    const same = items.filter((i) => i.component === component);
    const base = def.defaults[0];
    const label = same.length && /\d+$/.test(base[0]) ? base[0].replace(/\d+$/, String(same.length + 1)) : `${base[0]} ${same.length + 1}`;
    await db.gradeItems.add({ classId, quarter, component, label, max: same[same.length - 1]?.max ?? base[1], order: Math.max(0, ...items.map((i) => i.order)) + 1 });
  };
  const remove = async (item: GradeItem) => {
    if (!confirm(t('grades.deleteColumn', { c: item.label }))) return;
    await db.transaction('rw', db.gradeItems, db.grades, async () => {
      await db.grades.where('itemId').equals(item.id!).delete();
      await db.gradeItems.delete(item.id!);
    });
  };
  const update = (item: GradeItem, patch: Partial<GradeItem>) => db.gradeItems.update(item.id!, patch);
  // One drop-down for both kinds of link: "t:5" = test 5, "r:2|Writing 1" = rubric 2, assessment "Writing 1".
  const linkValue = (i: GradeItem) => (i.linkedTestId ? `t:${i.linkedTestId}` : i.linkedRubric ? `r:${i.linkedRubric.rubricId}|${i.linkedRubric.title}` : '');
  const setLink = (i: GradeItem, v: string) => {
    if (v.startsWith('t:')) return update(i, { linkedTestId: Number(v.slice(2)), linkedRubric: undefined });
    if (v.startsWith('r:')) { const [id, ...title] = v.slice(2).split('|'); return update(i, { linkedTestId: undefined, linkedRubric: { rubricId: Number(id), title: title.join('|') } }); }
    return update(i, { linkedTestId: undefined, linkedRubric: undefined });
  };

  return (
    <Sheet open={open} onClose={onClose} title={`${t('grades.columns')} · Q${quarter}`}>
      <p className="mb-3 text-sm text-slate-500">{t('grades.columnsHelp')}</p>
      <div className="space-y-4">
        {COMPONENTS.map((c) => (
          <div key={c.key}>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-semibold">{lang === 'ar' ? c.labelAr : c.label} <span className="font-normal text-slate-500">→ /{c.weight} · {c.combine === 'avg' ? t('grades.avgOf') : t('grades.sumOf')}</span></span>
              <button className="btn-icon h-9 w-9" onClick={() => add(c.key)} aria-label={t('common.add')}><Icon name="plus" className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2">
              {items.filter((i) => i.component === c.key).map((i) => (
                <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                  <input className="input w-24 px-2" aria-label={t('grades.columnName')} defaultValue={i.label}
                    onBlur={(e) => e.target.value.trim() && e.target.value !== i.label && update(i, { label: e.target.value.trim() })} />
                  <span className="text-sm text-slate-500">/</span>
                  <input className="input w-16 px-2 text-center" type="number" inputMode="decimal" aria-label={t('test.maxMarks')} defaultValue={i.max}
                    onBlur={(e) => { const n = Number(e.target.value); if (n > 0 && n !== i.max) update(i, { max: n }); }} />
                  <select className="input min-w-0 flex-1 px-2 text-sm" aria-label={t('grades.linkTest')} value={linkValue(i)} onChange={(e) => setLink(i, e.target.value)}>
                    <option value="">{t('grades.manual')}</option>
                    {tests.map((x) => <option key={x.id} value={`t:${x.id}`}>🔗 {x.title}</option>)}
                    {rubrics.map((r) => <option key={`${r.rubricId}|${r.title}`} value={`r:${r.rubricId}|${r.title}`}>📐 {r.label}</option>)}
                  </select>
                  <button className="btn-icon h-9 w-9 text-rose-600" onClick={() => remove(i)} aria-label={t('common.delete')}><Icon name="trash" className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
