// Builds the ONLY data the optional AI analysis ever sees: skill numbers and an anonymous code.
// No names, no Student IDs, no parent details, no note text, no class name.
import type { ClassData, SkillScore, Thresholds, TestSkillRow } from '../analysis/engine';
import { classSkillSummary, smartGroups, studentOverall, testSkillAnalysis, testStats } from '../analysis/engine';

const skillName = (data: ClassData, id: number) => data.skills.find((s) => s.id === id)?.name ?? 'Skill';

/**
 * Neutral code for the AI: "S-01", "S-02"… by position in the class list.
 * (The saved studentCode contains part of the class name, which could include a teacher's name.)
 */
function anonCode(data: ClassData, studentId: number) {
  const ordered = [...data.students].sort((a, b) => a.id! - b.id!);
  return `S-${String(ordered.findIndex((s) => s.id === studentId) + 1).padStart(2, '0')}`;
}

/** One student: skill %, band, trend; overall test %; behavior counts (numbers only). */
export function anonymizeStudent(data: ClassData, studentId: number, scores: SkillScore[], t: Thresholds, behavior: { positive: number; concern: number }) {
  const overall = studentOverall(data, studentId, t.failBelow);
  return {
    student: anonCode(data, studentId),                 // e.g. "S-04" – never the name
    level: 'Middle school ESL English (Grades 6–7, Common Core ELA)',
    rules: { weakBelowPercent: t.developingMin, strengthFromPercent: t.strengthMin, failBelowPercent: t.failBelow },
    skills: scores.map((s) => ({
      skill: skillName(data, s.skillId), percent: s.pct, band: s.band, trend: s.trend ?? 'not enough data',
      perTest: s.history.map((h, i) => ({ test: `Test ${i + 1}`, percent: h.pct })),
    })),
    overallTestPercent: overall?.pct ?? null,
    testsTaken: overall?.tests ?? 0,
    behaviorNotes: behavior,                            // counts only
  };
}

/** Whole class: per-skill averages and mastery, sizes of Smart Groups, failures. Students only as codes. */
export function anonymizeClass(data: ClassData, t: Thresholds) {
  const { rows, byStudent } = classSkillSummary(data, t);
  const groups = smartGroups(byStudent);
  const code = (id: number) => anonCode(data, id);
  const failing = data.students.filter((s) => { const o = studentOverall(data, s.id!, t.failBelow); return o && !o.pass; }).length;
  return {
    level: 'Middle school ESL English (Grades 6–7, Common Core ELA)',
    students: data.students.length,
    rules: { weakBelowPercent: t.developingMin, strengthFromPercent: t.strengthMin, failBelowPercent: t.failBelow },
    skills: rows.map((r) => ({ skill: skillName(data, r.skillId), classAveragePercent: r.avg, band: r.band, trend: r.trend ?? 'not enough data', studentsWeak: r.counts.weakness, studentsStrong: r.counts.strength })),
    tests: data.tests.map((test, i) => {
      const st = testStats(test, data.questions, data.marks, data.students, t.failBelow);
      const sk: TestSkillRow[] = testSkillAnalysis(test, data.questions, data.marks, data.students, data.skills, t);
      return { test: `Test ${i + 1}`, averagePercent: st.avgPct, passRatePercent: st.passRate, skillsMasteredPercent: sk.map((r) => ({ skill: skillName(data, r.skillId), percentOfClassMastered: r.masteredPct })) };
    }),
    smartGroups: groups.map((g) => ({ weakSkill: skillName(data, g.skillId), students: g.members.map((m) => ({ student: code(m.studentId), percent: m.pct })) })),
    studentsBelowFailLine: failing,
  };
}
