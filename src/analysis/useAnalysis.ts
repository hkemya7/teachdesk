import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { useSettings } from '../db/settings';
import { classSkillSummary, smartGroups, type ClassData, type Thresholds } from './engine';
import { withSource, type DataSource } from '../games/mastery';
import { ticketsAsResponses } from '../assess/assess';

/** Load everything the analysis needs for one class (live: updates when marks change). */
export async function loadClassData(classId: number): Promise<ClassData> {
  const [students, skills, tests] = await Promise.all([
    db.students.where('classId').equals(classId).sortBy('name'),
    db.skills.orderBy('order').toArray(),
    db.tests.where('classId').equals(classId).sortBy('date'),
  ]);
  const testIds = tests.map((t) => t.id!);
  const [questions, marks] = await Promise.all([
    db.questions.where('testId').anyOf(testIds).toArray(),
    db.marks.where('testId').anyOf(testIds).toArray(),
  ]);
  return { students, skills, tests, questions, marks };
}

export function useThresholds(): Thresholds {
  const { strengthMin, developingMin, failBelow } = useSettings();
  return useMemo(() => ({ strengthMin, developingMin, failBelow }), [strengthMin, developingMin, failBelow]);
}

/**
 * Full class analysis: skill summary, each student's skill scores, Smart Groups.
 * `source`: tests only, games/Class Mode answers only, or both. Default: the "count games in mastery"
 * setting. `data` always holds the real tests (for test lists and totals); the skill results use the source.
 */
export function useClassAnalysis(classId: number | undefined, source?: DataSource) {
  const t = useThresholds();
  const { gamesInMastery } = useSettings();
  const src: DataSource = source ?? (gamesInMastery ? 'both' : 'tests');
  const data = useLiveQuery(() => (classId ? loadClassData(classId) : undefined), [classId]);
  // Class activities = game and Class Mode answers + exit-ticket answers.
  const responses = useLiveQuery(async () => {
    if (!classId || src === 'tests') return [];
    const [rs, tickets] = await Promise.all([db.responses.where('classId').equals(classId).toArray(), db.exitTickets.where('classId').equals(classId).toArray()]);
    return [...rs, ...ticketsAsResponses(tickets)];
  }, [classId, src]);
  return useMemo(() => {
    if (!data || !responses) return undefined;
    const summary = classSkillSummary(withSource(data, responses, src), t);
    return { data, ...summary, groups: smartGroups(summary.byStudent), thresholds: t, source: src };
  }, [data, responses, src, t]);
}
