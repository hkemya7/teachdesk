import * as XLSX from 'xlsx';

const MAX_ROWS = 3000;
const MAX_COLS = 300;

/**
 * Sheet → rows of cell values (grid[row][col]).
 * - Excel error cells (#DIV/0!, #REF!…) become empty, so a broken formula is never imported as a mark.
 * - The size comes from the cells that really exist, not the sheet's declared range: files edited in
 *   Excel Online often declare A1:XFD1048576, which would otherwise freeze the app.
 * - With `fillMerges`, every cell of a merged block gets the block's value. This is how titles such as
 *   "HW" (spanning HW 1–4) or "Test 1 vocabulary" (spanning 3 columns) reach each column under them.
 */
export function sheetGrid(ws: XLSX.WorkSheet | undefined, opts: { fillMerges?: boolean } = {}): unknown[][] {
  if (!ws) return [];
  let maxR = -1, maxC = -1;
  for (const key of Object.keys(ws)) {
    if (key[0] === '!') continue;
    const cell = ws[key] as XLSX.CellObject;
    if (cell.v == null || cell.v === '' || cell.t === 'e') continue;
    const { r, c } = XLSX.utils.decode_cell(key);
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  maxR = Math.min(maxR, MAX_ROWS - 1);
  maxC = Math.min(maxC, MAX_COLS - 1);
  const grid: unknown[][] = [];
  for (let r = 0; r <= maxR; r++) {
    const row: unknown[] = new Array(maxC + 1).fill('');
    for (let c = 0; c <= maxC; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (cell && cell.t !== 'e' && cell.v != null) row[c] = cell.v;
    }
    grid.push(row);
  }
  if (opts.fillMerges) {
    for (const m of ws['!merges'] ?? []) {
      const v = grid[m.s.r]?.[m.s.c];
      if (v === '' || v == null) continue;
      for (let r = m.s.r; r <= Math.min(m.e.r, maxR); r++) {
        for (let c = m.s.c; c <= Math.min(m.e.c, maxC); c++) if (grid[r][c] === '') grid[r][c] = v;
      }
    }
  }
  return grid;
}
