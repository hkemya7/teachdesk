import { describe, expect, it } from 'vitest';
import type { BankItem } from './bank';
import { availability, blankOut, buildDeck, distractors, makeQuestion, normalizePos, scramble } from './questions';
import { parseWordList, wordsFromRows } from './parse';
import { oralAsClassData, reviewWeights, studentOral, withSource, wordMastery, wordsToReview } from './mastery';
import { classSkillSummary } from '../analysis/engine';
import type { OralResponse } from '../db/types';

function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 2 ** 32; return seed / 2 ** 32; };
}
const item = (key: string, answer: string, extra: Partial<BankItem> = {}): BankItem => ({ key, answer, ...extra });
const pool: BankItem[] = [
  item('a', 'brave', { pos: 'adjective', definition: 'not afraid', example: 'The brave girl helped.', synonym: 'bold', antonym: 'scared' }),
  item('b', 'harvest', { pos: 'noun', definition: 'crops collected', example: 'The harvest was big.' }),
  item('c', 'gentle', { pos: 'adjective', definition: 'soft and kind', example: 'A gentle wind blew.', synonym: 'soft' }),
  item('d', 'banish', { pos: 'verb', definition: 'send away', example: 'They banished him.' }),
  item('e', 'wise', { pos: 'adjective', definition: 'having good judgment', example: 'She is wise.' }),
  item('f', 'village', { pos: 'n.', definition: 'a small town' }),
];

describe('questions', () => {
  it('blanks out the word, also with common endings', () => {
    expect(blankOut('They banished him.', 'banish')).toBe('They _____ him.');
    expect(blankOut('The harvest was big.', 'harvest')).toBe('The _____ was big.');
    expect(blankOut('She smiled at me.', 'smile')).toBe('She _____ at me.');
    expect(blankOut('A sentence without it.', 'brave')).toBeNull();
  });

  it('normalizes parts of speech', () => {
    expect(normalizePos('n.')).toBe('noun');
    expect(normalizePos('Adj')).toBe('adjective');
    expect(normalizePos('فعل')).toBe('verb');
    expect(normalizePos('preposition')).toBeNull();
  });

  it('chooses wrong options from the set, same part of speech first, never the answer', () => {
    const d = distractors(pool[0], pool, 3, seeded(1));
    expect(d).toHaveLength(3);
    expect(d).not.toContain('brave');
    expect(new Set(d).size).toBe(3);
    // The two other adjectives come before nouns and verbs.
    expect(d.slice(0, 2).sort()).toEqual(['gentle', 'wise']);
  });

  it('builds a 4-option question that contains the answer once', () => {
    const q = makeQuestion('match', pool[1], pool, seeded(2));
    expect(q.options).toHaveLength(4);
    expect(q.options!.filter((o) => o === 'harvest')).toHaveLength(1);
    expect(q.correct).toBe('harvest');
  });

  it('true/false shows another meaning when false', () => {
    for (let s = 0; s < 20; s++) {
      const q = makeQuestion('truefalse', pool[0], pool, seeded(s));
      if (q.correct === 'true') expect(q.shownDefinition).toBe('not afraid');
      else expect(q.shownDefinition).not.toBe('not afraid');
    }
  });

  it('scrambles letters into a different order', () => {
    const s = scramble('harvest', seeded(3));
    expect(s).not.toBe('HARVEST');
    expect([...s].sort().join('')).toBe([...'HARVEST'].sort().join(''));
  });

  it('says which field unlocks a game', () => {
    expect(availability('gap', pool).ok).toBe(true);
    expect(availability('picture', pool)).toMatchObject({ ok: false, missing: 'image' });
    expect(availability('match', pool.slice(0, 3))).toMatchObject({ ok: false, missing: 'words4' });
    expect(availability('synant', pool).usable.map((i) => i.key)).toEqual(['a', 'c']);
  });

  it('asks every word once before repeating, missed words first', () => {
    const deck = buildDeck(pool, 9, new Map([['d', 20], ['b', 50], ['a', 100]]), seeded(4));
    expect(deck.slice(0, 6).map((i) => i.key).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(deck[0].key).toBe('d');
    expect(deck[1].key).toBe('b');
    expect(deck).toHaveLength(9);
  });
});

describe('word lists', () => {
  it('reads pasted lines in different formats and skips a header', () => {
    const list = parseWordList([
      'Word | Part of speech | Definition | Example',
      'reluctant | adjective | not wanting to do something | He was reluctant to leave.',
      'harvest - the crops collected from the fields',
      'brave\tadj\tnot afraid\tShe was brave.\tشجاع',
      'gentle',
      'Harvest: duplicate line',
    ].join('\n'));
    expect(list.map((w) => w.word)).toEqual(['reluctant', 'harvest', 'brave', 'gentle']);
    expect(list[0]).toMatchObject({ pos: 'adjective', definition: 'not wanting to do something', example: 'He was reluctant to leave.' });
    expect(list[1].definition).toBe('the crops collected from the fields');
    expect(list[2]).toMatchObject({ pos: 'adj', definition: 'not afraid', example: 'She was brave.', arabic: 'شجاع' });
  });

  it('reads Excel rows by header names in any order', () => {
    const list = wordsFromRows([
      ['Unit 3 words'],
      ['Definition', 'Word', 'Arabic', 'Example sentence'],
      ['not afraid', 'brave', 'شجاع', 'She was brave.'],
      ['', '', '', ''],
      ['send away', 'banish', 'ينفي', ''],
    ]);
    expect(list).toEqual([
      { word: 'brave', definition: 'not afraid', arabic: 'شجاع', example: 'She was brave.' },
      { word: 'banish', definition: 'send away', arabic: 'ينفي', example: undefined },
    ]);
  });
});

const resp = (studentId: number, wordId: number | undefined, score: OralResponse['score'], extra: Partial<OralResponse> = {}): OralResponse =>
  ({ classId: 1, studentId, date: '2026-10-20', at: '', score, source: 'game', skillId: 7, setId: 1, wordId, ...extra });

describe('game assessment', () => {
  const rs = [resp(1, 10, 1), resp(2, 10, 0), resp(3, 11, 1), resp(1, 11, 0.5), resp(2, 12, null), resp(4, 10, 0.5)];

  it('per-word mastery ignores passes', () => {
    const m = wordMastery(rs);
    expect(m.get(10)).toMatchObject({ attempts: 3, pct: 50, misses: 2 });
    expect(m.get(11)).toMatchObject({ attempts: 2, pct: 75 });
    expect(m.has(12)).toBe(false);
    expect(wordsToReview(m, 70)).toEqual([10]);
  });

  it('weights students who missed the review words (bounded)', () => {
    const w = reviewWeights(rs, [10]);
    expect([...w.keys()].sort()).toEqual([2, 4]);
    expect(Math.max(...w.values())).toBe(2);
  });

  it('summarises one student’s oral answers', () => {
    const o = studentOral([...rs, resp(1, undefined, 1, { source: 'picker' })], 1);
    expect(o.games).toEqual({ answers: 2, pct: 75 });
    expect(o.picker).toEqual({ answers: 1, pct: 100 });
    expect(o.bySkill.get(7)).toEqual({ answers: 2, pct: 75 });
  });

  it('turns answers into test-like data the analysis engine understands', () => {
    const oral = oralAsClassData(rs);
    expect(oral.tests).toHaveLength(1);
    expect(oral.tests[0].id).toBeLessThan(0);
    const data = withSource({ students: [1, 2, 3, 4].map((id) => ({ id, classId: 1, schoolId: '', name: `S${id}`, studentCode: '' })), skills: [{ id: 7, name: 'Vocabulary', order: 0 }], tests: [], questions: [], marks: [] }, rs, 'games');
    const { byStudent } = classSkillSummary(data, { strengthMin: 85, developingMin: 70, failBelow: 60 });
    expect(byStudent.get(1)![0].pct).toBe(75);  // 1 + 0.5 out of 2
    expect(byStudent.get(2)![0].pct).toBe(0);   // the pass is not counted
    expect(byStudent.get(2)![0].band).toBe('weakness');
  });
});
