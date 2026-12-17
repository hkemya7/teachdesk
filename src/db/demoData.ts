import { db } from './schema';
import { getSetting, setSetting, DEFAULT_SETTINGS } from './settings';
import { academicYearFor } from './seed';
import { deleteClass, deleteWordSet } from './repo';
import { addDaysISO } from '../utils/dates';
import type { StudentNote, Todo } from './types';
import { SKILL_GRAMMAR, SKILL_READING, SKILL_VOCAB, SKILL_WRITING } from './strategyLibrary';
import { defaultItems } from '../grades/gradebook';

// Fake students (names are invented). English name + Arabic name.
const NAMES: [string, string][] = [
  ['Omar Haddad', 'عمر حداد'], ['Lina Saleh', 'لينا صالح'], ['Yousef Nasser', 'يوسف ناصر'], ['Maryam Khalil', 'مريم خليل'],
  ['Adam Farouk', 'آدم فاروق'], ['Huda Mansour', 'هدى منصور'], ['Kareem Aziz', 'كريم عزيز'], ['Sara Odeh', 'سارة عودة'],
  ['Zaid Hamdan', 'زيد حمدان'], ['Noor Barakat', 'نور بركات'], ['Ali Qasem', 'علي قاسم'], ['Rana Jaber', 'رنا جابر'],
  ['Hamza Darwish', 'حمزة درويش'], ['Leen Shami', 'لين شامي'], ['Faris Tamimi', 'فارس تميمي'], ['Jana Rashid', 'جنى رشيد'],
  ['Ibrahim Saad', 'إبراهيم سعد'], ['Dana Hijazi', 'دانة حجازي'], ['Tariq Zein', 'طارق زين'], ['Malak Yasin', 'ملاك ياسين'],
];

/** Adds the demo class "7D Demo" with 20 students, notes, tasks and incidents. */
export async function loadDemoData() {
  if (await getSetting('demo')) await clearDemoData();
  const year = academicYearFor();
  const classId = await db.classes.add({ name: '7D Demo', subject: 'English', academicYear: year });

  const studentIds = await db.students.bulkAdd(
    NAMES.map(([name, nameAr], i) => ({
      classId, name, nameAr, schoolId: String(7001 + i), studentCode: `S-7DDemo-${String(i + 1).padStart(2, '0')}`,
      parentName: `Parent of ${name.split(' ')[0]}`, parentPhone: `+000 5${String(1000000 + i * 7919).slice(0, 7)}`,
    })),
    { allKeys: true },
  );

  // A spread of academic and behavior notes over the last 3 weeks.
  const academic = [
    'Struggles to find the central idea in non-fiction paragraphs.',
    'Strong vocabulary — used "reluctant" correctly in writing.',
    'Needs sentence frames for inference questions.',
    'Excellent topic sentence in paragraph writing today.',
    'Confuses theme with plot summary.',
  ];
  const notes: StudentNote[] = [];
  studentIds.forEach((sid, i) => {
    notes.push({ studentId: sid, classId, date: addDaysISO(-((i * 3) % 20)), kind: 'academic', tone: i % 3 === 0 ? 'concern' : i % 3 === 1 ? 'positive' : 'neutral', text: academic[i % academic.length], tags: [] });
    const tag = DEFAULT_SETTINGS.quickTags[i % DEFAULT_SETTINGS.quickTags.length];
    notes.push({ studentId: sid, classId, date: addDaysISO(-(i % 7)), kind: 'behavior', tone: tag.tone, text: tag.label, tags: [tag.id] });
    if (i % 4 === 0) notes.push({ studentId: sid, classId, date: addDaysISO(-1), kind: 'behavior', tone: 'positive', text: 'Participated', tags: ['participated'] });
  });
  await db.notes.bulkAdd(notes);

  await db.incidents.bulkAdd([
    { date: addDaysISO(-2), classId, studentIds: [studentIds[6], studentIds[12]], description: 'Argument during group work over shared materials.', actionTaken: 'Separated students, short talk after class.', followUp: 'Check in with both on Thursday.', status: 'open' },
    { date: addDaysISO(-9), classId, studentIds: [studentIds[3]], description: 'Phone out during reading quiz.', actionTaken: 'Phone kept until end of lesson; note in planner.', followUp: '', status: 'closed' },
  ]);

  const todos: Todo[] = [
    { title: 'Print reading passages for 7D', notes: 'Unit 3 — "The Wise Old Woman"', dueDate: addDaysISO(0), priority: 'high', done: 0, classId, createdAt: new Date().toISOString() },
    { title: 'Call Kareem\'s parent', notes: 'About missing homework (3 times this week).', dueDate: addDaysISO(0), priority: 'medium', done: 0, classId, studentId: studentIds[6], createdAt: new Date().toISOString() },
    { title: 'Mark paragraph drafts', notes: '', dueDate: addDaysISO(-1), priority: 'high', done: 0, classId, createdAt: new Date().toISOString() },
    { title: 'Plan inference reteach group', notes: 'Use "It says / I say / And so" chart.', dueDate: addDaysISO(2), priority: 'medium', done: 0, classId, createdAt: new Date().toISOString() },
    { title: 'Update word wall', notes: '', dueDate: addDaysISO(5), priority: 'low', done: 0, createdAt: new Date().toISOString() },
    { title: 'Submit weekly plan', notes: '', dueDate: addDaysISO(-3), priority: 'medium', done: 1, doneAt: new Date().toISOString(), createdAt: new Date().toISOString() },
  ];
  const todoIds = await db.todos.bulkAdd(todos, { allKeys: true });

  await addDemoTests(classId, studentIds);
  await addDemoGradebook(classId, studentIds);
  await addDemoAttendance(classId, studentIds);
  await addDemoClassMode(classId, studentIds);
  const wordSetIds = await addDemoWords(classId, studentIds);
  await addDemoAssess(classId, studentIds);

  await setSetting('demo', { classId, todoIds, wordSetIds });
  return classId;
}

/** Small repeatable random generator so the demo looks the same every time. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Demo tests in the school's format: Test 1 and Test 2 with skill sections
 * (Vocabulary /5, Reading & Literary Skills /10, Grammar /10) plus a Writing task /10.
 * Patterns: Test 2 is harder (Vocabulary and Reading drop), a few students fail, one was absent.
 */
async function addDemoTests(classId: number, studentIds: number[]) {
  const skills = await db.skills.toArray();
  const sk = (name: string) => skills.find((s) => s.name === name)?.id ?? skills[0].id!;
  const rand = rng(42);
  const ability = studentIds.map(() => 0.5 + rand() * 0.5);                  // each student's general level
  // Per test: how each skill compares with the student's general level.
  const offset: Record<string, number>[] = [
    { [SKILL_VOCAB]: 0.0, [SKILL_READING]: -0.02, [SKILL_GRAMMAR]: 0.08, [SKILL_WRITING]: 0 },
    { [SKILL_VOCAB]: -0.08, [SKILL_READING]: -0.05, [SKILL_GRAMMAR]: 0.0, [SKILL_WRITING]: -0.02 },
    { [SKILL_WRITING]: -0.04 },
  ];

  const tests: { title: string; daysAgo: number; qs: [string, string, number][] }[] = [
    { title: 'Test 1', daysAgo: 30, qs: [['Vocab', SKILL_VOCAB, 5], ['Reading', SKILL_READING, 10], ['Grammar', SKILL_GRAMMAR, 10]] },
    { title: 'Test 2', daysAgo: 4, qs: [['Vocab', SKILL_VOCAB, 5], ['Reading', SKILL_READING, 10], ['Grammar', SKILL_GRAMMAR, 10]] },
    { title: 'Writing 1', daysAgo: 12, qs: [['Writing', SKILL_WRITING, 10]] },
  ];

  for (const [ti, test] of tests.entries()) {
    const testId = await db.tests.add({ classId, title: test.title, date: addDaysISO(-test.daysAgo) });
    const qIds = await db.questions.bulkAdd(
      test.qs.map(([label, skill, max], i) => ({ testId, label, maxMarks: max, skillId: sk(skill), order: i })),
      { allKeys: true },
    );
    const marks = studentIds.flatMap((sid, si) => {
      if (ti === 0 && si === 4) return []; // absent for Test 1
      return test.qs.map(([, skill, max], qi) => {
        const p = ability[si] + (offset[ti][skill] ?? 0) + (rand() - 0.5) * 0.3;
        // Marks in half points, like a real marked paper.
        return { testId, studentId: sid, questionId: qIds[qi], score: Math.max(0, Math.min(max, Math.round(max * p * 2) / 2)) };
      });
    });
    await db.marks.bulkAdd(marks);
  }
}

/**
 * Q1 gradebook for the demo class. Test 1, Test 2 and Writing 1 columns are linked to the
 * demo tests (their totals flow in automatically); the other columns get typed marks.
 * Two weak students get a Tracker 70% entry.
 */
async function addDemoGradebook(classId: number, studentIds: number[]) {
  await db.gradeItems.bulkAdd(defaultItems(classId, 1));
  const items = await db.gradeItems.where('[classId+quarter]').equals([classId, 1]).toArray();
  const tests = await db.tests.where('classId').equals(classId).toArray();
  const link: Record<string, string> = { 'Test 1': 'Test 1', 'Test 2': 'Test 2', 'Writing 1': 'Writing 1' };
  for (const item of items) {
    const test = tests.find((x) => x.title === link[item.label]);
    if (test) await db.gradeItems.update(item.id!, { linkedTestId: test.id });
  }
  const rand = rng(7);
  const typed = items.filter((i) => !link[i.label] && !['CW3', 'CW4', 'HW4', 'Writing 2'].includes(i.label)); // not given yet this quarter
  const grades = studentIds.flatMap((sid, si) => {
    const level = 0.55 + ((si * 37) % 45) / 100;
    return typed.map((i) => ({ itemId: i.id!, studentId: sid, score: Math.max(0, Math.min(i.max, Math.round(i.max * (level + (rand() - 0.4) * 0.3) * 2) / 2)) }));
  });
  await db.grades.bulkAdd(grades);
  await db.tracker.bulkPut([
    { classId, studentId: studentIds[1], cases: ['Below level'], reasons: ['Below grade-level reading', 'Poor study habits'], actions: ['Contact and involve parents', 'Consistently joining the remedial'], progress: 'Reads with a partner twice a week. Vocabulary quiz improved.', comments: '' },
    { classId, studentId: studentIds[12], cases: ['Inconsistent performance'], reasons: ['Distracted easily'], actions: ['Engage them in heterogeneous groups or pairs'], progress: '', comments: 'Moved to front seat.' },
  ]);
}

/** The last 10 school days (Sunday–Thursday) with a few absences and late arrivals. */
async function addDemoAttendance(classId: number, studentIds: number[]) {
  const rand = rng(99);
  const days: string[] = [];
  for (let back = 1; days.length < 10 && back < 30; back++) {
    const d = new Date(); d.setDate(d.getDate() - back);
    if (d.getDay() !== 5 && d.getDay() !== 6) days.push(addDaysISO(-back)); // skip Friday/Saturday
  }
  const rows = days.flatMap((date) => studentIds.map((studentId, i) => {
    const r = rand();
    const often = i === 6 || i === 12; // two students with more absences
    const status = r < (often ? 0.2 : 0.04) ? 'A' as const : r < (often ? 0.3 : 0.09) ? 'L' as const : 'P' as const;
    return { classId, date, studentId, status };
  }));
  await db.attendance.bulkPut(rows);
}

/**
 * Class Mode demo: a 5×4 seating chart, saved mixed groups of 4, a scoreboard with 4 teams and
 * oral answers from the name picker over the last 2 weeks (Vocabulary and Reading).
 */
async function addDemoClassMode(classId: number, studentIds: number[]) {
  const skills = await db.skills.toArray();
  const vocab = skills.find((x) => x.name === SKILL_VOCAB)?.id;
  const reading = skills.find((x) => x.name === SKILL_READING)?.id;
  await db.seating.put({ classId, cols: 5, rows: 4, desks: studentIds.map((studentId, i) => ({ studentId, col: i % 5, row: Math.floor(i / 5) })) });
  const groups = [0, 1, 2, 3, 4].map((g) => studentIds.filter((_, i) => i % 5 === g));
  const groupSetId = await db.groupSets.add({ classId, name: 'Mixed groups of 4', kind: 'mixed', groups, createdAt: new Date().toISOString() });
  await db.classMode.put({
    classId, focus: false, sound: true, skillId: vocab, activeGroupSetId: groupSetId,
    teams: [['t1', 'Team 1', 7], ['t2', 'Team 2', 5], ['t3', 'Team 3', 8], ['t4', 'Team 4', 4]].map(([id, name, points]) => ({ id: String(id), name: String(name), points: Number(points) })),
  });
  const rand = rng(5);
  const scores = [1, 1, 1, 0.5, 0, null] as const;
  const responses = Array.from({ length: 36 }, (_, i) => {
    const daysAgo = i % 10;
    return {
      classId, studentId: studentIds[Math.floor(rand() * studentIds.length)], date: addDaysISO(-daysAgo),
      at: `${addDaysISO(-daysAgo)}T08:${String(10 + (i % 40)).padStart(2, '0')}:00`, score: scores[Math.floor(rand() * scores.length)],
      source: 'picker' as const, skillId: i % 3 === 0 ? reading : vocab,
    };
  });
  await db.responses.bulkAdd(responses);
}

// Two demo word sets: [word, part of speech, definition, example, Arabic, synonym, antonym]
const DEMO_WORDS: [string, [string, string, string, string, string, string, string][]][] = [
  ['Unit 3 – The Wise Old Woman', [
    ['wise', 'adjective', 'able to make good decisions because of experience', 'The wise old woman knew how to save the village.', 'حكيم', 'clever', 'foolish'],
    ['arrogant', 'adjective', 'thinking you are better than other people', 'The arrogant lord never listened to anyone.', 'متكبر', 'proud', 'humble'],
    ['decree', 'noun', 'an official order from a ruler', 'The lord made a decree that all old people must leave.', 'مرسوم', 'order', ''],
    ['banish', 'verb', 'to send someone away as a punishment', 'He wanted to banish the old people from the village.', 'ينفي', 'expel', 'welcome'],
    ['clever', 'adjective', 'quick to learn and understand things', 'The farmer had a clever plan to hide his mother.', 'ذكي', 'smart', 'stupid'],
    ['impossible', 'adjective', 'not able to happen or be done', 'The task seemed impossible at first.', 'مستحيل', '', 'possible'],
    ['solve', 'verb', 'to find the answer to a problem', 'Only the old woman could solve the puzzle.', 'يحل', '', ''],
    ['punish', 'verb', 'to make someone suffer because they did something wrong', 'The lord wanted to punish anyone who broke the rule.', 'يعاقب', '', 'reward'],
    ['village', 'noun', 'a very small town in the countryside', 'Everyone in the village was afraid of the lord.', 'قرية', 'town', ''],
    ['respect', 'verb', 'to admire someone because of their knowledge or age', 'In the end, the lord learned to respect old people.', 'يحترم', 'admire', ''],
  ]],
  ['Unit 4 – Weather and Nature', [
    ['flood', 'noun', 'a lot of water covering land that is usually dry', 'After the storm, a flood covered the streets.', 'فيضان', '', 'drought'],
    ['drought', 'noun', 'a long time with no rain', 'The drought made the plants dry and brown.', 'جفاف', '', 'flood'],
    ['freezing', 'adjective', 'extremely cold', 'It was freezing in the mountains last night.', 'متجمد', 'icy', 'boiling'],
    ['gentle', 'adjective', 'soft and not strong', 'A gentle wind moved the leaves.', 'لطيف', 'soft', 'rough'],
    ['shelter', 'noun', 'a place that protects you from bad weather', 'We found shelter under a big tree.', 'مأوى', 'cover', ''],
    ['predict', 'verb', 'to say what will happen in the future', 'Scientists predict rain for tomorrow.', 'يتنبأ', 'forecast', ''],
    ['damage', 'verb', 'to harm or break something', 'Strong winds can damage houses.', 'يتلف', 'harm', 'repair'],
    ['humid', 'adjective', 'warm and wet air that makes you feel sticky', 'Kuwait is very humid in August.', 'رطب', '', 'dry'],
  ]],
];

/** Demo word sets linked to the demo class, with a few played games (answers per student and word). */
async function addDemoWords(classId: number, studentIds: number[]): Promise<number[]> {
  const vocab = (await db.skills.where('name').equals(SKILL_VOCAB).first())?.id;
  const now = new Date().toISOString();
  const rand = rng(11);
  const ids: number[] = [];
  for (const [si, [name, list]] of DEMO_WORDS.entries()) {
    const setId = await db.wordSets.add({ name, classIds: [classId], skillId: vocab, createdAt: now, updatedAt: now });
    ids.push(setId);
    const wordIds = await db.words.bulkAdd(list.map(([word, pos, definition, example, arabic, synonym, antonym], order) => ({
      setId, order, word, pos, definition, example, arabic, ...(synonym ? { synonym } : {}), ...(antonym ? { antonym } : {}),
    })), { allKeys: true });
    if (si > 0) continue; // only the first set has been played
    // Two games: "arrogant" and "decree" are often missed, so they show up as words to review.
    for (const [gi, game] of (['match', 'gap'] as const).entries()) {
      const date = addDaysISO(-(6 - gi * 3));
      const sessionId = await db.gameSessions.add({ classId, setId, game, mode: 'picker', date, startedAt: `${date}T09:00:00`, endedAt: `${date}T09:12:00`, questions: 10, wordIds });
      await db.responses.bulkAdd(wordIds.map((wordId, i) => {
        const hard = i === 1 || i === 2;
        const r = rand();
        const score = (hard ? (r < 0.6 ? 0 : r < 0.8 ? 0.5 : 1) : (r < 0.8 ? 1 : 0.5)) as 0 | 0.5 | 1;
        return { classId, studentId: studentIds[(i * 3 + gi * 7) % studentIds.length], date, at: `${date}T09:${String(i + 1).padStart(2, '0')}:00`, score, source: 'game' as const, skillId: vocab, sessionId, setId, wordId, gameType: game };
      }));
    }
  }
  return ids;
}

/**
 * Exit ticket (yesterday, 4 questions), "Writing 1" scored with the paragraph rubric, and a Vocabulary
 * intervention plan for four students whose review is due today.
 */
async function addDemoAssess(classId: number, studentIds: number[]) {
  const skills = await db.skills.toArray();
  const id = (n: string) => skills.find((x) => x.name === n)?.id ?? skills[0].id!;
  const rand = rng(21);
  const answers: Record<number, (1 | 0.5 | 0 | null)[]> = {};
  studentIds.forEach((sid, i) => {
    if (i === 4) return; // absent
    answers[sid] = [0, 1, 2, 3].map((q) => { const r = rand() + (i % 5 === 1 ? -0.3 : 0) + (q === 2 ? -0.2 : 0); return (r > 0.45 ? 1 : r > 0.25 ? 0.5 : 0) as 1 | 0.5 | 0; });
  });
  await db.exitTickets.add({
    classId, date: addDaysISO(-1), objective: 'Find the central idea of a paragraph', skillId: id(SKILL_READING), answers,
    questions: [
      { label: 'What is the central idea of paragraph 2?', skillId: id(SKILL_READING) },
      { label: 'Give one detail that supports it.', skillId: id(SKILL_READING) },
      { label: 'What does "reluctant" mean in line 6?', skillId: id(SKILL_VOCAB) },
      { label: 'Rewrite sentence 3 in the past tense.', skillId: id(SKILL_GRAMMAR) },
    ],
  });
  const rubric = await db.rubrics.toCollection().first();
  if (rubric) {
    await db.rubricScores.bulkAdd(studentIds.map((sid, i) => ({
      rubricId: rubric.id!, studentId: sid, classId, date: addDaysISO(-8), title: 'Writing 1', comments: {},
      levels: Object.fromEntries(rubric.criteria.map((c, k) => [c.id, Math.max(1, Math.min(4, Math.round(1.5 + ((i * 7 + k * 3) % 10) / 3.2)))])),
    })));
  }
  const weak = studentIds.filter((_, i) => i % 5 === 1).slice(0, 4);
  await db.interventions.add({
    status: 'active', classId, skillId: id(SKILL_VOCAB), source: `skill:${id(SKILL_VOCAB)}`, studentIds: weak,
    smartGoal: 'Raise Vocabulary to 70% with context-clue practice 3 times a week', strategyIds: (await db.strategies.where('skillId').equals(id(SKILL_VOCAB)).limit(2).primaryKeys()),
    startDate: addDaysISO(-14), reviewDate: addDaysISO(0), goalPct: 70, groupLabel: 'Vocabulary',
    baseline: Object.fromEntries(weak.map((sid, i) => [sid, 48 + i * 5])),
  });
}

/** Removes only the demo records (your own classes are untouched). */
export async function clearDemoData() {
  const demo = await getSetting('demo');
  if (!demo) return;
  await deleteClass(demo.classId);
  for (const id of demo.wordSetIds ?? []) await deleteWordSet(id);
  await db.todos.bulkDelete(demo.todoIds);
  await setSetting('demo', null);
}
