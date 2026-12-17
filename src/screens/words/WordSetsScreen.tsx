import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { Badge, Empty, Fab, Field, Header, Page, Sheet, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { createWordSet, importWordSetFile, NotAWordSet } from '../../games/wordSets';

/** All word sets (the shared library), filtered by class. */
export function WordSetsScreen() {
  const { t } = useT();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const classFilter = Number(params.get('class')) || null;
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []) ?? [];
  const sets = useLiveQuery(() => db.wordSets.orderBy('updatedAt').reverse().toArray(), []);
  const counts = useLiveQuery(async () => {
    const all = await db.words.toArray();
    const m = new Map<number, number>();
    all.forEach((w) => m.set(w.setId, (m.get(w.setId) ?? 0) + 1));
    return m;
  }, []) ?? new Map<number, number>();
  const [newOpen, setNewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const shown = (sets ?? []).filter((s) => !classFilter || s.classIds.includes(classFilter));
  const className = (id: number) => classes.find((c) => c.id === id)?.name;

  const onImport = async (file?: File) => {
    if (!file) return;
    try {
      const id = await importWordSetFile(file, classFilter ?? undefined);
      toast(t('words.imported'));
      nav(`/words/${id}`);
    } catch (e) {
      toast(e instanceof NotAWordSet ? t('words.notAFile') : String(e));
    }
  };

  return (
    <>
      <Header back={classFilter ? `/classes/${classFilter}` : true} title={t('words.title')}
        actions={<>
          <button className="btn-icon" onClick={() => fileRef.current?.click()} aria-label={t('words.importFile')} title={t('words.importFile')}><Icon name="upload" className="h-5 w-5" /></button>
          <button className="btn-icon" onClick={() => setNewOpen(true)} aria-label={t('words.new')}><Icon name="plus" /></button>
        </>} />
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} />
      <Page>
        <TipCard id="word-sets" title={t('tips.words.title')}>{t('tips.words.body')}</TipCard>
        {classes.length > 0 && (
          <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
            <button className={!classFilter ? 'chip-on' : 'chip-off'} onClick={() => setParams({}, { replace: true })}>{t('words.allSets')}</button>
            {classes.map((c) => (
              <button key={c.id} className={classFilter === c.id ? 'chip-on' : 'chip-off'} onClick={() => setParams({ class: String(c.id) }, { replace: true })}>{c.name}</button>
            ))}
          </div>
        )}
        {sets && shown.length === 0 && (
          <Empty icon="book" action={<button className="btn-primary" onClick={() => setNewOpen(true)}><Icon name="plus" className="h-5 w-5" />{t('words.new')}</button>}>
            {t('words.empty')}
          </Empty>
        )}
        {shown.length > 0 && (
          <div className="list">
            {shown.map((s) => (
              <button key={s.id} className="row" onClick={() => nav(`/words/${s.id}`)}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-lg dark:bg-violet-950">📚</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="text-xs text-slate-500">{t('words.countN', { n: counts.get(s.id!) ?? 0 })}</span>
                </span>
                <span className="flex flex-wrap justify-end gap-1">
                  {s.classIds.map((id) => className(id) && <Badge key={id} color="teal">{className(id)}</Badge>)}
                  {!s.classIds.length && <Badge>{t('words.library')}</Badge>}
                </span>
                <Icon name="chevron" className="h-5 w-5 text-slate-400 rtl:rotate-180" />
              </button>
            ))}
          </div>
        )}
      </Page>
      <Fab onClick={() => setNewOpen(true)} label={t('words.new')} />
      <NewSetSheet open={newOpen} onClose={() => setNewOpen(false)} defaultClass={classFilter} onCreated={(id) => nav(`/words/${id}`)} />
    </>
  );
}

function NewSetSheet({ open, onClose, defaultClass, onCreated }: { open: boolean; onClose: () => void; defaultClass: number | null; onCreated: (id: number) => void }) {
  const { t } = useT();
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []) ?? [];
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<number[] | null>(null);
  const chosen = picked ?? (defaultClass ? [defaultClass] : []);
  const create = async () => {
    const id = await createWordSet(name, chosen);
    setName(''); setPicked(null); onClose(); onCreated(id);
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('words.new')}
      footer={<button className="btn-primary flex-1" onClick={create} disabled={!name.trim()}>{t('common.save')}</button>}>
      <Field label={t('words.name')}><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('words.namePlaceholder')} autoFocus /></Field>
      <p className="label">{t('words.classes')}</p>
      <div className="flex flex-wrap gap-2">
        {classes.map((c) => (
          <button key={c.id} className={chosen.includes(c.id!) ? 'chip-on' : 'chip-off'}
            onClick={() => setPicked(chosen.includes(c.id!) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id!])}>{c.name}</button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t('words.classesHint')}</p>
    </Sheet>
  );
}
