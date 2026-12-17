// One importer for every school spreadsheet. For each sheet it finds:
//   • students  – a "Name" / "Student Name" / "اسم الطالب" column (header can be in any row),
//                 plus optional Student ID / Stu. No. / رقم الطالب and Class columns;
//   • gradebook marks – columns titled like the gradebook (CW1, Project, HW 1…4/FF, Attendance,
//                 1st/2nd Comp. Quiz, Extra selection, Test 1/2, Writing 1/2);
//   • test-analysis sections – "Test 1 vocabulary", "test 2 grammar", "Test 1 literature"…
// and which class/quarter the sheet belongs to:
//   class   = Class column › a class title above the list ("6 B") › a sheet named like a class ("6B")
//             › the class you are importing into;
//   quarter = sheet or file name containing Q1–Q4 › the quarter chosen on the import screen.
// Totals, averages, "%", "1 OR 0" and "Analysis" columns are ignored: the app recalculates them.
// Importing ADDS to what is already there (existing marks in the same cells are replaced).
import * as XLSX from 'xlsx';
import { db } from '../db/schema';
import type { GradeComponent, GradeItem, SchoolClass, Student, TrackerEntry } from '../db/types';
import { sheetGrid } from './sheetGrid';
import { categoryFromWords, SECTION_MAX, sectionLabel } from '../db/skillSections';
import { COMPONENTS, ensureQuarterItems } from '../grades/gradebook';
import { addStudent } from '../db/repo';
import { todayISO } from '../utils/dates';
import { termIdFor } from '../db/terms';
import { getSetting, setSetting } from '../db/settings';
import { LIST_FIELDS, mergeList, splitChoices, type ListField, type TrackerField } from './trackerImport';

// ── Text helpers ──

const txt = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const key = (v: unknown) => txt(v).toLowerCase().replace(/[\s_.\-:/\\()]+/g, '');
const isNumberLike = (v: unknown) => typeof v === 'number' || /^\s*\d+([.,]\d+)?\s*$/.test(String(v ?? ''));
const toNumber = (v: unknown) => (typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.')));

/** Name comparison that ignores spacing, case, invisible characters and Arabic spelling variants. */
export function normName(s: string) {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[ً-ٰٟـ]/g, '')          // Arabic diacritics and tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}

const CLASS_LIKE = /^\s*(\d{1,2})\s*[-/ ]?\s*([A-Za-z]{1,2})\s*$/;
/** "6 B", "6-b", "6B" → "6B". */
export const tidyClassName = (s: string) => { const m = s.match(CLASS_LIKE); return m ? `${m[1]}${m[2].toUpperCase()}` : s.trim(); };
export const classKey = (s: string) => tidyClassName(s).toLowerCase().replace(/[\s\-_/]+/g, '');

/** Lines at the bottom of school sheets that are not students. */
const NOT_A_STUDENT = /^(average|percentage|total|number of|count of|no\.? of|المتوسط|النسبة|المجموع|عدد)/i;

type HeaderKind = 'name' | 'nameAr' | 'id3' | 'id2' | 'id1' | 'class' | null;
function headerKind(v: unknown): HeaderKind {
  const k = key(v);
  if (!k || isNumberLike(v)) return null;
  if (/^(name|studentname|studentsname|fullname|englishname|nameinenglish)/.test(k)) return 'name';
  if (/^(اسمالطالب|الاسم|اسم|اسمالطالبة)/.test(k)) return 'nameAr';
  if (/(stuno|studentno|studentnumber|رقمالطالب)/.test(k)) return 'id3';
  if (/^studentid|^civilid/.test(k)) return 'id2';
  if (k === 'id' || k.endsWith('id') && /المعرف/.test(k)) return 'id1';
  if (/^(class|section|homeroom|الفصل|الشعبة)$/.test(k)) return 'class';
  return null;
}

/** What a column title means for the gradebook / tests. */
type ColumnMeaning =
  | { kind: 'skip' }
  | { kind: 'grade'; component: GradeComponent; label: string }
  | { kind: 'section'; test: number; category: string }
  | { kind: 'tracker'; field: TrackerField };

function classify(label: string): ColumnMeaning | null {
  const l = label.toLowerCase();
  if (!l) return null;
  if (/\b(total|average|avg|out of|analysis|percent|percentage|sum|mean|rank)\b|%|1\s*or\s*0/.test(l)) return { kind: 'skip' };
  // "Tracker 70%" sheet columns (several choices per cell, or free text).
  if (/^case\b/.test(l)) return { kind: 'tracker', field: 'cases' };
  if (/weakness\s*reasons?/.test(l)) return { kind: 'tracker', field: 'reasons' };
  if (/action\s*plans?/.test(l)) return { kind: 'tracker', field: 'actions' };
  if (/progress\s*notes?/.test(l)) return { kind: 'tracker', field: 'progress' };
  if (/^comments?\b/.test(l)) return { kind: 'tracker', field: 'comments' };
  const sec = l.match(/test\s*(\d+)\s+(.+)/);
  if (sec) { const category = categoryFromWords(sec[2]); if (category) return { kind: 'section', test: Number(sec[1]), category }; }
  let m: RegExpMatchArray | null;
  if ((m = l.match(/\bcw\s*(\d+)/))) return { kind: 'grade', component: 'cw', label: `CW${m[1]}` };
  if ((m = l.match(/\b(?:hw|h\.w\.?|homework)\s*(\d+)\b/))) return { kind: 'grade', component: 'hw', label: `HW${m[1]}` };
  if (/\bff\b/.test(l) && /\bhw\b|home/.test(l)) return { kind: 'grade', component: 'hw', label: 'FF' };
  if (/project|مشروع/.test(l)) return { kind: 'grade', component: 'project', label: 'Project' };
  if (/attendance|الحضور/.test(l)) return { kind: 'grade', component: 'attendance', label: 'Attendance' };
  if (/(1st|first)\s*comp|quiz\s*1\b/.test(l)) return { kind: 'grade', component: 'quiz', label: 'Quiz 1' };
  if (/(2nd|second)\s*comp|quiz\s*2\b/.test(l)) return { kind: 'grade', component: 'quiz', label: 'Quiz 2' };
  if ((m = l.match(/quiz\s*(\d+)/))) return { kind: 'grade', component: 'quiz', label: `Quiz ${m[1]}` };
  // Q1 sheets call the extra-selection quiz just "QUIZ" (later sheets: "extra selection").
  if (/extra/.test(l) || /^(reading\s*)?quiz$/.test(l.trim())) return { kind: 'grade', component: 'extra', label: 'Extra' };
  if ((m = l.match(/\btest\s*(\d+)\b/))) return { kind: 'grade', component: 'test', label: `Test ${m[1]}` };
  if ((m = l.match(/writing\s*(\d+)/))) return { kind: 'grade', component: 'writing', label: `Writing ${m[1]}` };
  return null;
}

const defaultMax = (component: GradeComponent) => COMPONENTS.find((c) => c.key === component)!.defaults[0][1];
export const labelKey = (s: string) => s.toLowerCase().replace(/[\s_.-]+/g, '');

// ── Plan types ──

export interface ImportStudentRow { row: number; name: string; nameAr: string; schoolId: string; existingId: number | null }
export interface GradeColumn { col: number; component: GradeComponent; label: string; max: number; maxFromFile: boolean }
export interface SectionColumn { col: number; test: number; category: string; max: number }
export interface TrackerColumn { col: number; field: TrackerField }

export interface SheetPlan {
  id: string;
  sheet: string;
  include: boolean;
  className: string;          // where the students go (tidied, e.g. "6B")
  classId: number | null;     // existing class, or null = a new class will be created
  quarter: 1 | 2 | 3 | 4 | null; // from the sheet/file name; null = use the screen's quarter
  students: ImportStudentRow[];
  gradeCols: GradeColumn[];
  sections: SectionColumn[];
  trackerCols: TrackerColumn[];
  /** Drop-down lists found in the sheet (Case, Weakness reason, Action plan). */
  trackerLists: Partial<Record<ListField, string[]>>;
  trackerNotes: number;       // students with something in the tracker columns
  gradeMarks: number;         // numeric marks found in gradebook columns
  sectionMarks: number;       // numeric marks found in test sections
  overMax: number;            // marks above their column's max (will be skipped)
  ignoredHeaders: string[];   // column titles that were not recognized (shown when nothing imports)
  grid: unknown[][];
}

export interface Analysis { fileName: string; plans: SheetPlan[] }

const quarterFrom = (s: string): 1 | 2 | 3 | 4 | null => {
  const m = s.match(/(?:^|[^a-z])q\s*([1-4])(?:[^0-9]|$)/i);
  return m ? (Number(m[1]) as 1 | 2 | 3 | 4) : null;
};

/** Read a workbook and work out what each sheet contains. Nothing is saved yet. */
export async function analyzeWorkbook(file: File, current: SchoolClass): Promise<Analysis> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const [classes, students] = await Promise.all([db.classes.toArray(), db.students.toArray()]);
  const fileQuarter = quarterFrom(file.name);
  const plans: SheetPlan[] = [];

  for (const sheet of wb.SheetNames) {
    // "grid" = merged cells filled in (for titles); "raw" = real cell values (for names, marks, max marks).
    const grid = sheetGrid(wb.Sheets[sheet], { fillMerges: true });
    const raw = sheetGrid(wb.Sheets[sheet]);
    if (!grid.length) continue;

    // 1. Header rows (a cell saying "Name" / "Student Name" / "اسم الطالب"). A merged "Name" cell
    //    spanning 2 rows shows up twice: consecutive header rows form one block.
    const headerRows: number[] = [];
    grid.forEach((row, r) => { if (row.some((v) => { const k = headerKind(v); return k === 'name' || k === 'nameAr'; })) headerRows.push(r); });
    const blocks: { hr: number; last: number }[] = [];
    for (const r of headerRows) {
      const prev = blocks[blocks.length - 1];
      if (prev && r === prev.last + 1) prev.last = r; else blocks.push({ hr: r, last: r });
    }

    blocks.forEach((block, bi) => {
      const end = bi + 1 < blocks.length ? blocks[bi + 1].hr - 1 : grid.length - 1;
      const header = grid[block.hr];
      const findCol = (kinds: HeaderKind[]) => { for (const kd of kinds) { const c = header.findIndex((v) => headerKind(v) === kd); if (c >= 0) return c; } return -1; };
      let nameCol = findCol(['name']);
      let arCol = findCol(['nameAr']);
      if (nameCol < 0) { nameCol = arCol; arCol = -1; }
      const idCol = findCol(['id3', 'id2', 'id1']);
      const classCol = findCol(['class']);
      const special = new Set([nameCol, arCol, idCol, classCol].filter((c) => c >= 0));
      const isStudentRow = (r: number) => { const n = txt(raw[r]?.[nameCol]); return !!n && !isNumberLike(n) && !headerKind(n) && !NOT_A_STUDENT.test(n); };

      // 2. Max-marks row: just under the header, no student name, numbers in it (e.g. 7, 5, 25, 10).
      let maxRow = -1;
      for (let r = block.hr + 1; r <= Math.min(block.last + 2, end); r++) {
        if (isStudentRow(r)) break;
        if ((raw[r] ?? []).some((v, c) => !special.has(c) && typeof v === 'number' && v > 0)) { maxRow = r; break; }
      }

      // 3. Column titles: combine the header row with the two rows above it and any text right under it
      //    (so "HW" + "1" → "HW 1", "Test 1 vocabulary" + "%" → a % column to ignore).
      const titleRows = [block.hr - 2, block.hr - 1];
      for (let r = block.hr; r <= block.last; r++) titleRows.push(r);
      for (let r = block.last + 1; r <= Math.min(block.last + 1, end); r++) if (!isStudentRow(r)) titleRows.push(r);
      const width = Math.max(...titleRows.filter((r) => r >= 0).map((r) => grid[r]?.length ?? 0), header.length);
      const gradeCols: GradeColumn[] = [];
      const sections: SectionColumn[] = [];
      const trackerCols: TrackerColumn[] = [];
      const listCols: TrackerColumn[] = [];
      const ignoredHeaders: string[] = [];
      for (let c = 0; c < width; c++) {
        if (special.has(c)) continue;
        const parts: string[] = [];
        for (const r of titleRows) {
          if (r < 0) continue;
          const v = grid[r]?.[c];
          if (v === '' || v == null || (typeof v === 'number' && r === maxRow)) continue;
          const s = txt(v);
          if (headerKind(s) === 'name' || headerKind(s) === 'nameAr') continue;
          if (!parts.includes(s)) parts.push(s);
        }
        const label = parts.join(' ');
        const meaning = classify(label);
        const fileMax = maxRow >= 0 && typeof raw[maxRow]?.[c] === 'number' && (raw[maxRow][c] as number) > 0 ? (raw[maxRow][c] as number) : null;
        if (meaning?.kind === 'grade') {
          gradeCols.push({ col: c, component: meaning.component, label: meaning.label, max: fileMax ?? defaultMax(meaning.component), maxFromFile: fileMax !== null });
        } else if (meaning?.kind === 'section') {
          sections.push({ col: c, test: meaning.test, category: meaning.category, max: fileMax ?? SECTION_MAX[meaning.category] ?? 10 });
        } else if (meaning?.kind === 'tracker') {
          // The first column of each kind holds the students' choices; a second one is the sheet's drop-down list.
          (trackerCols.some((x) => x.field === meaning.field) ? listCols : trackerCols).push({ col: c, field: meaning.field });
        } else if (!meaning && label && !CLASS_LIKE.test(label)) ignoredHeaders.push(label);
      }
      // The same column title twice (e.g. two "Test 1" blocks) – keep the first.
      const seen = new Set<string>();
      const uniqueGrades = gradeCols.filter((g) => { const k = labelKey(g.label); if (seen.has(k)) return false; seen.add(k); return true; });

      // 4. Which class: Class column per row › a class title above the list › sheet name › title like "6B-Husam" › current class.
      const searchFrom = bi > 0 ? blocks[bi - 1].last + 1 : 0;
      let titleClass = '';
      for (let r = searchFrom; r < block.hr; r++) for (const v of raw[r] ?? []) if (typeof v === 'string' && CLASS_LIKE.test(v)) titleClass = tidyClassName(v);
      if (!titleClass && CLASS_LIKE.test(sheet)) titleClass = tidyClassName(sheet);
      if (!titleClass) {
        for (let r = 0; r < block.hr && !titleClass; r++) for (const v of raw[r] ?? []) {
          const m = typeof v === 'string' ? v.match(/^\s*(\d{1,2}\s*[A-Za-z])(?=[\s\-_(]|$)/) : null;
          if (m && classes.some((cl) => classKey(cl.name) === classKey(m[1]))) { titleClass = tidyClassName(m[1]); break; }
        }
      }
      const blockClass = titleClass || current.name;

      // 5. Student rows (grouped by class when there is a Class column).
      const byClass = new Map<string, { rows: ImportStudentRow[] }>();
      let gradeMarks = 0, sectionMarks = 0, overMax = 0;
      for (let r = (maxRow >= 0 ? maxRow : block.last) + 1; r <= end; r++) {
        let name = txt(raw[r]?.[nameCol]);
        let nameAr = arCol >= 0 ? txt(raw[r]?.[arCol]) : '';
        if (!name && nameAr) { name = nameAr; nameAr = ''; }
        if (!name || isNumberLike(name) || headerKind(name) || NOT_A_STUDENT.test(name) || CLASS_LIKE.test(name)) continue;
        const rawId = idCol >= 0 ? raw[r]?.[idCol] : '';
        const schoolId = typeof rawId === 'number' ? String(Math.round(rawId)) : txt(rawId);
        const cls = classCol >= 0 && txt(raw[r]?.[classCol]) ? tidyClassName(txt(raw[r]?.[classCol])) : blockClass;
        if (!byClass.has(cls)) byClass.set(cls, { rows: [] });
        byClass.get(cls)!.rows.push({ row: r, name, nameAr, schoolId, existingId: null });
        for (const g of uniqueGrades) { const v = raw[r]?.[g.col]; if (v !== '' && isNumberLike(v)) { if (toNumber(v) > g.max || toNumber(v) < 0) overMax++; else gradeMarks++; } }
        for (const s of sections) { const v = raw[r]?.[s.col]; if (v !== '' && isNumberLike(v)) { if (toNumber(v) > s.max || toNumber(v) < 0) overMax++; else sectionMarks++; } }
      }

      // Tracker: how many students have notes, and the sheet's own drop-down lists.
      const trackerLists: Partial<Record<ListField, string[]>> = {};
      for (const lc of listCols) {
        if (!(LIST_FIELDS as readonly string[]).includes(lc.field)) continue;
        const vals: string[] = [];
        for (let r = block.last + 1; r <= end; r++) { const v = txt(raw[r]?.[lc.col]); if (v && !isNumberLike(v)) vals.push(v); }
        trackerLists[lc.field as ListField] = vals;
      }
      const hasTracker = (row: ImportStudentRow) => trackerCols.some((tc) => txt(raw[row.row]?.[tc.col]));
      const trackerNotes = [...byClass.values()].flatMap((x) => x.rows).filter(hasTracker).length;

      // A sheet with no student list still tells the teacher what was seen.
      if (!byClass.size) {
        plans.push({ id: `${sheet}#${bi}`, sheet, include: false, className: blockClass, classId: null, quarter: null, students: [], gradeCols: uniqueGrades, sections, trackerCols, trackerLists, trackerNotes: 0, gradeMarks: 0, sectionMarks: 0, overMax: 0, ignoredHeaders, grid: raw });
        return;
      }
      for (const [cls, { rows }] of byClass) {
        const existing = classes.find((c) => classKey(c.name) === classKey(cls));
        const classStudents = existing ? students.filter((s) => s.classId === existing.id) : [];
        rows.forEach((row) => { row.existingId = matchStudent(row, classStudents)?.id ?? null; });
        const isCurrent = classKey(cls) === classKey(current.name);
        // Ticked by default only when it brings something new to an existing/current class
        // (a sheet that just repeats names already in the class has nothing to import).
        const hasMarks = (byClass.size === 1 ? gradeMarks + sectionMarks + trackerNotes : 1) > 0;
        const hasNew = rows.some((x) => !x.existingId);
        plans.push({
          id: `${sheet}#${bi}#${cls}`, sheet, include: (!!existing || isCurrent) && (hasMarks || hasNew),
          className: existing?.name ?? cls, classId: existing?.id ?? null,
          quarter: quarterFrom(sheet) ?? fileQuarter,
          students: rows, gradeCols: uniqueGrades, sections, trackerCols, trackerLists,
          trackerNotes: byClass.size === 1 ? trackerNotes : rows.filter(hasTracker).length,
          gradeMarks: byClass.size === 1 ? gradeMarks : countMarks(raw, rows, uniqueGrades),
          sectionMarks: byClass.size === 1 ? sectionMarks : countMarks(raw, rows, sections),
          overMax, ignoredHeaders, grid: raw,
        });
      }
    });

    if (!blocks.length) {
      // No "Name" header anywhere: report the first non-empty row so the teacher can see why.
      const firstRow = grid.find((row) => row.some((v) => txt(v)));
      plans.push({ id: `${sheet}#none`, sheet, include: false, className: current.name, classId: null, quarter: null, students: [], gradeCols: [], sections: [], trackerCols: [], trackerLists: {}, trackerNotes: 0, gradeMarks: 0, sectionMarks: 0, overMax: 0, ignoredHeaders: (firstRow ?? []).map(txt).filter(Boolean).slice(0, 12), grid: raw });
    }
  }
  return { fileName: file.name, plans };
}

function countMarks(grid: unknown[][], rows: ImportStudentRow[], cols: { col: number; max: number }[]) {
  let n = 0;
  for (const r of rows) for (const c of cols) { const v = grid[r.row]?.[c.col]; if (v !== '' && isNumberLike(v) && toNumber(v) >= 0 && toNumber(v) <= c.max) n++; }
  return n;
}

/** Same student = same Student ID (when both have one), or the same name (English or Arabic). */
function matchStudent(row: { name: string; nameAr: string; schoolId: string }, list: Student[]) {
  if (row.schoolId) { const byId = list.find((s) => s.schoolId && s.schoolId === row.schoolId); if (byId) return byId; }
  const n = normName(row.name), a = row.nameAr ? normName(row.nameAr) : '';
  return list.find((s) => normName(s.name) === n || (!!s.nameAr && (normName(s.nameAr) === n || (!!a && normName(s.nameAr) === a))));
}

export interface ImportResult { classesCreated: string[]; studentsAdded: number; studentsUpdated: number; gradeMarks: number; tests: number; testMarks: number; trackerNotes: number; skipped: number; touched: { classId: number; quarter: number | null; tests: boolean }[] }

/** Save the chosen sheets. Adds to what exists; never deletes columns, tests or students. */
export async function applyImport(plans: SheetPlan[], defaultQuarter: 1 | 2 | 3 | 4, template: SchoolClass): Promise<ImportResult> {
  const res: ImportResult = { classesCreated: [], studentsAdded: 0, studentsUpdated: 0, gradeMarks: 0, tests: 0, testMarks: 0, trackerNotes: 0, skipped: 0, touched: [] };
  const createdClass = new Map<string, number>();

  for (const plan of plans.filter((p) => p.include && p.students.length)) {
    // Class (create once per name).
    let classId = plan.classId ?? createdClass.get(classKey(plan.className)) ?? (await db.classes.toArray()).find((c) => classKey(c.name) === classKey(plan.className))?.id;
    if (!classId) {
      classId = await db.classes.add({ name: plan.className, subject: template.subject, academicYear: template.academicYear });
      createdClass.set(classKey(plan.className), classId);
      res.classesCreated.push(plan.className);
    }
    const cls = (await db.classes.get(classId))!;

    // Students: reuse matches (filling in a missing ID or Arabic name), add the rest.
    const ids = new Map<number, number>(); // grid row → studentId
    for (const row of plan.students) {
      const classStudents = await db.students.where('classId').equals(classId).toArray();
      const match = (row.existingId ? classStudents.find((s) => s.id === row.existingId) : undefined) ?? matchStudent(row, classStudents);
      if (match) {
        const patch: Partial<Student> = {};
        if (!match.schoolId && row.schoolId) patch.schoolId = row.schoolId;
        if (!match.nameAr && row.nameAr) patch.nameAr = row.nameAr;
        if (Object.keys(patch).length) { await db.students.update(match.id!, patch); res.studentsUpdated++; }
        ids.set(row.row, match.id!);
      } else {
        ids.set(row.row, await addStudent({ classId, name: row.name, nameAr: row.nameAr || undefined, schoolId: row.schoolId }, cls.name));
        res.studentsAdded++;
      }
    }

    const quarter = plan.quarter ?? defaultQuarter;

    // Gradebook marks: match columns by title (CW1, HW 2, Writing 1…), add missing columns.
    if (plan.gradeCols.length) {
      await ensureQuarterItems(classId, quarter);
      let items = await db.gradeItems.where('[classId+quarter]').equals([classId, quarter]).toArray();
      for (const gc of plan.gradeCols) {
        let item: GradeItem | undefined = items.find((i) => i.component === gc.component && labelKey(i.label) === labelKey(gc.label))
          ?? (['project', 'attendance', 'extra'].includes(gc.component) ? items.find((i) => i.component === gc.component) : undefined);
        if (!item) {
          const id = await db.gradeItems.add({ classId, quarter, component: gc.component, label: gc.label, max: gc.max, order: Math.max(0, ...items.map((i) => i.order)) + 1 });
          item = (await db.gradeItems.get(id))!;
          items = [...items, item];
        } else if (gc.maxFromFile && item.max !== gc.max) {
          await db.gradeItems.update(item.id!, { max: gc.max });
          item = { ...item, max: gc.max };
        }
        const rows = plan.students.flatMap((s) => {
          const v = plan.grid[s.row]?.[gc.col];
          if (v === '' || v == null || !isNumberLike(v)) return [];
          const n = toNumber(v);
          if (n < 0 || n > item!.max) { res.skipped++; return []; }
          return [{ itemId: item!.id!, studentId: ids.get(s.row)!, score: n }];
        });
        await db.grades.bulkPut(rows);
        res.gradeMarks += rows.length;
      }
    }

    // Test-analysis sections → tests "Test 1", "Test 2"… with one question per skill section.
    if (plan.sections.length) {
      const skills = await db.skills.toArray();
      const byTest = new Map<number, SectionColumn[]>();
      plan.sections.forEach((s) => byTest.set(s.test, [...(byTest.get(s.test) ?? []), s]));
      for (const [n, secs] of [...byTest.entries()].sort((a, b) => a[0] - b[0])) {
        const title = `Test ${n}`;
        const date = todayISO();
        const tests = await db.tests.where('classId').equals(classId).toArray();
        const testId = tests.find((x) => labelKey(x.title) === labelKey(title))?.id ?? (await db.tests.add({ classId, title, date, termId: await termIdFor(date) }));
        const qs = await db.questions.where('testId').equals(testId).toArray();
        for (const [i, sec] of secs.entries()) {
          const skillId = skills.find((s) => s.name === sec.category)?.id ?? skills[0].id!;
          const existingQ = qs.find((q) => q.skillId === skillId);
          const questionId = existingQ?.id ?? (await db.questions.add({ testId, label: sectionLabel(sec.category), maxMarks: sec.max, skillId, order: qs.length + i }));
          if (existingQ && existingQ.maxMarks !== sec.max) await db.questions.update(existingQ.id!, { maxMarks: sec.max });
          const marks = plan.students.flatMap((s) => {
            const v = plan.grid[s.row]?.[sec.col];
            if (v === '' || v == null || !isNumberLike(v)) return [];
            const score = toNumber(v);
            if (score < 0 || score > sec.max) { res.skipped++; return []; }
            return [{ testId, studentId: ids.get(s.row)!, questionId, score }];
          });
          await db.marks.bulkPut(marks);
          res.testMarks += marks.length;
        }
        res.tests++;
        // Keep the gradebook in step: an empty "Test N" column in this quarter takes its total from this test.
        await ensureQuarterItems(classId, quarter);
        const col = (await db.gradeItems.where('[classId+quarter]').equals([classId, quarter]).toArray())
          .find((i) => i.component === 'test' && labelKey(i.label) === labelKey(title) && !i.linkedTestId);
        if (col && (await db.grades.where('itemId').equals(col.id!).count()) === 0) await db.gradeItems.update(col.id!, { linkedTestId: testId });
      }
    }
    // Tracker 70%: add the sheet's drop-down items to the app's lists, then save each student's case,
    // reasons, action plan, progress notes and comments (filled cells only; nothing is erased).
    if (plan.trackerCols.length) {
      const listKey = { cases: 'trackerCases', reasons: 'trackerReasons', actions: 'trackerActions' } as const;
      const lists = {} as Record<ListField, string[]>;
      for (const f of LIST_FIELDS) {
        const current = await getSetting(listKey[f]);
        lists[f] = mergeList(current, plan.trackerLists[f] ?? []);
        if (lists[f].length !== current.length) await setSetting(listKey[f], lists[f]);
      }
      for (const row of plan.students) {
        const studentId = ids.get(row.row)!;
        const patch: Partial<TrackerEntry> = {};
        for (const tc of plan.trackerCols) {
          const v = txt(plan.grid[row.row]?.[tc.col]);
          if (!v) continue;
          if (tc.field === 'progress' || tc.field === 'comments') patch[tc.field] = v;
          else patch[tc.field] = splitChoices(v, [...lists[tc.field], ...(plan.trackerLists[tc.field] ?? [])], lists[tc.field]);
        }
        if (!Object.keys(patch).length) continue;
        const prev = await db.tracker.get([classId, studentId]);
        await db.tracker.put({ classId, studentId, cases: [], reasons: [], actions: [], progress: '', comments: '', ...prev, ...patch });
        res.trackerNotes++;
      }
    }
    res.touched.push({ classId, quarter: plan.gradeCols.length || plan.sections.length ? quarter : null, tests: plan.sections.length > 0 });
  }
  return res;
}
