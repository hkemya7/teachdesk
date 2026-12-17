// Shapes of every record stored in IndexedDB.
// Dates are stored as 'YYYY-MM-DD' strings so they sort and compare simply.

export type ISODate = string;

export interface SettingRow { key: string; value: unknown }

export interface Term {
  id?: number;
  academicYear: string;      // e.g. "2026-2027"
  quarter: 1 | 2 | 3 | 4;
  semester: 1 | 2;           // Q1+Q2 = S1, Q3+Q4 = S2
  startDate: ISODate;
  endDate: ISODate;
}

export interface Skill {
  id?: number;
  name: string;
  ccStandard?: string;       // e.g. "RL.7.2"
  order: number;
  archived?: boolean;
}

export interface Strategy {
  id?: number;
  skillId: number;
  title: string;
  steps: string;
  eslTip?: string;
  builtIn: 0 | 1;
}

export interface SchoolClass {
  id?: number;
  name: string;              // "7A"
  subject: string;
  academicYear: string;
  archived?: boolean;
  /** Days this class is taught (0 = Sunday … 6 = Saturday). Empty or missing = shown every day. */
  days?: number[];
}

export interface Student {
  id?: number;
  classId: number;
  schoolId: string;          // Student ID from the school list
  name: string;
  nameAr?: string;
  parentName?: string;
  parentPhone?: string;
  studentCode: string;       // anonymous code for AI, e.g. "S-7A-04"
}

export type Priority = 'high' | 'medium' | 'low';

export interface Todo {
  id?: number;
  title: string;
  notes: string;
  dueDate?: ISODate;
  priority: Priority;
  done: 0 | 1;
  doneAt?: string;
  classId?: number;
  studentId?: number;
  createdAt: string;
}

export type NoteKind = 'academic' | 'behavior';
export type Tone = 'positive' | 'concern' | 'neutral';

export interface StudentNote {
  id?: number;
  studentId: number;
  classId: number;
  date: ISODate;
  kind: NoteKind;
  tone: Tone;
  text: string;
  tags: string[];
}

export interface Incident {
  id?: number;
  date: ISODate;
  classId?: number;
  studentIds: number[];
  description: string;
  actionTaken: string;
  followUp: string;
  status: 'open' | 'closed';
}

// ── Later phases (tables exist now so no migration is needed later) ──

export interface Test {
  id?: number; classId: number; title: string; date: ISODate; termId?: number;
  /** Saved AI-written report (names are matched to students on the device; the AI only saw codes). */
  aiReport?: {
    createdAt: string; lang: 'en' | 'ar'; model: string;
    summary: string; levels: string; skillFindings: string[]; actionPlan: string[];
    notes: { studentId: number; note: string }[];
  };
}
export interface Question { id?: number; testId: number; label: string; maxMarks: number; skillId: number; order: number }
export interface Mark { testId: number; studentId: number; questionId: number; score: number | null }

export interface RubricLevel { score: number; descriptor: string }
export interface RubricCriterion { id: string; name: string; skillId: number; levels: RubricLevel[] }
/** A rubric (criteria × levels), e.g. "Paragraph writing". Shared by all classes. */
export interface Rubric { id?: number; name: string; criteria: RubricCriterion[]; builtIn?: 0 | 1 }
/**
 * One student's rubric result. `title` names the assessment (e.g. "Writing 1"), so the same rubric can be
 * used several times; a gradebook column can take its value from rubricId + title.
 */
export interface RubricScore {
  id?: number; rubricId: number; studentId: number; classId: number; date: ISODate; termId?: number;
  title?: string;
  levels: Record<string, number>; comments: Record<string, string>;
}
export interface CommentBankItem { id?: number; scope: string; lang: 'en' | 'ar'; text: string }

/** One exit-ticket question, tagged to a skill (and to a word when made from a word set). */
export interface ExitQuestion { label: string; skillId: number; wordId?: number; setId?: number }
/** Exit ticket: 3–5 quick questions at the end of a lesson. Answers: 1 correct, 0.5 partly, 0 not yet, null = not marked. */
export interface ExitTicket {
  id?: number; classId: number; date: ISODate; skillId: number; termId?: number;
  objective: string;
  questions: ExitQuestion[];
  answers: Record<number, (1 | 0.5 | 0 | null)[]>;   // studentId → one answer per question
  interventionId?: number;                           // made to re-check an intervention plan
}

export type InterventionStatus = 'active' | 'achieved' | 'extended' | 'closed';
export interface Intervention {
  id?: number; status: InterventionStatus; skillId: number; classId: number; studentIds: number[];
  groupLabel?: string; smartGoal: string; strategyIds: number[]; startDate: ISODate; reviewDate: ISODate;
  /** Each student's % in the skill when the plan started (for before/after progress). */
  baseline?: Record<number, number>;
  /** Where the % comes from: a test skill, or a gradebook part (e.g. "part:hw"). */
  source?: string;
  goalPct?: number;   // target %, default the weak line (70)
}
export interface CheckIn { id?: number; interventionId: number; date: ISODate; note: string; miniScore?: number }

export type AttendanceStatus = 'P' | 'A' | 'L';
export interface AttendanceRow { classId: number; date: ISODate; studentId: number; status: AttendanceStatus }
export interface PickerState { classId: number; remainingIds: number[] }

export interface Template { id?: number; kind: string; lang: 'en' | 'ar'; title: string; body: string }
export interface ReportComment { id?: number; studentId: number; classId: number; termKey: string; lang: 'en' | 'ar'; text: string; edited: boolean }

// ── Quarter gradebook (school scheme: Class work & project /10, Homework /5, Attendance /5,
//    Quizzes /10, Tests /50, Writing /20 = 100) ──

export type GradeComponent = 'cw' | 'project' | 'hw' | 'attendance' | 'quiz' | 'extra' | 'test' | 'writing';

/** One gradebook column, e.g. "CW1 /7" or "Test 1 /25", for one class and quarter. */
export interface GradeItem {
  id?: number;
  classId: number;
  quarter: 1 | 2 | 3 | 4;
  component: GradeComponent;
  label: string;
  max: number;
  order: number;
  linkedTestId?: number;   // take the score from an app test (scaled to this column's max)
  /** Take the score from a rubric assessment (its total, scaled to this column's max). */
  linkedRubric?: { rubricId: number; title: string };
}
export interface Grade { itemId: number; studentId: number; score: number }

/** One row of the "Tracker 70%" sheet. */
export interface TrackerEntry {
  classId: number;
  studentId: number;
  cases: string[];
  reasons: string[];
  actions: string[];
  progress: string;        // progress notes and recommendations
  comments: string;
}

export type AudioOwner ='note' | 'todo' | 'incident' | 'checkIn';
export interface AudioClip { id?: number; ownerType: AudioOwner; ownerId: number; createdAt: string; blob: Blob; mimeType: string; durationSec: number }

// ── Class Mode (version 3) ──

/** Result of one spoken answer: 1 correct, 0.5 partly, 0 incorrect, null = the student passed. */
export type ResponseScore = 1 | 0.5 | 0 | null;
export type ResponseSource = 'picker' | 'game' | 'exit';
/** One oral answer, recorded after the picker (or, later, a game) chose the student. */
export interface OralResponse {
  id?: number;
  classId: number;
  studentId: number;
  date: ISODate;
  at: string;              // full time stamp, for ordering within a day
  score: ResponseScore;
  source: ResponseSource;
  skillId?: number;        // the skill practised (Class Mode "Today's skill")
  sessionId?: number;      // game session (phase 2)
  setId?: number;          // word set (phase 2)
  wordId?: number;         // word (phase 2)
  gameType?: string;       // game (phase 2)
}

export type GroupKind = 'random' | 'mixed' | 'need';
/** A saved set of groups for a class, e.g. "Mixed groups of 4". `skillIds` labels same-need groups. */
export interface GroupSet {
  id?: number;
  classId: number;
  name: string;
  kind: GroupKind;
  groups: number[][];      // student ids per group
  skillIds?: (number | null)[];
  createdAt: string;
}

/** Seating chart: a grid of desks; each placed student has a column and row. */
export interface SeatingChart {
  classId: number;
  cols: number;
  rows: number;
  desks: { studentId: number; col: number; row: number }[];
}

export interface ScoreTeam { id: string; name: string; points: number }
/** Class Mode preferences and the scoreboard for one class. */
export interface ClassModeState {
  classId: number;
  teams: ScoreTeam[];
  skillId?: number;        // "Today's skill": tagged on every recorded answer
  focus: boolean;          // pick students weak in that skill a bit more often
  sound: boolean;
  activeGroupSetId?: number;
}

// ── Vocabulary games (version 4) ──

/** A list of words for games, e.g. "Unit 3 – The Wise Old Woman". Can be linked to several classes. */
export interface WordSet {
  id?: number;
  name: string;
  classIds: number[];       // empty = only in the shared library
  skillId?: number;         // default: Vocabulary
  createdAt: string;
  updatedAt: string;
}

export interface Word {
  id?: number;
  setId: number;
  order: number;
  word: string;
  pos?: string;             // part of speech: noun, verb, adjective, adverb…
  definition?: string;      // simple ESL definition
  example?: string;         // example sentence that contains the word
  arabic?: string;
  synonym?: string;
  antonym?: string;
  imageId?: number;         // picture in the media table
}

/** A picture stored on the device (shrunk to about 800 px, JPEG). */
export interface MediaItem { id?: number; blob: Blob; mime: string; width: number; height: number; createdAt: string }

export type GameType =
  | 'flash' | 'match' | 'gap' | 'picture' | 'unscramble' | 'mystery'
  | 'truefalse' | 'pos' | 'synant' | 'memory' | 'board' | 'tictactoe';
export type GameMode = 'picker' | 'team' | 'warmup';

/** One played game. Individual answers are OralResponse rows with this sessionId. */
export interface GameSession {
  id?: number;
  classId: number;
  setId: number;
  game: GameType;
  mode: GameMode;
  date: ISODate;
  startedAt: string;
  endedAt?: string;
  questions: number;        // questions asked
  wordIds: number[];        // words used
}
