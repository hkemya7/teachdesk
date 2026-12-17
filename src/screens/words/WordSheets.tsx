import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Word } from '../../db/types';
import { useSettings } from '../../db/settings';
import { Field, Sheet, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { parseWordList, type ParsedWord } from '../../games/parse';
import { blankOut, normalizePos } from '../../games/questions';
import { saveImage, useMediaUrl } from '../../games/images';
import { addWords } from '../../games/wordSets';
import type { AiErrorKind, AiWordFill } from '../../ai/anthropic';

type WordForm = Omit<Word, 'id' | 'setId' | 'order'>;
const EMPTY: WordForm = { word: '', pos: '', definition: '', example: '', arabic: '', synonym: '', antonym: '' };

/** Add or edit one word, with an optional picture (camera or photo library). */
export function WordEditor({ open, onClose, setId, word, nextOrder }: { open: boolean; onClose: () => void; setId: number; word?: Word; nextOrder: number }) {
  const { t } = useT();
  const [form, setForm] = useState<WordForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) setForm(word ? { ...EMPTY, ...word } : EMPTY); }, [open, word]);
  const url = useMediaUrl(form.imageId);
  const set = (p: Partial<WordForm>) => setForm((f) => ({ ...f, ...p }));
  const exampleOk = !form.example?.trim() || blankOut(form.example, form.word) !== null;

  const pickImage = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const id = await saveImage(file);
      if (form.imageId !== undefined && form.imageId !== word?.imageId) await db.media.delete(form.imageId); // replaced before saving
      set({ imageId: id });
    } catch { toast(t('words.imageError')); }
    setBusy(false);
  };
  const save = async () => {
    const w = form.word.trim();
    if (!w) return;
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || undefined : v])) as WordForm;
    if (word) {
      if (word.imageId !== undefined && word.imageId !== clean.imageId) await db.media.delete(word.imageId);
      await db.words.update(word.id!, { ...clean, word: w });
    } else await db.words.add({ ...clean, word: w, setId, order: nextOrder });
    await db.wordSets.update(setId, { updatedAt: new Date().toISOString() });
    onClose();
  };
  const remove = async () => {
    if (!word || !confirm(t('words.deleteWord'))) return;
    if (word.imageId !== undefined) await db.media.delete(word.imageId);
    await db.words.delete(word.id!);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={word ? t('words.editWord') : t('words.addWord')}
      footer={<>
        {word && <button className="btn-soft text-rose-600" onClick={remove}><Icon name="trash" className="h-5 w-5" /></button>}
        <button className="btn-primary flex-1" onClick={save} disabled={!form.word.trim() || busy}>{t('common.save')}</button>
      </>}>
      <div dir="ltr">
        <Field label={t('words.word')}><input className="input text-lg font-semibold" value={form.word} onChange={(e) => set({ word: e.target.value })} autoFocus={!word} autoCapitalize="none" /></Field>
        <Field label={t('words.pos')}>
          <div className="flex flex-wrap gap-1.5">
            {(['noun', 'verb', 'adjective', 'adverb'] as const).map((p) => (
              <button key={p} type="button" className={normalizePos(form.pos) === p ? 'chip-on' : 'chip-off'} onClick={() => set({ pos: normalizePos(form.pos) === p ? '' : p })}>{t(`pos.${p}`)}</button>
            ))}
          </div>
        </Field>
        <Field label={t('words.definition')} hint={t('words.definitionHint')}><textarea className="input min-h-[64px]" value={form.definition} onChange={(e) => set({ definition: e.target.value })} /></Field>
        <Field label={t('words.example')} hint={exampleOk ? t('words.exampleHint') : <span className="text-amber-600">{t('words.exampleMissingWord')}</span>}>
          <textarea className="input min-h-[64px]" value={form.example} onChange={(e) => set({ example: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('words.synonym')}><input className="input" value={form.synonym} onChange={(e) => set({ synonym: e.target.value })} autoCapitalize="none" /></Field>
          <Field label={t('words.antonym')}><input className="input" value={form.antonym} onChange={(e) => set({ antonym: e.target.value })} autoCapitalize="none" /></Field>
        </div>
      </div>
      <Field label={t('words.arabic')}><input className="input" dir="rtl" value={form.arabic} onChange={(e) => set({ arabic: e.target.value })} /></Field>
      <span className="label">{t('words.picture')}</span>
      <div className="flex items-center gap-3">
        {url ? <img src={url} alt="" className="h-24 w-24 rounded-2xl object-cover" /> : <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-dashed border-slate-300 text-3xl text-slate-300 dark:border-slate-700">🖼️</div>}
        <div className="flex flex-col gap-2">
          <button type="button" className="btn-soft" onClick={() => fileRef.current?.click()} disabled={busy}><Icon name="upload" className="h-5 w-5" />{url ? t('words.changePicture') : t('words.addPicture')}</button>
          {url && <button type="button" className="btn-soft text-rose-600" onClick={() => set({ imageId: undefined })}>{t('words.removePicture')}</button>}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">{t('words.pictureHint')}</p>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ''; }} />
    </Sheet>
  );
}

/** Paste many words at once; a preview flags what is missing before anything is saved. */
export function BulkAddSheet({ open, onClose, setId }: { open: boolean; onClose: () => void; setId: number }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseWordList(text), [text]);
  const add = async () => {
    const r = await addWords(setId, parsed);
    toast(t('words.addedN', { n: r.added, u: r.updated }));
    setText('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t('words.paste')}
      footer={<button className="btn-primary flex-1" onClick={add} disabled={!parsed.length}>{t('words.addN', { n: parsed.length })}</button>}>
      <p className="mb-2 text-sm text-slate-500">{t('words.pasteHelp')}</p>
      <pre dir="ltr" className="mb-2 overflow-x-auto rounded-xl bg-slate-100 p-2 text-xs dark:bg-slate-800">{'reluctant | adjective | not wanting to do something | He was reluctant to leave.\nharvest - the crops collected from the fields\nbrave'}</pre>
      <textarea dir="ltr" className="input min-h-[140px] font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="word | part of speech | definition | example" />
      {parsed.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-2xl ring-1 ring-slate-200 dark:ring-slate-800" dir="ltr">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800"><tr>{['Word', 'POS', 'Definition', 'Example'].map((h) => <th key={h} className="px-2 py-1.5 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {parsed.map((w) => (
                <tr key={w.word} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1.5 font-semibold">{w.word}</td>
                  <Cell v={w.pos} warn={!normalizePos(w.pos)} />
                  <Cell v={w.definition} warn={!w.definition} />
                  <Cell v={w.example} warn={!blankOut(w.example, w.word)} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {parsed.length > 0 && <p className="mt-2 text-xs text-slate-500">{t('words.previewHint')}</p>}
    </Sheet>
  );
}

const Cell = ({ v, warn }: { v?: string; warn: boolean }) => (
  <td className={`max-w-[180px] truncate px-2 py-1.5 ${warn ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : ''}`}>{v || '—'}</td>
);

/** Ask the AI to fill missing fields (only the words are sent). The teacher reviews before saving. */
export function AiFillSheet({ open, onClose, words }: { open: boolean; onClose: () => void; words: Word[] }) {
  const { t } = useT();
  const { aiKey, aiModel } = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [proposals, setProposals] = useState<{ word: Word; patch: Partial<ParsedWord> }[] | null>(null);
  useEffect(() => { if (open) { setProposals(null); setError(''); } }, [open]);
  const fields = ['pos', 'definition', 'example', 'arabic', 'synonym', 'antonym'] as const;

  const run = async () => {
    setBusy(true); setError('');
    try {
      const { fillWords } = await import('../../ai/anthropic');
      const res = await fillWords({ apiKey: aiKey, model: aiModel, words: words.map((w) => ({ word: w.word, pos: w.pos, definition: w.definition, example: w.example, arabic: w.arabic, synonym: w.synonym, antonym: w.antonym })) });
      const byWord = new Map(res.map((r) => [r.word.toLowerCase(), r]));
      setProposals(words.flatMap((w) => {
        const r = byWord.get(w.word.toLowerCase()) as AiWordFill | undefined;
        if (!r) return [];
        const patch: Partial<ParsedWord> = {};
        for (const f of fields) if (!w[f]?.trim() && r[f]?.trim()) patch[f] = r[f].trim();
        // An example only helps if it really contains the word.
        if (patch.example && !blankOut(patch.example, w.word)) delete patch.example;
        return Object.keys(patch).length ? [{ word: w, patch }] : [];
      }));
    } catch (e) {
      // The AI module is loaded on demand, so its error class is recognised by its `kind`.
      const kind = (e as { kind?: AiErrorKind }).kind;
      setError(kind ? t(`ai.err.${kind}`) : String(e));
    }
    setBusy(false);
  };
  const apply = async () => {
    for (const p of proposals ?? []) await db.words.update(p.word.id!, p.patch);
    toast(t('words.aiApplied', { n: proposals?.length ?? 0 }));
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('words.aiFill')}
      footer={proposals ? <button className="btn-primary flex-1" onClick={apply} disabled={!proposals.length}>{t('words.aiApply', { n: proposals.length })}</button>
        : <button className="btn-primary flex-1" onClick={run} disabled={busy || !aiKey}>{busy ? t('ai.thinking') : t('words.aiRun')}</button>}>
      <p className="mb-3 text-sm text-slate-500">{t('words.aiHelp')}</p>
      {!aiKey && <p className="text-sm text-amber-700">{t('ai.noKey')} <Link to="/settings/ai" className="underline">{t('ai.settings')}</Link></p>}
      {error && <p className="rounded-xl bg-rose-50 p-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {proposals && proposals.length === 0 && <p className="text-sm text-slate-500">{t('words.aiNothing')}</p>}
      {proposals && proposals.length > 0 && (
        <div className="space-y-2" dir="ltr">
          {proposals.map(({ word, patch }) => (
            <div key={word.id} className="rounded-2xl border border-slate-200 p-2.5 text-sm dark:border-slate-800">
              <p className="font-semibold">{word.word}</p>
              {fields.filter((f) => patch[f]).map((f) => (
                <p key={f} className="text-slate-600 dark:text-slate-300"><span className="text-xs font-semibold uppercase text-slate-400">{t(`words.${f === 'pos' ? 'pos' : f}`)}</span> <span dir={f === 'arabic' ? 'rtl' : undefined}>{patch[f]}</span></p>
              ))}
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
