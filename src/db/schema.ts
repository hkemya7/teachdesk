import Dexie, { type Table } from 'dexie';
import type {
  SettingRow, Term, Skill, Strategy, SchoolClass, Student, Todo, StudentNote, Incident,
  Test, Question, Mark, Rubric, RubricScore, CommentBankItem, ExitTicket, Intervention,
  CheckIn, AttendanceRow, PickerState, Template, ReportComment, AudioClip,
  GradeItem, Grade, TrackerEntry, OralResponse, GroupSet, SeatingChart, ClassModeState,
  WordSet, Word, MediaItem, GameSession,
} from './types';

/**
 * The whole app database. Everything lives on this device in IndexedDB.
 * If you ever change the indexes below, add a new `this.version(2).stores({...})`
 * block instead of editing version 1, so existing data is upgraded safely.
 */
export class TeachDeskDB extends Dexie {
  settings!: Table<SettingRow, string>;
  terms!: Table<Term, number>;
  skills!: Table<Skill, number>;
  strategies!: Table<Strategy, number>;
  classes!: Table<SchoolClass, number>;
  students!: Table<Student, number>;
  todos!: Table<Todo, number>;
  notes!: Table<StudentNote, number>;
  incidents!: Table<Incident, number>;
  tests!: Table<Test, number>;
  questions!: Table<Question, number>;
  marks!: Table<Mark, [number, number, number]>;
  rubrics!: Table<Rubric, number>;
  rubricScores!: Table<RubricScore, number>;
  commentBank!: Table<CommentBankItem, number>;
  exitTickets!: Table<ExitTicket, number>;
  interventions!: Table<Intervention, number>;
  checkIns!: Table<CheckIn, number>;
  attendance!: Table<AttendanceRow, [number, string, number]>;
  pickerState!: Table<PickerState, number>;
  templates!: Table<Template, number>;
  reportComments!: Table<ReportComment, number>;
  audioClips!: Table<AudioClip, number>;
  gradeItems!: Table<GradeItem, number>;
  grades!: Table<Grade, [number, number]>;
  tracker!: Table<TrackerEntry, [number, number]>;
  responses!: Table<OralResponse, number>;
  groupSets!: Table<GroupSet, number>;
  seating!: Table<SeatingChart, number>;
  classMode!: Table<ClassModeState, number>;
  wordSets!: Table<WordSet, number>;
  words!: Table<Word, number>;
  media!: Table<MediaItem, number>;
  gameSessions!: Table<GameSession, number>;

  constructor() {
    super('teachdesk');
    this.version(1).stores({
      settings: 'key',
      terms: '++id, academicYear, quarter',
      skills: '++id, &name, order',
      strategies: '++id, skillId, builtIn',
      classes: '++id, name, academicYear',
      students: '++id, classId, schoolId, name',
      todos: '++id, dueDate, done, priority, classId, studentId',
      notes: '++id, studentId, classId, date, kind',
      incidents: '++id, date, status, classId, *studentIds',
      tests: '++id, classId, date, termId',
      questions: '++id, testId, skillId, order',
      marks: '[testId+studentId+questionId], testId, studentId',
      rubrics: '++id, name',
      rubricScores: '++id, rubricId, studentId, classId, date, termId',
      commentBank: '++id, scope, lang',
      exitTickets: '++id, classId, date, skillId, termId',
      interventions: '++id, status, reviewDate, skillId, classId, *studentIds',
      checkIns: '++id, interventionId, date',
      attendance: '[classId+date+studentId], classId, date, studentId',
      pickerState: 'classId',
      templates: '++id, kind, lang',
      reportComments: '++id, studentId, termKey, classId',
      audioClips: '++id, [ownerType+ownerId], createdAt',
    });
    // Version 2: quarter gradebook and the 70% tracker. Existing data is kept.
    this.version(2).stores({
      gradeItems: '++id, classId, [classId+quarter]',
      grades: '[itemId+studentId], itemId, studentId',
      tracker: '[classId+studentId], classId',
    });
    // Version 3: Class Mode (oral answers, saved groups, seating charts, scoreboard). Existing data is kept.
    this.version(3).stores({
      responses: '++id, classId, studentId, date, skillId, source, sessionId, setId, wordId',
      groupSets: '++id, classId',
      seating: 'classId',
      classMode: 'classId',
    });
    // Version 4: vocabulary games (word sets, words, pictures, game sessions). Existing data is kept.
    this.version(4).stores({
      wordSets: '++id, *classIds, skillId, updatedAt',
      words: '++id, setId, order',
      media: '++id',
      gameSessions: '++id, classId, setId, date',
    });
  }
}

export const db = new TeachDeskDB();
