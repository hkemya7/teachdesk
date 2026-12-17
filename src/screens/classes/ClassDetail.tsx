import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Student } from '../../db/types';
import { useSettings, type QuickTag } from '../../db/settings';
import { Avatar, Badge, Empty, Header, Page, PillTabs, TipCard, toast, useMediaQuery } from '../../components/ui';
import { ClassSummary } from './ClassSummary';
import { Icon } from '../../components/Icon';
import { SwipeRow } from '../../components/SwipeRow';
import { useT } from '../../i18n/useT';
import { deleteClass, deleteStudent, displayName } from '../../db/repo';
import { addQuickTagNote, tagLabel } from '../../db/notes';
import { ClassEditor } from './ClassEditor';
import { StudentEditor } from '../students/StudentEditor';
import { IncidentList } from '../incidents/IncidentsScreen';
import { TestList } from '../tests/TestList';
import { QuarterCards } from '../grades/GradebookScreen';
import { useExcelExport } from '../../io/useExcelExport';

type Tab = 'students' | 'tests' | 'grades' | 'incidents' | 'more';

export function ClassDetail() {
  const { classId } = useParams();
  const id = Number(classId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const wide = useMediaQuery('(min-width: 768px)');
  const { quickTags } = useSettings();
  const [tab, setTab] = useState<Tab>('students');
  const [classEdit, setClassEdit] = useState(false);
  const [studentEdit, setStudentEdit] = useState<{ open: boolean; s?: Student }>({ open: false });
  const [activeTag, setActiveTag] = useState<QuickTag | null>(null);
  const [query, setQuery] = useState('');
  const exportToExcel = useExcelExport();

  // undefined = still loading, null = not found
  const cls = useLiveQuery(() => db.classes.get(id).then((c) => c ?? null), [id]);
  const students = useLiveQuery(() => db.students.where('classId').equals(id).sortBy('name'), [id]) ?? [];
  const notes = useLiveQuery(() => db.notes.where('classId').equals(id).toArray(), [id]) ?? [];

  if (cls === undefined) return null;
  if (cls === null) return <Page><Empty>404</Empty></Page>;

  const tally = (sid: number) => {
    const ns = notes.filter((n) => n.studentId === sid && n.kind === 'behavior');
    return { pos: ns.filter((n) => n.tone === 'positive').length, con: ns.filter((n) => n.tone === 'concern').length };
  };

  // In tag mode, tapping a student saves the selected tag instantly.
  const onStudentTap = async (s: Student) => {
    if (activeTag) {
      await addQuickTagNote(s, activeTag, lang);
      toast(t('note.saved', { t: `${displayName(s, lang)} · ${tagLabel(activeTag, lang)}` }));
      return;
    }
    nav(`/classes/${id}/students/${s.id}`);
  };

  const q = query.trim().toLowerCase();
  const shown = students.filter((s) => !q || `${s.name} ${s.nameAr ?? ''} ${s.schoolId}`.toLowerCase().includes(q));

  return (
    <>
      <Header back={wide ? undefined : '/classes'} title={cls.name} subtitle={`${cls.subject} · ${cls.academicYear} · ${t('classes.count', { n: students.length })}`}
        actions={<>
          <button className="btn-icon" onClick={() => setClassEdit(true)} aria-label={t('common.edit')}><Icon name="pencil" className="h-5 w-5" /></button>
          <button className="btn-icon text-rose-600" aria-label={t('common.delete')}
            onClick={async () => { if (confirm(t('classes.deleteConfirm'))) { await deleteClass(id); nav('/classes'); } }}>
            <Icon name="trash" className="h-5 w-5" />
          </button>
        </>} />
      <Page>
        <ClassSummary classId={id} />
        <TipCard id="class-page" title={t('tips.class.title')}>{t('tips.class.body')}</TipCard>
        <PillTabs<Tab> value={tab} onChange={setTab} options={[
          { value: 'students', label: t('classes.students'), icon: 'users', count: students.length },
          { value: 'tests', label: t('classes.tests'), icon: 'clipboard' },
          { value: 'grades', label: t('classes.grades'), icon: 'table' },
          { value: 'incidents', label: t('classes.incidents'), icon: 'flag' },
          { value: 'more', label: t('classes.more'), icon: 'grid' },
        ]} />

        {tab === 'students' && (
          <>
            <div className="mt-4 flex gap-2">
              <button className="btn-soft flex-1" onClick={() => setStudentEdit({ open: true })}><Icon name="plus" className="h-5 w-5" />{t('student.add')}</button>
              <Link className="btn-soft flex-1" to={`/classes/${id}/import`}><Icon name="upload" className="h-5 w-5" />{t('smart.button')}</Link>
            </div>
            {students.length > 0 && (
              <div className="mt-2 flex gap-2">
                <Link className="btn-soft flex-1" to={`/classes/${id}/attendance`}><Icon name="calendar" className="h-5 w-5" />{t('att.title')}</Link>
                <Link className="btn-soft flex-1" to={`/classes/${id}/class-mode`}><Icon name="present" className="h-5 w-5" />{t('cm.title')}</Link>
              </div>
            )}

            {/* Quick-tag bar: pick a tag, then tap students to apply it. */}
            {students.length > 0 && (
              <>
                <p className="section-title">{t('note.quickTags')}</p>
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                  {quickTags.map((tag) => (
                    <button key={tag.id} onClick={() => setActiveTag(activeTag?.id === tag.id ? null : tag)}
                      className={activeTag?.id === tag.id ? 'chip-on' : `chip-off ${tag.tone === 'positive' ? '!text-emerald-700 dark:!text-emerald-400' : '!text-rose-700 dark:!text-rose-400'}`}>
                      {tag.tone === 'positive' ? '+' : '−'} {tagLabel(tag, lang)}
                    </button>
                  ))}
                </div>
                {activeTag && <p className="mt-2 rounded-xl bg-brand-50 p-2 text-center text-sm text-brand-800 dark:bg-brand-900 dark:text-brand-100">
                  {tagLabel(activeTag, lang)} → {t('classes.students')} ✓</p>}
              </>
            )}

            {students.length > 8 && (
              <input className="input mt-4" type="search" placeholder={t('common.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
            )}

            {students.length === 0 ? <Empty icon="users">{t('student.empty')}</Empty> : (
              <div className="list mt-4">
                {shown.map((s) => {
                  const { pos, con } = tally(s.id!);
                  return (
                    <SwipeRow key={s.id} onTap={() => onStudentTap(s)} actions={[
                      { label: t('common.edit'), color: 'bg-slate-500', onClick: () => setStudentEdit({ open: true, s }) },
                      { label: t('common.delete'), color: 'bg-rose-600', onClick: () => { if (confirm(t('student.deleteConfirm'))) deleteStudent(s.id!); } },
                    ]}>
                      <div className="row cursor-pointer">
                        <Avatar name={s.name} />
                        <div className="min-w-0 flex-1">
                          <div className="auto-dir truncate font-medium">{displayName(s, lang)}</div>
                          <div className="text-xs text-slate-500">{s.schoolId || '—'}</div>
                        </div>
                        {pos > 0 && <Badge color="green">+{pos}</Badge>}
                        {con > 0 && <Badge color="red">−{con}</Badge>}
                        {!activeTag && <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />}
                      </div>
                    </SwipeRow>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'tests' && <div className="mt-4"><TestList classId={id} /></div>}

        {tab === 'grades' && (
          <div className="mt-4">
            <QuarterCards classId={id} />
            <Link to={`/classes/${id}/import`} className="btn-soft mt-3 w-full"><Icon name="upload" className="h-5 w-5" />{t('smart.button')}</Link>
          </div>
        )}

        {tab === 'incidents' && <div className="mt-4"><IncidentList classId={id} /></div>}

        {tab === 'more' && (
          <div className="mt-4 grid gap-3">
            <button className="btn-primary" onClick={() => exportToExcel(id)}>
              <Icon name="download" className="h-5 w-5" />{t('excel.exportClass')}
            </button>
            <Link className="btn-soft" to={`/analysis?class=${id}`}><Icon name="chart" className="h-5 w-5" />{t('analysis.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/attendance`}><Icon name="calendar" className="h-5 w-5" />{t('att.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/class-mode`}><Icon name="present" className="h-5 w-5" />{t('cm.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/parent-reports`}><Icon name="note" className="h-5 w-5" />{t('prep.title')}</Link>
            <Link className="btn-soft" to={`/words?class=${id}`}><Icon name="book" className="h-5 w-5" />{t('words.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/exit-tickets`}><Icon name="clipboard" className="h-5 w-5" />{t('exit.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/rubrics`}><Icon name="table" className="h-5 w-5" />{t('rubric.title')}</Link>
            <Link className="btn-soft" to={`/classes/${id}/interventions`}><Icon name="users" className="h-5 w-5" />{t('plan.title')}</Link>
          </div>
        )}
      </Page>
      <ClassEditor open={classEdit} onClose={() => setClassEdit(false)} cls={cls} />
      <StudentEditor open={studentEdit.open} onClose={() => setStudentEdit({ open: false })} cls={cls} student={studentEdit.s} />
    </>
  );
}
