import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Word } from '../../db/types';
import { useSettings } from '../../db/settings';
import { deleteWordSet } from '../../db/repo';
import { Badge, Empty, Header, Page, TipCard, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { skillLabel } from '../../i18n/skills';
import { addDaysISO } from '../../utils/dates';
import { shareOrDownload } from '../../io/share';
import { wordToItem } from '../../games/bank';
import { availability, blankOut, GAMES, normalizePos } from '../../games/questions';
import { wordMastery, wordsToReview } from '../../games/mastery';
import { useMediaUrl } from '../../games/images';
import { addWords, duplicateWordSet, exportWordSet, readWordsExcel } from '../../games/wordSets';
import { AiFillSheet, BulkAddSheet, WordEditor } from './WordSheets';

/** What a word is missing for games (shown as small flags). */
/** One shared empty list, so memoized values do not recalculate on every render. */
const NONE: never[] = [];

export function missingFields(w: Word): ('definition' | 'example' | 'pos')[] {
  const out: ('definition' | 'example' | 'pos')[] = [];
  if (!w.definition?.trim()) out.push('definition');
  if (!blankOut(w.example, w.word)) out.push('example');
  if (!normalizePos(w.pos)) out.push('pos');
  return out;
}

export function WordSetEditor() {
  const { setId } = useParams();
  const id = Number(setId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const { aiEnabled, developingMin } = useSettings();
  const set = useLiveQuery(() => db.wordSets.get(id).then((s) => s ?? null), [id]);
  const words = useLiveQuery(() => db.words.where('setId').equals(id).sortBy('order'), [id]);
  const classes = useLiveQuery(() => db.classes.orderBy('name').toArray(), []) ?? [];
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) ?? [];
  const [statsClass, setStatsClass] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ open: boolean; word?: Word }>({ open: false });
  const [bulk, setBulk] = useState(false);
  const [ai, setAi] = useState(false);
  const excelRef = useRef<HTMLInputElement>(null);

  const linked = classes.filter((c) => set?.classIds.includes(c.id!));
  const cid = statsClass && set?.classIds.includes(statsClass) ? statsClass : linked[0]?.id ?? null;
  const responses = useLiveQuery(() => (cid ? db.responses.where('setId').equals(id).filter((r) => r.classId === cid).toArray() : []), [id, cid]) ?? NONE;
  const stats = useMemo(() => wordMastery(responses), [responses]);
  const review = useMemo(() => wordsToReview(stats, developingMin), [stats, developingMin]);
  const items = useMemo(() => (words ?? []).map((w) => wordToItem(w)), [words]);

  if (set === undefined || !words) return null;
  if (set === null) return <Page><Empty>404</Empty></Page>;

  const update = (patch: Partial<typeof set>) => db.wordSets.update(id, { ...patch, updatedAt: new Date().toISOString() });
  const toggleClass = (c: number) => update({ classIds: set.classIds.includes(c) ? set.classIds.filter((x) => x !== c) : [...set.classIds, c] });
  const needsAi = words.some((w) => missingFields(w).length || !w.arabic || !w.synonym);

  const onExcel = async (file?: File) => {
    if (!file) return;
    try {
      const list = await readWordsExcel(file);
      if (!list.length) { toast(t('words.excelNone')); return; }
      const r = await addWords(id, list);
      toast(t('words.addedN', { n: r.added, u: r.updated }));
    } catch (e) { toast(String(e)); }
  };
  const reteach = async () => {
    if (!cid || !review.length) return;
    const list = review.map((wid) => words.find((w) => w.id === wid)?.word).filter(Boolean).join(', ');
    await db.todos.add({ title: t('words.reteachTodo', { words: list }), notes: set.name, dueDate: addDaysISO(1), priority: 'medium', done: 0, classId: cid, createdAt: new Date().toISOString() });
    toast(t('words.reteachSaved'));
    nav(`/classes/${cid}/class-mode?tool=games&set=${id}&words=${review.join(',')}`);
  };

  return (
    <>
      <Header back="/words" title={set.name} subtitle={t('words.countN', { n: words.length })}
        actions={<>
          <button className="btn-icon" onClick={async () => { const f = await exportWordSet(id); await shareOrDownload(f.blob, f.filename); }} aria-label={t('words.share')} title={t('words.share')}><Icon name="download" className="h-5 w-5" /></button>
          <button className="btn-icon" onClick={async () => { const nid = await duplicateWordSet(id, `${set.name} (${t('words.copy')})`); toast(t('words.duplicated')); nav(`/words/${nid}`); }} aria-label={t('words.duplicate')} title={t('words.duplicate')}><Icon name="copy" className="h-5 w-5" /></button>
          <button className="btn-icon text-rose-600" onClick={async () => { if (confirm(t('words.deleteConfirm'))) { await deleteWordSet(id); nav('/words'); } }} aria-label={t('common.delete')}><Icon name="trash" className="h-5 w-5" /></button>
        </>} />
      <Page>
        <TipCard id="word-set" title={t('tips.wordSet.title')}>{t('tips.wordSet.body')}</TipCard>

        <div className="card mb-4 space-y-3">
          <input className="input font-semibold" defaultValue={set.name} key={set.name} aria-label={t('words.name')}
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== set.name) void update({ name: v }); }} />
          <label className="block">
            <span className="label">{t('words.skill')}</span>
            <select className="input" value={set.skillId ?? ''} onChange={(e) => update({ skillId: e.target.value ? Number(e.target.value) : undefined })}>
              {skills.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{skillLabel(s, lang)}{s.ccStandard ? ` (${s.ccStandard})` : ''}</option>)}
            </select>
          </label>
          <div>
            <span className="label">{t('words.classes')}</span>
            <div className="flex flex-wrap gap-2">
              {classes.map((c) => <button key={c.id} className={set.classIds.includes(c.id!) ? 'chip-on' : 'chip-off'} onClick={() => toggleClass(c.id!)}>{c.name}</button>)}
            </div>
          </div>
          {linked.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {linked.map((c) => (
                <button key={c.id} className="btn-primary !min-h-[42px] text-sm" onClick={() => nav(`/classes/${c.id}/class-mode?tool=games&set=${id}`)}>
                  <Icon name="play" className="h-4 w-4" />{t('words.playIn', { c: c.name })}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button className="btn-soft" onClick={() => setEdit({ open: true })}><Icon name="plus" className="h-5 w-5" />{t('words.addWord')}</button>
          <button className="btn-soft" onClick={() => setBulk(true)}><Icon name="clipboard" className="h-5 w-5" />{t('words.paste')}</button>
          <button className="btn-soft" onClick={() => excelRef.current?.click()}><Icon name="table" className="h-5 w-5" />{t('words.fromExcel')}</button>
          {aiEnabled && <button className="btn-tint" onClick={() => setAi(true)} disabled={!words.length || !needsAi}><Icon name="sparkles" className="h-5 w-5" />{t('words.aiFill')}</button>}
        </div>
        <input ref={excelRef} type="file" accept=".xlsx,.xlsm,.xls,.csv" className="hidden" onChange={(e) => { void onExcel(e.target.files?.[0]); e.target.value = ''; }} />

        {/* Results for one class: per-word % and the words to reteach. */}
        {linked.length > 0 && stats.size > 0 && (
          <div className="card mb-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="flex-1 font-semibold">{t('words.results')}</span>
              {linked.length > 1 && linked.map((c) => <button key={c.id} className={cid === c.id ? 'chip-on' : 'chip-off'} onClick={() => setStatsClass(c.id!)}>{c.name}</button>)}
            </div>
            <p className="text-sm text-slate-500">{t('words.resultsSummary', { n: stats.size, r: review.length, p: developingMin })}</p>
            {review.length > 0 && (
              <>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {review.map((wid) => { const w = words.find((x) => x.id === wid); return w ? <Badge key={wid} color="red">{w.word} · {Math.round(stats.get(wid)!.pct)}%</Badge> : null; })}
                </div>
                <button className="btn-primary mt-3 w-full" onClick={reteach}><Icon name="refresh" className="h-5 w-5" />{t('words.reteach')}</button>
              </>
            )}
          </div>
        )}

        {words.length === 0 ? <Empty icon="book">{t('words.noWords')}</Empty> : (
          <div className="list">
            {words.map((w) => <WordRow key={w.id} w={w} pct={stats.get(w.id!)?.pct} weak={developingMin} onClick={() => setEdit({ open: true, word: w })} />)}
          </div>
        )}

        {words.length > 0 && (
          <>
            <p className="section-title">{t('words.gamesAvailable')}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {GAMES.map((g) => {
                const a = availability(g.type, items);
                return (
                  <div key={g.type} className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-sm ${a.ok ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900' : 'border-dashed border-slate-300 text-slate-500 dark:border-slate-700'}`}>
                    <span className="text-lg">{g.icon}</span>
                    <span className="flex-1 font-medium">{t(`game.${g.type}`)}</span>
                    {a.ok ? <span className="text-emerald-600">✓</span> : <span className="text-xs">{t(`game.needs.${a.missing ?? 'definition'}`)}</span>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Page>
      <WordEditor open={edit.open} onClose={() => setEdit({ open: false })} setId={id} word={edit.word} nextOrder={words.length} />
      <BulkAddSheet open={bulk} onClose={() => setBulk(false)} setId={id} />
      {aiEnabled && <AiFillSheet open={ai} onClose={() => setAi(false)} words={words} />}
    </>
  );
}

function WordRow({ w, pct, weak, onClick }: { w: Word; pct?: number; weak: number; onClick: () => void }) {
  const { t } = useT();
  const url = useMediaUrl(w.imageId);
  const missing = missingFields(w);
  return (
    <button className="row" onClick={onClick}>
      {url ? <img src={url} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-bold text-slate-500 dark:bg-slate-800">{w.word.slice(0, 2)}</span>}
      <span className="min-w-0 flex-1" dir="ltr">
        <span className="block truncate text-start font-semibold">{w.word}{w.pos && <span className="ms-1.5 text-xs font-normal text-slate-500">{w.pos}</span>}</span>
        <span className="block truncate text-start text-xs text-slate-500">{w.definition || '—'}</span>
      </span>
      {missing.length > 0 && <span className="text-xs text-amber-600" title={missing.map((m) => t(`words.missing.${m}`)).join(', ')}>⚠ {missing.length}</span>}
      {pct !== undefined && <Badge color={pct < weak ? 'red' : pct < 85 ? 'amber' : 'green'}>{Math.round(pct)}%</Badge>}
    </button>
  );
}
