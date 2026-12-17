// The Question Bank model: every game works from BankItems, not from words directly.
// Word sets are one source of items today; later, banks for reading skills (central idea, author's
// purpose, text structure…) and grammar can produce BankItems too and reuse the same games,
// picker and recording.
import type { Word } from '../db/types';

export interface BankItem {
  key: string;              // stable id within a session, e.g. "w12"
  wordId?: number;          // set when the item comes from a word set
  answer: string;           // the word (or the correct answer for other banks)
  definition?: string;      // what the answer means / the clue
  example?: string;         // a sentence that contains the answer
  pos?: string;
  synonym?: string;
  antonym?: string;
  arabic?: string;
  imageId?: number;
  skillId?: number;         // skill the answer is recorded under
}

export function wordToItem(w: Word, skillId?: number): BankItem {
  return {
    key: `w${w.id}`, wordId: w.id, answer: w.word.trim(),
    definition: w.definition?.trim() || undefined, example: w.example?.trim() || undefined, pos: w.pos?.trim() || undefined,
    synonym: w.synonym?.trim() || undefined, antonym: w.antonym?.trim() || undefined, arabic: w.arabic?.trim() || undefined,
    imageId: w.imageId, skillId,
  };
}
