import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Question } from '../../db/types';
import { Field, Header, Page, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { todayISO } from '../../utils/dates';
import { termIdFor } from '../../db/terms';
import { SKILL_WRITING } from '../../db/strategyLibrary';
import { SECTION_MAX, sectionLabel } from '../../db/skillSections';

type QRow = Omit<Question, 'testId'> & { testId?: number };

/** Create or edit a test: name, date, and questions (label, max marks, skill). */
export function TestBuilder() {
  const { classId, testId } = useParams();
  const cid = Number(classId);
  const editingId = testId ? Number(testId) : undefined;
  const { t, lang } = useT();
  const nav = useNavigate();
  const skills = useLiveQuery(() => db.skills.orderBy('order').filter((s) => !s.archived).toArray(), []) ?? [];

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [rows, setRows] = useState<QRow[]>([]);
  const [loaded, setLoaded] = useState(!editingId);

  // Load an existing test for editing.
  useEffect(() => {
    if (!editingId) return;
    (async () => {
      const test = await db.tests.get(editingId);
      if (!test) return;
      setTitle(test.title);
      setDate(test.date);
      setRows(await db.questions.where('testId').equals(editingId).sortBy('order'));
      setLoaded(true);
    })();
  }, [editingId]);

  // One row per skill section, like the school's tests: Vocabulary /5, Reading /10, Grammar /10.
  // Writing is tested separately, so it is not included by default (add it with "Add question").
  const sectionRows = (): QRow[] => skills
    .filter((s) => s.name !== SKILL_WRITING)
    .map((s, i) => ({ label: sectionLabel(s.name), maxMarks: SECTION_MAX[s.name] ?? 10, skillId: s.id!, order: i }));

  // New tests start with the skill sections.
  useEffect(() => {
    if (!editingId && rows.length === 0 && skills.length) setRows(sectionRows());
  }, [skills.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i: number, patch: Partial<QRow>) => setRows((r) => r.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const addRows = (n: number) => setRows((r) => {
    const last = r[r.length - 1];
    const extra = Array.from({ length: n }, (_, k) => ({
      label: `Q${r.length + k + 1}`, maxMarks: last?.maxMarks ?? 2, skillId: last?.skillId ?? skills[0]?.id ?? 0, order: r.length + k,
    }));
    return [...r, ...extra];
  });
  const remove = (i: number) => setRows((r) => r.filter((_, j) => j !== i).map((q, j) => ({ ...q, order: j })));
  const total = rows.reduce((a, q) => a + (Number(q.maxMarks) || 0), 0);

  const save = async () => {
    if (!title.trim()) return;
    if (!rows.length) { toast(t('test.noQuestions')); return; }
    const termId = await termIdFor(date);
    const savedId = await db.transaction('rw', db.tests, db.questions, db.marks, async () => {
      const id = editingId ?? (await db.tests.add({ classId: cid, title: title.trim(), date, termId }));
      if (editingId) await db.tests.update(editingId, { title: title.trim(), date, termId });
      // Remove deleted questions (and their marks), then save the rest in order.
      const keep = new Set(rows.filter((q) => q.id).map((q) => q.id!));
      const old = await db.questions.where('testId').equals(id).toArray();
      for (const q of old) {
        if (!keep.has(q.id!)) {
          await db.marks.where('testId').equals(id).filter((m) => m.questionId === q.id).delete();
          await db.questions.delete(q.id!);
        }
      }
      for (const [i, q] of rows.entries()) {
        await db.questions.put({ ...q, testId: id, order: i, maxMarks: Math.max(0, Number(q.maxMarks) || 0), label: q.label.trim() || `Q${i + 1}` });
      }
      return id;
    });
    nav(`/classes/${cid}/tests/${savedId}`, { replace: true });
  };

  if (!loaded) return null;
  return (
    <>
      <Header back title={editingId ? t('test.edit') : t('test.new')}
        actions={<button className="btn-primary" onClick={save} disabled={!title.trim()}>{t('common.save')}</button>} />
      <Page>
        <Field label={t('test.name')}>
          <input className="input auto-dir" autoFocus={!editingId} placeholder="Unit 3 Reading Quiz" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('common.date')}>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} />
        </Field>

        <div className="section-title flex justify-between">
          <span>{t('test.questions')}</span>
          <span className="normal-case">{t('test.summary', { q: rows.length, m: total })}</span>
        </div>
        <div className="list">
          {rows.map((q, i) => (
            <div key={q.id ?? `new-${i}`} className="row gap-2">
              <input className="input w-20 shrink-0 px-2 text-center" aria-label="Label" value={q.label} onChange={(e) => update(i, { label: e.target.value })} />
              <select className="input min-w-0 flex-1 px-2" aria-label={t('test.skill')} value={q.skillId} onChange={(e) => update(i, { skillId: Number(e.target.value) })}>
                {skills.map((s) => <option key={s.id} value={s.id}>{skillLabel(s, lang)}{s.ccStandard ? ` (${s.ccStandard})` : ''}</option>)}
              </select>
              <input className="input w-16 shrink-0 px-2 text-center" type="number" inputMode="decimal" min={0} aria-label={t('test.maxMarks')}
                value={q.maxMarks} onChange={(e) => update(i, { maxMarks: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) })} />
              <button className="btn-icon h-9 w-9 shrink-0 text-rose-600" onClick={() => remove(i)} aria-label={t('common.delete')}><Icon name="x" className="h-5 w-5" /></button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button className="btn-soft flex-1" onClick={() => addRows(1)}><Icon name="plus" className="h-5 w-5" />{t('test.addQuestion')}</button>
          <button className="btn-soft flex-1" onClick={() => { const n = Number(prompt(t('test.howMany'), '5')); if (n > 0 && n <= 60) addRows(Math.floor(n)); }}>
            {t('test.addMany')}
          </button>
        </div>
        <button className="btn-soft mt-2 w-full" onClick={() => setRows(sectionRows())}>{t('test.sections')}</button>
        <p className="mt-3 text-xs text-slate-500">{t('test.sectionsHelp')}</p>
      </Page>
    </>
  );
}
