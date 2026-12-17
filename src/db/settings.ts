import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './schema';
import type { PinHash } from '../security/crypto';

export interface QuickTag { id: string; label: string; labelAr: string; tone: 'positive' | 'concern' }

export interface SecuritySettings {
  pin: PinHash;
  pinLength: number;            // 4–6, so the lock screen knows when to check
  passkeyId?: string;           // Face ID / Touch ID passkey credential id (base64)
  autoLockMin: 0 | 1 | 5 | 15;  // lock after the app has been in the background this long
}

/** Every setting with its default value. New settings only need a line here. */
export const DEFAULT_SETTINGS = {
  language: 'en' as 'en' | 'ar',
  theme: 'system' as 'system' | 'light' | 'dark',
  strengthMin: 85,       // % at or above = Strength
  developingMin: 70,     // % at or above = Developing (mastered); below = Weakness
  failBelow: 60,         // overall test % below this = Fail
  lastBackupAt: '' as string,
  // Your name, used to sign parent messages.
  teacherName: '' as string,
  teacherNameAr: '' as string,
  // Optional AI analysis (off by default). The key stays on this device only.
  aiEnabled: false,
  aiKey: '' as string,
  aiModel: 'claude-opus-5-5' as string,
  // App lock (this device only; never copied by backups).
  security: null as null | SecuritySettings,
  seeded: false,
  // First-time guidance: the welcome guide is shown once; tips can be hidden one by one.
  onboarded: false,
  dismissedTips: [] as string[],
  hideGettingStarted: false,
  seedVersion: 1,
  // Drop-down lists of the "Tracker 70%" sheet (editable in the tracker).
  trackerCases: ['Below level', 'Conditional', 'Playful', 'Inconsistent performance', 'Developing'] as string[],
  trackerReasons: [
    'Lack of discipline', 'Distracted easily', 'Difficult or slow understanding', 'Below grade-level reading',
    'Poor study habits', "Doesn't study well for the test", 'Poor home support', 'Difficulty understanding concepts',
    'Slow processing or comprehension', 'Accumulated learning gaps', 'Has difficulty organizing and developing ideas in writing',
    'Needs improvement in punctuation, capitalization, and sentence construction', 'Participates minimally in English classroom discussions',
    'Has difficulty following instructions and understanding academic language', 'Inconsistent effort has affected progress in English',
    'Needs to complete classwork and homework more consistently', 'Weak grammar foundation',
  ] as string[],
  trackerActions: [
    'Contact and involve parents', 'Provide special and enough resources', 'Set up realistic goals with the student',
    'Engage them in heterogeneous groups or pairs', 'Concise lessons with examples after or during class',
    'Assign them special HW or tasks to master skills', 'Cooperate with the counselor to provide social and wellbeing support',
    'Consistently joining the remedial', 'Refused joining the remedial',
  ] as string[],
  // Ids of demo records so "Clear demo data" removes only those.
  demo: null as null | { classId: number; todoIds: number[]; wordSetIds?: number[] },
  // Count vocabulary games and Class Mode answers in skill mastery (Analysis, profiles). Off = tests only.
  gamesInMastery: false,
  quickTags: [
    { id: 'participated', label: 'Participated', labelAr: 'شارك في الحصة', tone: 'positive' },
    { id: 'helped', label: 'Helped a peer', labelAr: 'ساعد زميله', tone: 'positive' },
    { id: 'homework-excellent', label: 'Excellent homework', labelAr: 'واجب ممتاز', tone: 'positive' },
    { id: 'late', label: 'Late', labelAr: 'متأخر', tone: 'concern' },
    { id: 'no-homework', label: 'No homework', labelAr: 'لم يحضر الواجب', tone: 'concern' },
    { id: 'disruptive', label: 'Disruptive', labelAr: 'مشتت للحصة', tone: 'concern' },
    { id: 'unprepared', label: 'Unprepared', labelAr: 'غير مستعد', tone: 'concern' },
  ] as QuickTag[],
};

export type Settings = typeof DEFAULT_SETTINGS;

/** Live settings object: re-renders automatically when any setting changes. */
export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const merged = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  rows?.forEach((r) => { merged[r.key] = r.value; });
  return merged as Settings;
}

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const row = await db.settings.get(key);
  return (row ? row.value : DEFAULT_SETTINGS[key]) as Settings[K];
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  return db.settings.put({ key, value });
}
