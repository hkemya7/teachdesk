// Excel import/export. This module is loaded on demand (the Excel library is large).
import * as XLSX from 'xlsx';
import { db } from '../db/schema';
import type { OralResponse, Question, Skill, Student, Test, Word, WordSet } from '../db/types';
import { wordMastery } from '../games/mastery';
import type { CheckIn, ExitTicket, Intervention, Rubric, RubricScore } from '../db/types';
import { rubricMax, rubricTotal, ticketStats } from '../assess/assess';
import { loadClassData } from '../analysis/useAnalysis';
import { classSkillSummary, smartGroups, studentSkillScores, testSkillAnalysis, testStats, type ClassData, type Thresholds } from '../analysis/engine';
import { skillLabel } from '../i18n/skills';
import type { Lang } from '../i18n/useT';
import { XLSX_MIME } from './studentImport';

type Row = Record<string, string | number | null | undefined>;

// ── Helpers ──

function addSheet(wb: XLSX.WorkBook, name: string, rows: Row[], emptyHeader: string[] = []) {
  const ws = rows.length ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([emptyHeader]);
  // Column widths from the longest value in each column (capped).
  const keys = rows.length ? Object.keys(rows[0]) : emptyHeader;
  ws['!cols'] = keys.map((k) => ({ wch: Math.min(60, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)) + 2) }));
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
}

function toBlob(wb: XLSX.WorkBook, lang: Lang): Blob {
  if (lang === 'ar') wb.Workbook = { ...wb.Workbook, Views: [{ RTL: true }] };
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME });
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim();
const stamp = () => new Date().toISOString().slice(0, 10);

const bandName = { strength: 'Strength', developing: 'Developing', weakness: 'Weakness' } as const;

// ── Vocabulary games: word sets, game results and per-word mastery ──
const GAME_NAMES: Record<string, string> = { flash: 'Flash Reveal', match: 'Meaning Match', gap: 'Fill the Gap', picture: 'Picture Guess', unscramble: 'Unscramble', mystery: 'Mystery Word', truefalse: 'True or False', pos: 'Part-of-Speech Sort', synant: 'Synonym / Antonym', memory: 'Memory Pairs', board: 'Quiz Board', tictactoe: 'Tic-Tac-Toe' };
function wordSetRows(sets: WordSet[], words: Word[], className: (id: number) => string, skillName: (id?: number) => string): Row[] {
  return sets.flatMap((set) => words.filter((w) => w.setId === set.id).sort((a, b) => a.order - b.order).map((w) => ({
    'Word set': set.name, Classes: set.classIds.map(className).filter(Boolean).join(', '), Skill: skillName(set.skillId),
    Word: w.word, 'Part of speech': w.pos ?? '', Definition: w.definition ?? '', Example: w.example ?? '', Arabic: w.arabic ?? '',
    Synonym: w.synonym ?? '', Antonym: w.antonym ?? '', Picture: w.imageId !== undefined ? 'Yes' : '',
  })));
}
function gameResultRows(responses: OralResponse[], sets: WordSet[], words: Word[], name: (id: number) => string, schoolId: (id: number) => string, className?: (id: number) => string): Row[] {
  return responses.filter((r) => r.source === 'game').map((r) => ({
    ...(className ? { Class: className(r.classId) } : {}), Date: r.date, Time: r.at.slice(11, 16), 'Student ID': schoolId(r.studentId), Name: name(r.studentId),
    'Word set': sets.find((x) => x.id === r.setId)?.name ?? '', Word: words.find((w) => w.id === r.wordId)?.word ?? '',
    Game: GAME_NAMES[r.gameType ?? ''] ?? r.gameType ?? '', Result: resultName(r.score), Score: r.score,
  }));
}
function wordMasteryRows(responses: OralResponse[], sets: WordSet[], words: Word[], weakBelow: number, className?: (id: number) => string): Row[] {
  const out: Row[] = [];
  const keys = [...new Set(responses.filter((r) => r.wordId !== undefined).map((r) => `${r.classId}|${r.setId}`))];
  for (const k of keys) {
    const [classId, setId] = k.split('|').map(Number);
    const stats = wordMastery(responses.filter((r) => r.classId === classId && r.setId === setId));
    for (const st of stats.values()) out.push({
      ...(className ? { Class: className(classId) } : {}), 'Word set': sets.find((x) => x.id === setId)?.name ?? '', Word: words.find((w) => w.id === st.wordId)?.word ?? '',
      Answers: st.attempts, 'Not fully correct': st.misses, '% correct': st.pct, Review: st.pct < weakBelow ? 'Yes' : '',
    });
  }
  return out;
}

// ── Exit tickets, rubrics, intervention plans ──
const answerName = (v: number | null | undefined) => (v === 1 ? 'Correct' : v === 0.5 ? 'Partly' : v === 0 ? 'Not yet' : '');
function exitRows(tickets: ExitTicket[], name: (id: number) => string, schoolId: (id: number) => string, className?: (id: number) => string, onlyStudent?: number): Row[] {
  const out: Row[] = [];
  for (const x of tickets) {
    const st = ticketStats(x);
    for (const [sid, answers] of Object.entries(x.answers)) {
      const id = Number(sid);
      if (onlyStudent !== undefined && id !== onlyStudent) continue;
      const row: Row = { ...(className ? { Class: className(x.classId) } : {}), Date: x.date, Objective: x.objective, 'Student ID': schoolId(id), Name: name(id) };
      x.questions.forEach((q, i) => { row[`Q${i + 1} ${q.label}`.slice(0, 60)] = answerName(answers[i]); });
      row['%'] = st.perStudent.get(id) ?? null;
      out.push(row);
    }
  }
  return out;
}
function rubricRows(scores: RubricScore[], rubrics: Rubric[], name: (id: number) => string, schoolId: (id: number) => string, className?: (id: number) => string): Row[] {
  return scores.flatMap((r) => {
    const rb = rubrics.find((x) => x.id === r.rubricId);
    if (!rb) return [];
    const row: Row = { ...(className ? { Class: className(r.classId) } : {}), Date: r.date, Rubric: rb.name, Assessment: r.title ?? '', 'Student ID': schoolId(r.studentId), Name: name(r.studentId) };
    rb.criteria.forEach((c) => { row[c.name] = r.levels[c.id] ?? null; });
    row.Total = rubricTotal(rb, r);
    row.Max = rubricMax(rb);
    row['%'] = rubricMax(rb) ? Math.round((rubricTotal(rb, r) / rubricMax(rb)) * 100) : null;
    row.Comment = r.comments?.all ?? '';
    return [row];
  });
}
function planRows(plans: Intervention[], checkIns: CheckIn[], name: (id: number) => string, area: (p: Intervention) => string, className?: (id: number) => string): Row[] {
  return plans.map((p) => ({
    ...(className ? { Class: className(p.classId) } : {}), Area: area(p), Students: p.studentIds.map(name).join(', '), Goal: p.smartGoal,
    Start: p.startDate, Review: p.reviewDate, Status: p.status,
    'Starting %': p.studentIds.map((id) => `${name(id)} ${p.baseline?.[id] ?? '—'}`).join('; '),
    'Check-ins': checkIns.filter((c) => c.interventionId === p.id).map((c) => `${c.date}: ${c.note}${c.miniScore !== undefined ? ` (${c.miniScore}%)` : ''}`).join(' | '),
  }));
}

/** Oral answers recorded in Class Mode (and, later, games): one row per answer. */
const RESPONSE_HEADER = ['Date', 'Time', 'Student ID', 'Name', 'Skill', 'Result', 'Score', 'Source'];
const resultName = (score: OralResponse['score']) => (score === 1 ? 'Correct' : score === 0.5 ? 'Partly correct' : score === 0 ? 'Incorrect' : 'Passed');
function responseRow(r: OralResponse, name: string, schoolId: string, skill: string, className?: string): Row {
  return { ...(className !== undefined ? { Class: className } : {}), Date: r.date, Time: r.at.slice(11, 16), 'Student ID': schoolId, Name: name,
    Skill: skill, Result: resultName(r.score), Score: r.score, Source: r.source === 'game' ? 'Game' : 'Name picker' };
}

// ── Export: whole class or one student ──

async function collect(classId: number) {
  const data = await loadClassData(classId);
  const studentIds = data.students.map((s) => s.id!);
  const [notes, incidents, todos] = await Promise.all([
    db.notes.where('classId').equals(classId).sortBy('date'),
    db.incidents.where('classId').equals(classId).sortBy('date'),
    db.todos.where('classId').equals(classId).toArray(),
  ]);
  return { data, notes, incidents, todos, studentIds };
}

/** Build a workbook for a class, or for a single student when `onlyStudentId` is given. */
export async function exportWorkbook(classId: number, lang: Lang, t: Thresholds, onlyStudentId?: number): Promise<{ blob: Blob; filename: string }> {
  const cls = await db.classes.get(classId);
  const { data, notes, incidents, todos } = await collect(classId);
  const students = onlyStudentId ? data.students.filter((s) => s.id === onlyStudentId) : data.students;
  const inScope = (id?: number) => id !== undefined && students.some((s) => s.id === id);
  const sName = (id?: number) => { const s = data.students.find((x) => x.id === id); return s ? s.name : ''; };
  const sId = (id?: number) => data.students.find((x) => x.id === id)?.schoolId ?? '';
  const skill = (id: number) => skillLabel(data.skills.find((s) => s.id === id), lang);
  const wb = XLSX.utils.book_new();

  addSheet(wb, 'Students', students.map((s) => ({
    'Student ID': s.schoolId, Name: s.name, 'Name (Arabic)': s.nameAr ?? '', Class: cls?.name, 'Anonymous code': s.studentCode,
    'Parent name': s.parentName ?? '', 'Parent phone': s.parentPhone ?? '',
  })));

  addSheet(wb, 'Notes', notes.filter((n) => inScope(n.studentId)).map((n) => ({
    Date: n.date, 'Student ID': sId(n.studentId), Name: sName(n.studentId), Type: n.kind, Tone: n.tone, Note: n.text, Tags: n.tags.join(', '),
  })), ['Date', 'Student ID', 'Name', 'Type', 'Tone', 'Note', 'Tags']);

  addSheet(wb, 'Incidents', incidents.filter((i) => !onlyStudentId || i.studentIds.includes(onlyStudentId)).map((i) => ({
    Date: i.date, Students: i.studentIds.map(sName).filter(Boolean).join(', '), Description: i.description,
    'Action taken': i.actionTaken, 'Follow-up': i.followUp, Status: i.status,
  })), ['Date', 'Students', 'Description', 'Action taken', 'Follow-up', 'Status']);

  addSheet(wb, 'To-Dos', todos.filter((x) => !onlyStudentId || x.studentId === onlyStudentId).map((x) => ({
    Task: x.title, Notes: x.notes, Due: x.dueDate ?? '', Priority: x.priority, Done: x.done ? 'Yes' : 'No', Student: sName(x.studentId),
  })), ['Task', 'Notes', 'Due', 'Priority', 'Done', 'Student']);

  // Test totals: one row per student, one column per test (score and %).
  const statsByTest = data.tests.map((test) => ({ test, stats: testStats(test, data.questions, data.marks, data.students, t.failBelow) }));
  addSheet(wb, 'Test Totals', students.map((s) => {
    const row: Row = { 'Student ID': s.schoolId, Name: s.name };
    for (const { test, stats } of statsByTest) {
      const r = stats.results.find((x) => x.studentId === s.id);
      row[`${test.title} (${test.date}) /${stats.maxTotal}`] = r ? r.total : null;
      row[`${test.title} %`] = r ? r.pct : null;
      row[`${test.title} result`] = r ? (r.pass ? 'Pass' : 'Fail') : '';
    }
    return row;
  }));

  // Every mark in long format: easy to filter and pivot in Excel.
  const qById = new Map(data.questions.map((q) => [q.id!, q]));
  const testById = new Map(data.tests.map((x) => [x.id!, x]));
  addSheet(wb, 'Marks', data.marks.filter((m) => inScope(m.studentId)).map((m) => {
    const q = qById.get(m.questionId); const test = testById.get(m.testId);
    return { Test: test?.title, Date: test?.date, 'Student ID': sId(m.studentId), Name: sName(m.studentId),
      Question: q?.label, Skill: q ? skill(q.skillId) : '', Score: m.score, Max: q?.maxMarks };
  }), ['Test', 'Date', 'Student ID', 'Name', 'Question', 'Skill', 'Score', 'Max']);

  // Skill analysis: % and band per skill.
  const skillsUsed = [...new Set(data.questions.map((q) => q.skillId))]
    .map((id) => data.skills.find((s) => s.id === id)).filter((s): s is Skill => !!s).sort((a, b) => a.order - b.order);
  addSheet(wb, 'Skill Analysis', students.map((s) => {
    const scores = studentSkillScores(data, s.id!, t);
    const row: Row = { 'Student ID': s.schoolId, Name: s.name };
    for (const sk of skillsUsed) {
      const sc = scores.find((x) => x.skillId === sk.id);
      row[`${skill(sk.id!)} %`] = sc ? sc.pct : null;
      row[`${skill(sk.id!)} band`] = sc ? bandName[sc.band] : '';
    }
    return row;
  }));

  const responses = await db.responses.where('classId').equals(classId).sortBy('at');
  addSheet(wb, 'Oral Responses', responses.filter((r) => inScope(r.studentId)).map((r) =>
    responseRow(r, sName(r.studentId), sId(r.studentId), r.skillId ? skill(r.skillId) : '')), RESPONSE_HEADER);
  {
    const sets = await db.wordSets.where('classIds').equals(classId).toArray();
    const allSets = await db.wordSets.toArray();
    const words = await db.words.toArray();
    const mine = responses.filter((r) => inScope(r.studentId));
    addSheet(wb, 'Word Sets', wordSetRows(sets, words, (id) => (id === classId ? cls?.name ?? '' : ''), (id) => (id ? skill(id) : '')), ['Word set', 'Word']);
    addSheet(wb, 'Game Results', gameResultRows(mine, allSets, words, sName, sId), ['Date', 'Name', 'Word set', 'Word', 'Game', 'Result']);
    if (!onlyStudentId) addSheet(wb, 'Word Mastery', wordMasteryRows(responses, allSets, words, t.developingMin), ['Word set', 'Word', 'Answers', '% correct']);
    const [tickets, rScores, rubricList] = await Promise.all([db.exitTickets.where('classId').equals(classId).sortBy('date'), db.rubricScores.where('classId').equals(classId).sortBy('date'), db.rubrics.toArray()]);
    addSheet(wb, 'Exit Tickets', exitRows(tickets, sName, sId, undefined, onlyStudentId), ['Date', 'Objective', 'Name']);
    addSheet(wb, 'Rubric Scores', rubricRows(rScores.filter((r) => inScope(r.studentId)), rubricList, sName, sId), ['Date', 'Rubric', 'Assessment', 'Name', 'Total']);
  }

  if (!onlyStudentId) {
    const summary = classSkillSummary(data, t);
    addSheet(wb, 'Class Skills', summary.rows.map((r) => ({
      Skill: skill(r.skillId), 'Class average %': r.avg, Band: bandName[r.band],
      Strength: r.counts.strength, Developing: r.counts.developing, Weakness: r.counts.weakness, Trend: r.trend ?? '',
    })));
    addSheet(wb, 'Smart Groups', smartGroups(summary.byStudent).flatMap((g) => g.members.map((m) => ({
      'Weak skill': skill(g.skillId), 'Student ID': sId(m.studentId), Name: sName(m.studentId), '%': m.pct,
    }))), ['Weak skill', 'Student ID', 'Name', '%']);
    // One analysis sheet per test, in the school's test-analysis layout.
    data.tests.forEach((test, i) => addTestAnalysisSheet(wb, data, test, t, lang, `Analysis ${i + 1} ${safeName(test.title)}`));
  }

  const who = onlyStudentId ? sName(onlyStudentId) : cls?.name ?? 'Class';
  return { blob: toBlob(wb, lang), filename: safeName(`TeachDesk ${who} ${stamp()}.xlsx`) };
}

// ── Everything: one workbook for all classes ──

/**
 * Students, Notes, Marks, Test Totals, Skill Analysis, Gradebook, Tracker 70%, Incidents,
 * Rubric Scores, Exit Tickets, Intervention Plans, Attendance and To-Dos for every class.
 * (Rubrics, exit tickets, interventions and attendance fill in once those features are used.)
 */
export async function exportAllWorkbook(lang: Lang, t: Thresholds): Promise<{ blob: Blob; filename: string }> {
  const { computeStudent, valueLookup } = await import('../grades/gradebook');
  const classes = await db.classes.orderBy('name').toArray();
  const [notes, incidents, todos, rubricScores, rubrics, exitTickets, interventions, attendance, tracker, gradeItems, grades] = await Promise.all([
    db.notes.orderBy('date').toArray(), db.incidents.orderBy('date').toArray(), db.todos.toArray(),
    db.rubricScores.toArray(), db.rubrics.toArray(), db.exitTickets.orderBy('date').toArray(),
    db.interventions.toArray(), db.attendance.toArray(), db.tracker.toArray(), db.gradeItems.toArray(), db.grades.toArray(),
  ]);
  const [responses, groupSets, allSkills] = await Promise.all([db.responses.orderBy('at').toArray(), db.groupSets.toArray(), db.skills.toArray()]);
  const rows: Record<string, Row[]> = {
    Students: [], Notes: [], Marks: [], 'Test Totals': [], 'Skill Analysis': [], Gradebook: [], 'Tracker 70%': [],
    Incidents: [], 'Rubric Scores': [], 'Exit Tickets': [], 'Intervention Plans': [], Attendance: [], 'To-Dos': [],
    'Oral Responses': [], 'Saved Groups': [], 'Word Sets': [], 'Game Results': [], 'Word Mastery': [],
  };
  const allStudents = await db.students.toArray();
  const sName = (id?: number) => allStudents.find((s) => s.id === id)?.name ?? '';
  const sId = (id?: number) => allStudents.find((s) => s.id === id)?.schoolId ?? '';

  for (const cls of classes) {
    const data = await loadClassData(cls.id!);
    const skill = (id: number) => skillLabel(data.skills.find((s) => s.id === id), lang);
    for (const s of data.students) {
      rows.Students.push({ Class: cls.name, 'Student ID': s.schoolId, Name: s.name, 'Name (Arabic)': s.nameAr ?? '', 'Anonymous code': s.studentCode, 'Parent name': s.parentName ?? '', 'Parent phone': s.parentPhone ?? '' });
      const scores = studentSkillScores(data, s.id!, t);
      const sk: Row = { Class: cls.name, 'Student ID': s.schoolId, Name: s.name };
      scores.forEach((x) => { sk[`${skill(x.skillId)} %`] = x.pct; sk[`${skill(x.skillId)} band`] = bandName[x.band]; });
      rows['Skill Analysis'].push(sk);
    }
    const qById = new Map(data.questions.map((q) => [q.id!, q]));
    const testById = new Map(data.tests.map((x) => [x.id!, x]));
    data.marks.forEach((m) => {
      const q = qById.get(m.questionId); const test = testById.get(m.testId);
      rows.Marks.push({ Class: cls.name, Test: test?.title, Date: test?.date, 'Student ID': sId(m.studentId), Name: sName(m.studentId), Question: q?.label, Skill: q ? skill(q.skillId) : '', Score: m.score, Max: q?.maxMarks });
    });
    for (const test of data.tests) {
      const st = testStats(test, data.questions, data.marks, data.students, t.failBelow);
      st.results.forEach((r) => rows['Test Totals'].push({ Class: cls.name, Test: test.title, Date: test.date, Name: sName(r.studentId), Total: r.total, Max: st.maxTotal, '%': r.pct, Result: r.pass ? 'Pass' : 'Fail' }));
    }
    // Gradebook: one row per student per quarter with the totals.
    for (const q of [1, 2, 3, 4] as const) {
      const items = gradeItems.filter((i) => i.classId === cls.id && i.quarter === q);
      if (!items.length) continue;
      const lookup = valueLookup(items, grades, data.tests, data.questions, data.marks, { rubrics, scores: rubricScores.filter((r) => r.classId === cls.id) });
      data.students.forEach((s) => {
        const g = computeStudent(items, lookup(s.id!));
        if (g.total === null) return;
        rows.Gradebook.push({ Class: cls.name, Quarter: `Q${q}`, Name: s.name, 'Class Work & Project /10': g.groups.cwp ?? null, 'Homework /5': g.groups.hw ?? null,
          'Attendance /5': g.groups.attendance ?? null, 'Quizzes /10': g.groups.quizzes ?? null, 'Tests /50': g.groups.tests ?? null, 'Writing /20': g.groups.writing ?? null,
          'Total /100': g.total, 'Tests analysis %': g.analysisPct, Weak: g.analysisPct !== null && g.analysisPct < t.developingMin ? 'Yes' : '' });
      });
    }
    tracker.filter((x) => x.classId === cls.id).forEach((x) => rows['Tracker 70%'].push({ Class: cls.name, Name: sName(x.studentId), Case: x.cases.join(', '), 'Weakness reason': x.reasons.join(', '), 'Action plan': x.actions.join(', '), 'Progress notes': x.progress, Comments: x.comments }));
  }
  const className = (id?: number) => classes.find((c) => c.id === id)?.name ?? '';
  notes.forEach((n) => rows.Notes.push({ Class: className(n.classId), Date: n.date, Name: sName(n.studentId), Type: n.kind, Tone: n.tone, Note: n.text }));
  incidents.forEach((i) => rows.Incidents.push({ Class: className(i.classId), Date: i.date, Students: i.studentIds.map(sName).join(', '), Description: i.description, 'Action taken': i.actionTaken, 'Follow-up': i.followUp, Status: i.status }));
  todos.forEach((x) => rows['To-Dos'].push({ Task: x.title, Notes: x.notes, Due: x.dueDate ?? '', Priority: x.priority, Done: x.done ? 'Yes' : 'No', Class: className(x.classId), Student: sName(x.studentId) }));
  rows['Rubric Scores'] = rubricRows(rubricScores, rubrics, (id) => sName(id), (id) => sId(id), className);
  rows['Exit Tickets'] = exitRows(exitTickets, (id) => sName(id), (id) => sId(id), className);
  {
    const checkIns = await db.checkIns.toArray();
    const skillsAll = await db.skills.toArray();
    const area = (p: Intervention) => p.groupLabel || skillLabel(skillsAll.find((x) => x.id === p.skillId), lang);
    rows['Intervention Plans'] = planRows(interventions, checkIns, (id) => sName(id), area, className);
  }
  attendance.forEach((a) => rows.Attendance.push({ Class: className(a.classId), Date: a.date, Name: sName(a.studentId), Status: a.status }));
  const skillName = (id?: number) => (id ? skillLabel(allSkills.find((x) => x.id === id), lang) : '');
  responses.forEach((r) => rows['Oral Responses'].push(responseRow(r, sName(r.studentId), sId(r.studentId), skillName(r.skillId), className(r.classId))));
  {
    const [sets, words] = await Promise.all([db.wordSets.toArray(), db.words.toArray()]);
    rows['Word Sets'] = wordSetRows(sets, words, className, skillName);
    rows['Game Results'] = gameResultRows(responses, sets, words, (id) => sName(id), (id) => sId(id), className);
    rows['Word Mastery'] = wordMasteryRows(responses, sets, words, t.developingMin, className);
  }
  groupSets.forEach((g) => g.groups.forEach((members, i) => rows['Saved Groups'].push({ Class: className(g.classId), 'Group set': g.name, Group: i + 1,
    Skill: skillName(g.skillIds?.[i] ?? undefined), Students: members.map(sName).filter(Boolean).join(', ') })));

  const wb = XLSX.utils.book_new();
  for (const [name, list] of Object.entries(rows)) addSheet(wb, name, list, ['(empty)']);
  return { blob: toBlob(wb, lang), filename: `TeachDesk all data ${stamp()}.xlsx` };
}

// ── Test analysis sheet (same layout as the school's test-analysis workbook) ──

/**
 * Columns: No | Student Name | for each skill: score, %, 1 or 0 | Total, %, Result.
 * Under the students: how many mastered each skill (1s) and the % of the class,
 * then a small summary table "<test> skills" with the % mastered per skill.
 */
function addTestAnalysisSheet(wb: XLSX.WorkBook, data: ClassData, test: Test, t: Thresholds, lang: Lang, sheetName: string) {
  const stats = testStats(test, data.questions, data.marks, data.students, t.failBelow);
  const rows = testSkillAnalysis(test, data.questions, data.marks, data.students, data.skills, t);
  const tested = data.students.filter((s) => stats.results.some((r) => r.studentId === s.id));
  const skill = (id: number) => skillLabel(data.skills.find((s) => s.id === id), lang);

  const head1: (string | number)[] = ['No', 'Student Name'];
  const head2: (string | number)[] = ['', ''];
  rows.forEach((r) => { head1.push(`${test.title} ${skill(r.skillId)}`, '', ''); head2.push(r.max, '%', '1 OR 0'); });
  head1.push('Total', '', 'Result');
  head2.push(stats.maxTotal, '%', `Pass ≥ ${t.failBelow}%`);

  const body = tested.map((s, i) => {
    const line: (string | number | null)[] = [i + 1, s.name];
    rows.forEach((r) => {
      const v = r.perStudent.get(s.id!);
      line.push(v ? v.score : null, v ? v.pct / 100 : null, v ? (v.mastered ? 1 : 0) : null);
    });
    const res = stats.results.find((x) => x.studentId === s.id)!;
    line.push(res.total, res.pct / 100, res.pass ? 'Pass' : 'Fail');
    return line;
  });
  const countRow: (string | number | null)[] = ['', `Mastered (≥ ${t.developingMin}%)`];
  const pctRow: (string | number | null)[] = ['', '% of class mastered'];
  rows.forEach((r) => { countRow.push(null, null, r.mastered); pctRow.push(null, null, r.masteredPct / 100); });
  countRow.push(null, null, `Failed: ${stats.failures}`);
  pctRow.push(null, stats.avgPct !== null ? stats.avgPct / 100 : null, stats.passRate !== null ? `Pass rate ${stats.passRate}%` : '');

  const summary: (string | number | null)[][] = [[], ['', `${test.title} skills`, '% mastered', 'Class average']];
  rows.forEach((r) => summary.push(['', skill(r.skillId), r.masteredPct / 100, r.avgPct / 100]));

  const aoa = [head1, head2, ...body, countRow, pctRow, ...summary];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Merge each skill title over its three columns, and format the % cells.
  ws['!merges'] = rows.map((_, i) => ({ s: { r: 0, c: 2 + i * 3 }, e: { r: 0, c: 4 + i * 3 } }));
  ws['!merges'].push({ s: { r: 0, c: 2 + rows.length * 3 }, e: { r: 0, c: 3 + rows.length * 3 } });
  const pctCols = new Set<number>([...rows.map((_, i) => 3 + i * 3), 3 + rows.length * 3]);
  const lastBodyRow = 2 + body.length;
  for (let r = 2; r < aoa.length; r++) {
    for (let c = 0; c < aoa[r].length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.t !== 'n') continue;
      const isPct = (r < lastBodyRow && pctCols.has(c)) || (r === lastBodyRow + 1) || (r > lastBodyRow + 2 && c >= 2);
      if (isPct) cell.z = '0.00%';
    }
  }
  ws['!cols'] = [{ wch: 5 }, { wch: 32 }, ...rows.flatMap(() => [{ wch: 8 }, { wch: 9 }, { wch: 8 }]), { wch: 8 }, { wch: 9 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
}

/** Workbook with the analysis sheet of a single test. */
export async function testAnalysisWorkbook(testId: number, lang: Lang, t: Thresholds) {
  const test = (await db.tests.get(testId))!;
  const data = await loadClassData(test.classId);
  const cls = await db.classes.get(test.classId);
  const wb = XLSX.utils.book_new();
  addTestAnalysisSheet(wb, data, test, t, lang, 'Test analysis');
  // Written report (built-in, or the saved AI version) — one line per row, easy to read and print.
  const { buildTestReport, reportToText } = await import('../analysis/testReport');
  const report = buildTestReport(data, test, t, lang, await db.strategies.toArray(), cls?.name ?? '');
  const ai = test.aiReport ? {
    summary: test.aiReport.summary, levels: test.aiReport.levels, skillFindings: test.aiReport.skillFindings, actionPlan: test.aiReport.actionPlan,
    notes: test.aiReport.notes.map((n) => ({ ...n, name: report.students.find((x) => x.studentId === n.studentId)?.name ?? '—' })),
  } : null;
  const rws = XLSX.utils.aoa_to_sheet(reportToText(report, lang, t, ai).split(/\r?\n/).map((line) => [line]));
  rws['!cols'] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(wb, rws, 'Report');
  return { blob: toBlob(wb, lang), filename: safeName(`Test analysis ${cls?.name ?? ''} ${test.title}.xlsx`) };
}

// ── Marks template + import ──

const KEY_SHEET = 'TeachDesk';

/** Template for one test: a row per student (or just one student) and a column per question. */
export function marksTemplate(test: Test, questions: Question[], students: Student[], skills: Skill[], lang: Lang): { blob: Blob; filename: string } {
  const qs = [...questions].sort((a, b) => a.order - b.order);
  const header = ['Student ID', 'Name', ...qs.map((q) => `${q.label} /${q.maxMarks}`)];
  const sub = ['', '(skill →)', ...qs.map((q) => skillLabel(skills.find((s) => s.id === q.skillId), lang))];
  const rows = students.map((s) => [s.schoolId, s.name, ...qs.map(() => '')]);
  const ws = XLSX.utils.aoa_to_sheet([header, sub, ...rows]);
  ws['!cols'] = [{ wch: 12 }, { wch: 28 }, ...qs.map(() => ({ wch: 10 }))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Marks');
  // Hidden key sheet: lets the app match columns to questions on import.
  const key = XLSX.utils.aoa_to_sheet([['testId', test.id!], ['column', 'questionId'], ...qs.map((q) => [`${q.label} /${q.maxMarks}`, q.id!])]);
  XLSX.utils.book_append_sheet(wb, key, KEY_SHEET);
  wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }] };
  const who = students.length === 1 ? ` ${students[0].name}` : '';
  return { blob: toBlob(wb, lang), filename: safeName(`Marks ${test.title}${who}.xlsx`) };
}

export interface MarksImport {
  wrongTest: boolean;
  rows: { row: number; studentId: number | null; label: string; values: { questionId: number; score: number }[] }[];
  skipped: number;
  total: number;
}

/** Read a filled marks template. Students are matched by Student ID, then by name. */
export async function parseMarksFile(file: File, test: Test, questions: Question[], students: Student[]): Promise<MarksImport> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets.Marks ?? wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1, defval: '' });

  // Column → question: from the hidden key sheet if present, otherwise by "Q1 /2" style header labels.
  const keySheet = wb.Sheets[KEY_SHEET];
  const keyRows = keySheet ? XLSX.utils.sheet_to_json<(string | number)[]>(keySheet, { header: 1 }) : [];
  if (keyRows.length && Number(keyRows[0]?.[1]) !== test.id) return { wrongTest: true, rows: [], skipped: 0, total: 0 };
  const byHeader = new Map<string, number>();
  keyRows.slice(2).forEach((r) => byHeader.set(String(r[0]).trim(), Number(r[1])));
  const header = (grid[0] ?? []).map((h) => String(h).trim());
  const colQ = header.map((h) => {
    if (byHeader.has(h)) return questions.find((q) => q.id === byHeader.get(h));
    const label = h.split('/')[0].trim().toLowerCase();
    return questions.find((q) => q.label.trim().toLowerCase() === label);
  });

  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  let skipped = 0;
  let total = 0;
  const rows: MarksImport['rows'] = [];
  grid.slice(1).forEach((r, i) => {
    const id = String(r[0] ?? '').trim();
    const name = String(r[1] ?? '').trim();
    if (!id && !name) return;
    if (name.startsWith('(skill')) return; // the helper row under the header
    const student = students.find((s) => id && s.schoolId === id) ?? students.find((s) => name && norm(s.name) === norm(name));
    const values: { questionId: number; score: number }[] = [];
    colQ.forEach((q, c) => {
      if (!q || c < 2) return;
      const raw = r[c];
      if (raw === '' || raw == null) return;
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > q.maxMarks) { skipped++; return; }
      values.push({ questionId: q.id!, score: n });
    });
    if (student) total += values.length;
    rows.push({ row: i + 2, studentId: student?.id ?? null, label: name || id, values });
  });
  return { wrongTest: false, rows, skipped, total };
}

/** Save parsed marks (replaces existing marks in those cells only). */
export async function saveMarks(testId: number, data: MarksImport) {
  const puts = data.rows.filter((r) => r.studentId).flatMap((r) => r.values.map((v) => ({ testId, studentId: r.studentId!, questionId: v.questionId, score: v.score })));
  await db.marks.bulkPut(puts);
  return puts.length;
}
