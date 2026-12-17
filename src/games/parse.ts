// Reading word lists pasted by the teacher or taken from an Excel sheet. Pure functions (tested).
import { normalizePos } from './questions';

export interface ParsedWord {
  word: string; pos?: string; definition?: string; example?: string; arabic?: string; synonym?: string; antonym?: string;
}

const ARABIC = /[؀-ۿ]/;
const LATIN = /[A-Za-z]/;
const isArabicOnly = (s: string) => ARABIC.test(s) && !LATIN.test(s);
const clean = (s?: string) => (s ?? '').trim().replace(/\s+/g, ' ') || undefined;

/** Put loose cells into fields by position (word first), moving Arabic text to "arabic". */
function fromCells(cells: string[]): ParsedWord | null {
  const parts = cells.map((c) => c.trim());
  const arabic = parts.find((p, i) => i > 0 && isArabicOnly(p));
  const rest = parts.filter((p) => p !== arabic);
  const [word, ...more] = rest;
  if (!clean(word)) return null;
  const out: ParsedWord = { word: clean(word)!, arabic: clean(arabic) };
  // A part of speech, if any, comes right after the word.
  if (more.length && normalizePos(more[0])) out.pos = clean(more.shift());
  [out.definition, out.example, out.synonym, out.antonym] = [clean(more[0]), clean(more[1]), clean(more[2]), clean(more[3])];
  return out;
}

/**
 * One word per line. Accepted: "word | part of speech | definition | example", tab-separated rows
 * copied from Excel, "word - definition", "word: definition", or just "word".
 * A header line ("Word | Definition…") is skipped.
 */
export function parseWordList(text: string): ParsedWord[] {
  const out: ParsedWord[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let cells: string[];
    if (line.includes('\t')) cells = line.split('\t');
    else if (line.includes('|')) cells = line.split('|');
    else {
      const m = line.match(/^(.+?)\s*(?:\s[-–—]\s|:\s|=\s)\s*(.+)$/);
      cells = m ? [m[1], m[2]] : [line];
    }
    if (/^(word|words|vocabulary|term|الكلمة)$/i.test(cells[0].trim())) continue;
    const w = fromCells(cells);
    if (w) out.push(w);
  }
  return dedupe(out);
}

/** Same word twice: keep the first, fill its empty fields from the later one. */
function dedupe(list: ParsedWord[]): ParsedWord[] {
  const byKey = new Map<string, ParsedWord>();
  for (const w of list) {
    const k = w.word.toLowerCase();
    const prev = byKey.get(k);
    if (!prev) byKey.set(k, w);
    else for (const f of Object.keys(w) as (keyof ParsedWord)[]) if (!prev[f] && w[f]) prev[f] = w[f];
  }
  return [...byKey.values()];
}

const HEADERS: [keyof ParsedWord, RegExp][] = [
  ['word', /^(word|words|vocab|vocabulary|term|الكلمة|كلمة)$/i],
  ['pos', /^(pos|part of speech|parts of speech|type|class|نوع)/i],
  ['definition', /^(definition|meaning|definition \(english\)|english meaning|التعريف)/i],
  ['example', /^(example|example sentence|sentence|use|مثال)/i],
  ['arabic', /^(arabic|arabic meaning|translation|المعنى|عربي|بالعربية)/i],
  ['synonym', /^(synonym|synonyms|مرادف)/i],
  ['antonym', /^(antonym|antonyms|opposite|ضد|عكس)/i],
];

/**
 * Words from spreadsheet rows. With a header row (Word, Part of speech, Definition, Example, Arabic,
 * Synonym, Antonym in any order) columns are matched by name; otherwise by position like a paste.
 */
export function wordsFromRows(rows: unknown[][]): ParsedWord[] {
  const grid = rows.map((r) => (r ?? []).map((c) => (c == null ? '' : String(c))));
  const headerAt = grid.slice(0, 10).findIndex((r) => r.some((c) => HEADERS[0][1].test(c.trim())));
  if (headerAt < 0) return dedupe(grid.map(fromCells).filter((w): w is ParsedWord => !!w));
  const header = grid[headerAt].map((c) => c.trim());
  const col = new Map<keyof ParsedWord, number>();
  header.forEach((h, i) => { const f = HEADERS.find(([, re]) => re.test(h))?.[0]; if (f && !col.has(f)) col.set(f, i); });
  const out: ParsedWord[] = [];
  for (const r of grid.slice(headerAt + 1)) {
    const word = clean(r[col.get('word')!]);
    if (!word) continue;
    const w: ParsedWord = { word };
    for (const [f] of HEADERS) if (f !== 'word' && col.has(f)) w[f] = clean(r[col.get(f)!]);
    out.push(w);
  }
  return dedupe(out);
}
