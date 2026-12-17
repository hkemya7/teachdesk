// Turns bank items into game questions. Pure functions (no database, no UI) so they are easy to test.
import type { GameType } from '../db/types';
import type { BankItem } from './bank';
import { secureRandom, type Rand } from '../classmode/picker';
import { shuffle } from '../classmode/groups';

/** What a word needs for a game. Shown to the teacher when a game is not available yet. */
export type Field = 'definition' | 'example' | 'image' | 'pos' | 'synant' | 'words4' | 'more';

export interface GameInfo { type: GameType; icon: string; needs: Field[]; board?: boolean }

/** All games, in the order they are offered. `board` games have their own screen (memory, quiz board, tic-tac-toe). */
export const GAMES: GameInfo[] = [
  { type: 'flash', icon: '🃏', needs: ['definition'] },
  { type: 'match', icon: '🎯', needs: ['definition', 'words4'] },
  { type: 'gap', icon: '✏️', needs: ['example'] },
  { type: 'picture', icon: '🖼️', needs: ['image'] },
  { type: 'unscramble', icon: '🔤', needs: [] },
  { type: 'mystery', icon: '🎈', needs: ['definition'] },
  { type: 'truefalse', icon: '⚖️', needs: ['definition'] },
  { type: 'pos', icon: '🏷️', needs: ['pos'] },
  { type: 'synant', icon: '↔️', needs: ['synant', 'words4'] },
  { type: 'memory', icon: '🧠', needs: ['definition'], board: true },
  { type: 'board', icon: '🏆', needs: ['words4'], board: true },
  { type: 'tictactoe', icon: '⭕', needs: [], board: true },
];

export const POS = ['noun', 'verb', 'adjective', 'adverb'] as const;
export type Pos = (typeof POS)[number];

/** "n.", "Noun", "adj", "اسم"… → one of the four main parts of speech (others → null). */
export function normalizePos(pos?: string): Pos | null {
  const p = (pos ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!p) return null;
  if (/^(n|noun|nouns|اسم)$/.test(p)) return 'noun';
  if (/^(v|vb|verb|verbs|فعل)$/.test(p)) return 'verb';
  if (/^(adj|adjective|adjectives|a|صفة)$/.test(p)) return 'adjective';
  if (/^(adv|adverb|adverbs|ظرف|حال)$/.test(p)) return 'adverb';
  return null;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex for the word inside a sentence, allowing common endings (s, es, ed, d, ing, ly). */
function wordPattern(word: string) {
  const w = word.trim();
  const base = w.length > 3 && w.endsWith('e') ? `${esc(w.slice(0, -1))}e?` : esc(w);
  return new RegExp(`\\b${base}(s|es|ed|d|ing|ly)?\\b`, 'i');
}

/** The example sentence with the word replaced by a blank, or null when the word is not in it. */
export function blankOut(example: string | undefined, word: string): string | null {
  if (!example) return null;
  const re = wordPattern(word);
  return re.test(example) ? example.replace(re, '_____') : null;
}

/** Letters of the word in a different order (each word of a phrase scrambled separately). */
export function scramble(word: string, rand: Rand = secureRandom): string {
  const parts = word.trim().split(/\s+/);
  const mixed = parts.map((p) => {
    if (p.length < 2 || new Set(p.toLowerCase()).size < 2) return p;
    for (let i = 0; i < 10; i++) {
      const s = shuffle([...p], rand).join('');
      if (s.toLowerCase() !== p.toLowerCase()) return s;
    }
    return [...p].reverse().join('');
  });
  return mixed.join(' ').toUpperCase();
}

const has = (i: BankItem, f: Field) =>
  f === 'definition' ? !!i.definition
  : f === 'example' ? blankOut(i.example, i.answer) !== null
  : f === 'image' ? i.imageId !== undefined
  : f === 'pos' ? normalizePos(i.pos) !== null
  : f === 'synant' ? !!(i.synonym || i.antonym)
  : true;

export interface Availability { ok: boolean; usable: BankItem[]; missing?: Field }

/** Which items can be used in a game, and (if none) which field would unlock it. */
export function availability(type: GameType, items: BankItem[]): Availability {
  const info = GAMES.find((g) => g.type === type)!;
  if (info.needs.includes('words4') && items.length < 4) return { ok: false, usable: [], missing: 'words4' };
  const fields = info.needs.filter((f) => f !== 'words4');
  const usable = items.filter((i) => fields.every((f) => has(i, f)));
  const min = type === 'memory' ? 3 : type === 'truefalse' ? 2 : 1;
  if (type === 'board') return { ok: GAMES.some((g) => !g.board && availability(g.type, items).ok), usable: items };
  // Too few words in total (e.g. only the words to review) is a different problem from a missing field.
  if (usable.length < min) return { ok: false, usable, missing: items.length < min ? 'more' : fields.find((f) => items.filter((i) => has(i, f)).length < min) ?? fields[0] };
  return { ok: true, usable };
}

/**
 * Wrong options from the same set: the same part of speech first, never the answer itself
 * (or a duplicate spelling).
 */
export function distractors(item: BankItem, pool: BankItem[], n: number, rand: Rand = secureRandom, pick: (i: BankItem) => string | undefined = (i) => i.answer): string[] {
  const correct = (pick(item) ?? '').toLowerCase();
  const seen = new Set([correct, item.answer.toLowerCase()]);
  const pos = normalizePos(item.pos);
  const others = shuffle(pool.filter((p) => p.key !== item.key), rand);
  const ordered = pos ? [...others.filter((p) => normalizePos(p.pos) === pos), ...others.filter((p) => normalizePos(p.pos) !== pos)] : others;
  const out: string[] = [];
  for (const p of ordered) {
    const v = pick(p);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length === n) break;
  }
  return out;
}

export interface Question {
  type: GameType;
  item: BankItem;
  /** Options to choose from (multiple-choice games), already shuffled; includes `correct`. */
  options?: string[];
  correct: string;
  /** Sentence with a blank (Fill the Gap). */
  sentence?: string;
  /** Scrambled letters (Unscramble). */
  scrambled?: string;
  /** True or False: the definition shown and whether it belongs to the word. */
  shownDefinition?: string;
  /** Synonym / Antonym: which one is asked. */
  asks?: 'synonym' | 'antonym';
}

/** Build one question of a game for an item. `pool` = all items of the set (for options). */
export function makeQuestion(type: GameType, item: BankItem, pool: BankItem[], rand: Rand = secureRandom): Question {
  const withOptions = (correct: string, wrong: string[]) => ({ correct, options: shuffle([correct, ...wrong], rand) });
  switch (type) {
    case 'match':
    case 'picture':
      return { type, item, ...(pool.length >= 4 ? withOptions(item.answer, distractors(item, pool, 3, rand)) : { correct: item.answer }) };
    case 'gap': {
      const sentence = blankOut(item.example, item.answer) ?? '_____';
      return { type, item, sentence, ...(pool.length >= 4 ? withOptions(item.answer, distractors(item, pool, 3, rand)) : { correct: item.answer }) };
    }
    case 'unscramble':
      return { type, item, correct: item.answer, scrambled: scramble(item.answer, rand) };
    case 'truefalse': {
      const others = pool.filter((p) => p.key !== item.key && p.definition && p.definition !== item.definition);
      const isTrue = !others.length || rand() < 0.5;
      const shownDefinition = isTrue ? item.definition! : others[Math.floor(rand() * others.length)].definition!;
      return { type, item, shownDefinition, correct: isTrue ? 'true' : 'false', options: ['true', 'false'] };
    }
    case 'pos':
      return { type, item, correct: normalizePos(item.pos)!, options: [...POS] };
    case 'synant': {
      const asks = item.synonym && item.antonym ? (rand() < 0.5 ? 'synonym' : 'antonym') : item.synonym ? 'synonym' : 'antonym';
      const correct = (asks === 'synonym' ? item.synonym : item.antonym)!;
      // Wrong options: other words of the set (and their synonyms), never this word's other relation.
      const avoid = (asks === 'synonym' ? item.antonym : item.synonym)?.toLowerCase();
      const wrong = distractors(item, pool, 6, rand, (p) => (rand() < 0.5 ? p.synonym ?? p.answer : p.answer)).filter((w) => w.toLowerCase() !== avoid && w.toLowerCase() !== correct.toLowerCase()).slice(0, 3);
      return { type, item, asks, ...withOptions(correct, wrong) };
    }
    default: // flash, mystery, memory, board, tictactoe: the student says the word or its meaning
      return { type, item, correct: item.answer };
  }
}

/**
 * The order of items for a session: every item once before any repeats. Items with a lower
 * mastery (missed before) come first: spaced review. `priority` maps item key → mastery % (lower = sooner).
 */
export function buildDeck(items: BankItem[], count: number, priority?: Map<string, number>, rand: Rand = secureRandom): BankItem[] {
  if (!items.length) return [];
  const round = () => {
    const mixed = shuffle(items, rand);
    if (!priority) return mixed;
    // Missed words first (lowest %), then words never played, then the rest; ties stay shuffled.
    const rank = (i: BankItem) => priority.get(i.key) ?? 100.5;
    return mixed.sort((a, b) => rank(a) - rank(b));
  };
  const deck: BankItem[] = [];
  while (deck.length < count) deck.push(...round());
  return deck.slice(0, count);
}

/** Letters shown in Mystery Word: the first `shown` letters in a fixed random order; spaces always show. */
export function revealOrder(word: string, rand: Rand = secureRandom): number[] {
  const idx = [...word].map((ch, i) => (ch === ' ' ? -1 : i)).filter((i) => i >= 0);
  return shuffle(idx, rand);
}
