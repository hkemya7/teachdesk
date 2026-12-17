// Reading the "Tracker 70%" sheet: cells with several drop-list choices joined by commas.
// Pure functions (tested).

export type TrackerField = 'cases' | 'reasons' | 'actions' | 'progress' | 'comments';
export const LIST_FIELDS = ['cases', 'reasons', 'actions'] as const;
export type ListField = (typeof LIST_FIELDS)[number];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z؀-ۿ0-9]+/g, ' ').trim();

/** Edit distance, for spotting the same item spelled slightly differently ("hetrogenous" / "heterogeneous"). */
function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** The same list item, ignoring case, punctuation and small spelling differences. */
export function sameItem(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (x === y) return true;
  const longest = Math.max(x.length, y.length);
  return longest >= 12 && distance(x, y) <= Math.max(2, Math.round(longest * 0.08));
}

/** Add new items to a list, skipping items that are already there (in any spelling). */
export function mergeList(list: string[], extra: string[]): string[] {
  const out = [...list];
  for (const e of extra.map((x) => x.trim()).filter(Boolean)) if (!out.some((x) => sameItem(x, e))) out.push(e);
  return out;
}

/**
 * Split a tracker cell into its choices. Known list items are found first (they may contain commas,
 * e.g. "punctuation, capitalization, and sentence construction"); leftover text is split on commas,
 * semicolons and new lines. Each choice uses the spelling of the app's list when it matches one.
 */
export function splitChoices(cell: string, known: string[], preferred: string[] = []): string[] {
  let rest = ` ${cell} `;
  const found: { at: number; item: string }[] = [];
  for (const item of [...known].sort((a, b) => b.length - a.length)) {
    const t = item.trim().replace(/\.$/, '');
    if (!t) continue;
    const at = rest.toLowerCase().indexOf(t.toLowerCase());
    if (at < 0) continue;
    found.push({ at, item: item.trim() });
    rest = rest.slice(0, at) + ' '.repeat(t.length) + rest.slice(at + t.length);
  }
  rest.split(/[,;\n]+/).map((x) => x.trim().replace(/^[.\s]+|[.\s]+$/g, '')).filter((x) => x.length > 1)
    .forEach((x) => found.push({ at: cell.toLowerCase().indexOf(x.toLowerCase()), item: x }));
  const ordered = found.sort((a, b) => a.at - b.at).map((f) => preferred.find((p) => sameItem(p, f.item)) ?? f.item);
  return ordered.filter((x, i) => ordered.findIndex((y) => sameItem(x, y)) === i);
}
