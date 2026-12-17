// Word set actions: add words, duplicate, share with colleagues (a small file) and Excel import.
import { db } from '../db/schema';
import type { Word, WordSet } from '../db/types';
import { SKILL_VOCAB } from '../db/strategyLibrary';
import { packValue, unpackValue } from '../io/backup';
import type { ParsedWord } from './parse';
import { wordsFromRows } from './parse';

const FILE_KIND = 'teachdesk-word-set';

/** The Vocabulary skill id (default skill for new word sets). */
export async function vocabSkillId(): Promise<number | undefined> {
  return (await db.skills.where('name').equals(SKILL_VOCAB).first())?.id;
}

export async function createWordSet(name: string, classIds: number[]): Promise<number> {
  const now = new Date().toISOString();
  return db.wordSets.add({ name: name.trim() || 'Word set', classIds, skillId: await vocabSkillId(), createdAt: now, updatedAt: now });
}

/** Add words to a set. Words already in the set (same spelling) get their empty fields filled instead. */
export async function addWords(setId: number, list: ParsedWord[]): Promise<{ added: number; updated: number }> {
  const existing = await db.words.where('setId').equals(setId).toArray();
  let order = existing.reduce((m, w) => Math.max(m, w.order), -1) + 1;
  let added = 0, updated = 0;
  await db.transaction('rw', [db.words, db.wordSets], async () => {
    for (const p of list) {
      const same = existing.find((w) => w.word.toLowerCase() === p.word.toLowerCase());
      if (same) {
        const patch: Partial<Word> = {};
        for (const f of ['pos', 'definition', 'example', 'arabic', 'synonym', 'antonym'] as const) if (!same[f] && p[f]) patch[f] = p[f];
        if (Object.keys(patch).length) { await db.words.update(same.id!, patch); updated++; }
        continue;
      }
      await db.words.add({ setId, order: order++, ...p });
      added++;
    }
    await db.wordSets.update(setId, { updatedAt: new Date().toISOString() });
  });
  return { added, updated };
}

/** Copy a set with all its words and pictures. */
export async function duplicateWordSet(setId: number, copyName: string): Promise<number> {
  const set = (await db.wordSets.get(setId))!;
  const words = await db.words.where('setId').equals(setId).sortBy('order');
  const now = new Date().toISOString();
  const id = await db.wordSets.add({ ...set, id: undefined, name: copyName, createdAt: now, updatedAt: now });
  for (const w of words) {
    let imageId: number | undefined;
    if (w.imageId !== undefined) {
      const m = await db.media.get(w.imageId);
      if (m) imageId = await db.media.add({ ...m, id: undefined });
    }
    await db.words.add({ ...w, id: undefined, setId: id, imageId });
  }
  return id;
}

interface SetFile { app: 'TeachDesk'; kind: typeof FILE_KIND; version: 1; name: string; skill?: string; words: (Omit<Word, 'id' | 'setId' | 'imageId'> & { image?: unknown })[] }

/** A small file with the set's words and pictures, to share with a colleague. */
export async function exportWordSet(setId: number): Promise<{ blob: Blob; filename: string }> {
  const set = (await db.wordSets.get(setId))!;
  const skill = set.skillId ? (await db.skills.get(set.skillId))?.name : undefined;
  const words = await db.words.where('setId').equals(setId).sortBy('order');
  const out: SetFile = { app: 'TeachDesk', kind: FILE_KIND, version: 1, name: set.name, skill, words: [] };
  for (const w of words) {
    const m = w.imageId !== undefined ? await db.media.get(w.imageId) : undefined;
    const { id: _id, setId: _s, imageId: _i, ...rest } = w;
    out.words.push({ ...rest, ...(m ? { image: await packValue(m.blob) } : {}) });
  }
  const safe = set.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'words';
  return { blob: new Blob([JSON.stringify(out)], { type: 'application/json' }), filename: `${safe}.teachdesk-words.json` };
}

export class NotAWordSet extends Error {}

/** Import a shared set file as a new set (linked to `classId` when given). Returns the new set id. */
export async function importWordSetFile(file: File, classId?: number): Promise<number> {
  let parsed: SetFile;
  try { parsed = JSON.parse(await file.text()); } catch { throw new NotAWordSet(); }
  if (parsed?.app !== 'TeachDesk' || parsed.kind !== FILE_KIND || !Array.isArray(parsed.words)) throw new NotAWordSet();
  const skillId = parsed.skill ? (await db.skills.where('name').equals(parsed.skill).first())?.id : undefined;
  const now = new Date().toISOString();
  const setId = await db.wordSets.add({ name: String(parsed.name || 'Word set'), classIds: classId ? [classId] : [], skillId: skillId ?? (await vocabSkillId()), createdAt: now, updatedAt: now } as WordSet);
  let order = 0;
  for (const w of parsed.words) {
    if (!w?.word) continue;
    let imageId: number | undefined;
    const blob = w.image ? unpackValue(w.image) : undefined;
    if (blob instanceof Blob) imageId = await db.media.add({ blob, mime: blob.type || 'image/jpeg', width: 0, height: 0, createdAt: now });
    await db.words.add({
      setId, order: order++, word: String(w.word), pos: w.pos, definition: w.definition, example: w.example,
      arabic: w.arabic, synonym: w.synonym, antonym: w.antonym, imageId,
    });
  }
  return setId;
}

/** Words from the first sheet of an Excel file (header row optional). */
export async function readWordsExcel(file: File): Promise<ParsedWord[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer());
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false });
  return wordsFromRows(rows);
}
