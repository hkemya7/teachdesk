// Written report for one test, built from the marks (works offline, no AI).
//   Levels: above level (≥ strength line, 85%), at level (≥ weak line, 70%), below level (< 70%);
//           "failing" = below the fail line (60%), a subset of below level.
//   Skills: class average and % of students who mastered each skill (≥ 70%).
//   Action plan: for every skill with students below 70%: who, 2 strategies from the library, how to re-check.
//   Student notes: every student below 70% overall or in any skill.
import type { ClassData, Thresholds } from './engine';
import { testSkillAnalysis, testStats } from './engine';
import type { Strategy, Test } from '../db/types';
import { skillLabel } from '../i18n/skills';
import type { Lang } from '../i18n/useT';

export type Level = 'above' | 'at' | 'below';
export interface ReportStudent { studentId: number; name: string; code: string; totalPct: number; level: Level; failing: boolean; skills: { skillId: number; name: string; pct: number }[] }
export interface TestReport {
  title: string; className: string; date: string;
  taken: number; absent: number; avgPct: number | null; passRate: number | null; failures: number;
  students: ReportStudent[];
  levels: Record<Level, ReportStudent[]>;
  skills: { skillId: number; name: string; avgPct: number; masteredPct: number; max: number; weak: { name: string; pct: number }[] }[];
  plan: { skillId: number; name: string; students: string[]; strategies: Strategy[] }[];
  notes: { studentId: number; name: string; text: string }[];
}

const L = {
  en: {
    above: 'Above level', at: 'At level', below: 'Below level', failing: 'below the pass mark',
    overall: (p: number) => `${p}% overall`, belowIn: 'Below 70% in', nextStep: 'Next step', none: '—',
    failNote: 'Below the pass mark: inform the parents and follow up in the 70% tracker.',
    nearNote: 'Close to the target: short, regular practice should be enough.',
    strongButNote: 'Good overall result, but one skill needs attention.',
    groupStep: 'Reteach in a small group (15 minutes, 2–3 times this week).',
    recheckStep: 'Re-check with a short 5-question quiz in 2 weeks and record the result.',
  },
  ar: {
    above: 'فوق المستوى', at: 'ضمن المستوى', below: 'دون المستوى', failing: 'دون درجة النجاح',
    overall: (p: number) => `${p}% إجمالًا`, belowIn: 'أقل من 70% في', nextStep: 'الخطوة التالية', none: '—',
    failNote: 'دون درجة النجاح: يُبلَّغ ولي الأمر ويُتابَع في سجل متابعة 70%.',
    nearNote: 'قريب من الهدف: يكفي تدريب قصير ومنتظم.',
    strongButNote: 'نتيجة إجمالية جيدة، لكن مهارة واحدة تحتاج إلى اهتمام.',
    groupStep: 'إعادة التدريس في مجموعة صغيرة (15 دقيقة، 2–3 مرات هذا الأسبوع).',
    recheckStep: 'إعادة القياس باختبار قصير من 5 أسئلة بعد أسبوعين وتسجيل النتيجة.',
  },
};

/** Neutral code "S-01"… by class-list order (the AI never sees names). */
export const anonCodeFor = (data: ClassData, studentId: number) => {
  const ordered = [...data.students].sort((a, b) => a.id! - b.id!);
  return `S-${String(ordered.findIndex((s) => s.id === studentId) + 1).padStart(2, '0')}`;
};

export function buildTestReport(data: ClassData, test: Test, t: Thresholds, lang: Lang, strategies: Strategy[], className: string): TestReport {
  const tx = L[lang];
  const stats = testStats(test, data.questions, data.marks, data.students, t.failBelow);
  const rows = testSkillAnalysis(test, data.questions, data.marks, data.students, data.skills, t);
  const skillName = (id: number) => skillLabel(data.skills.find((s) => s.id === id), lang);
  const nameOf = (id: number) => { const s = data.students.find((x) => x.id === id); return s ? (lang === 'ar' && s.nameAr ? s.nameAr : s.name) : '—'; };

  const students: ReportStudent[] = stats.results.map((r) => ({
    studentId: r.studentId, name: nameOf(r.studentId), code: anonCodeFor(data, r.studentId), totalPct: r.pct,
    level: (r.pct >= t.strengthMin ? 'above' : r.pct >= t.developingMin ? 'at' : 'below') as Level,
    failing: !r.pass,
    skills: rows.flatMap((row) => { const v = row.perStudent.get(r.studentId); return v ? [{ skillId: row.skillId, name: skillName(row.skillId), pct: v.pct }] : []; }),
  })).sort((a, b) => b.totalPct - a.totalPct);

  const levels: Record<Level, ReportStudent[]> = { above: [], at: [], below: [] };
  students.forEach((s) => levels[s.level].push(s));

  const skills = rows.map((row) => ({
    skillId: row.skillId, name: skillName(row.skillId), avgPct: row.avgPct, masteredPct: row.masteredPct, max: row.max,
    weak: [...row.perStudent.entries()].filter(([, v]) => !v.mastered).map(([id, v]) => ({ name: nameOf(id), pct: v.pct })).sort((a, b) => a.pct - b.pct),
  }));

  const plan = skills.filter((s) => s.weak.length).sort((a, b) => b.weak.length - a.weak.length).map((s) => ({
    skillId: s.skillId, name: s.name, students: s.weak.map((w) => w.name),
    strategies: strategies.filter((x) => x.skillId === s.skillId).slice(0, 2),
  }));

  const notes = students
    .filter((s) => s.totalPct < t.developingMin || s.skills.some((k) => k.pct < t.developingMin))
    .sort((a, b) => a.totalPct - b.totalPct)
    .map((s) => {
      const weak = s.skills.filter((k) => k.pct < t.developingMin).sort((a, b) => a.pct - b.pct);
      const first = weak[0] ?? [...s.skills].sort((a, b) => a.pct - b.pct)[0];
      const strategy = first ? strategies.find((x) => x.skillId === first.skillId) : undefined;
      const parts = [
        `${tx.overall(Math.round(s.totalPct))} (${tx[s.level]}).`,
        weak.length ? `${tx.belowIn} ${weak.map((k) => `${k.name} (${Math.round(k.pct)}%)`).join(lang === 'ar' ? '، ' : ', ')}.` : '',
        strategy ? `${tx.nextStep}: ${strategy.title}.` : '',
        s.failing ? tx.failNote : s.level !== 'below' ? tx.strongButNote : s.totalPct >= t.developingMin - 10 ? tx.nearNote : '',
      ];
      return { studentId: s.studentId, name: s.name, text: parts.filter(Boolean).join(' ') };
    });

  return {
    title: test.title, className, date: test.date,
    taken: stats.results.length, absent: data.students.length - stats.results.length,
    avgPct: stats.avgPct, passRate: stats.passRate, failures: stats.failures,
    students, levels, skills, plan, notes,
  };
}

/** Plain-text version for Copy / Share (WhatsApp, Mail, Notes…). */
export function reportToText(r: TestReport, lang: Lang, t: Thresholds, ai?: AiReportView | null): string {
  const tx = L[lang];
  const ar = lang === 'ar';
  const lines: string[] = [];
  lines.push(`${r.title} — ${r.className} — ${r.date}`);
  lines.push(ar
    ? `اختبر ${r.taken} طالبًا${r.absent ? ` (${r.absent} غائب)` : ''}. متوسط الفصل ${r.avgPct ?? '—'}%. نسبة النجاح ${r.passRate ?? '—'}% (${r.failures} دون ${t.failBelow}%).`
    : `${r.taken} students took the test${r.absent ? ` (${r.absent} absent)` : ''}. Class average ${r.avgPct ?? '—'}%. Pass rate ${r.passRate ?? '—'}% (${r.failures} below ${t.failBelow}%).`);
  lines.push('');
  if (ai) {
    lines.push(ar ? 'الملخص' : 'SUMMARY', ai.summary, '', ai.levels, '');
    if (ai.skillFindings.length) lines.push(ar ? 'المهارات' : 'SKILLS', ...ai.skillFindings.map((x) => `• ${x}`), '');
    lines.push(ar ? 'خطة العمل للطلاب دون المستوى' : 'ACTION PLAN FOR BELOW-LEVEL STUDENTS', ...ai.actionPlan.map((x, i) => `${i + 1}. ${x}`), '');
    lines.push(ar ? `ملاحظات على الطلاب دون ${t.developingMin}%` : `NOTES ON STUDENTS BELOW ${t.developingMin}%`, ...ai.notes.map((n) => `• ${n.name}: ${n.note}`));
    return lines.join('\n');
  }
  lines.push(ar ? 'المستويات' : 'LEVELS');
  (['above', 'at', 'below'] as Level[]).forEach((lv) => {
    const list = r.levels[lv];
    lines.push(`${tx[lv]} (${list.length}): ${list.map((s) => `${s.name} ${Math.round(s.totalPct)}%${s.failing ? ' ⚠' : ''}`).join(ar ? '، ' : ', ') || tx.none}`);
  });
  lines.push('', ar ? 'المهارات' : 'SKILLS');
  r.skills.forEach((s) => lines.push(ar
    ? `• ${s.name}: متوسط ${s.avgPct}% · أتقن ${s.masteredPct}% من الفصل${s.weak.length ? ` · دون 70%: ${s.weak.length}` : ''}`
    : `• ${s.name}: average ${s.avgPct}% · ${s.masteredPct}% of the class mastered${s.weak.length ? ` · below 70%: ${s.weak.length}` : ''}`));
  if (r.plan.length) {
    lines.push('', ar ? 'خطة العمل للطلاب دون المستوى' : 'ACTION PLAN FOR BELOW-LEVEL STUDENTS');
    r.plan.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.name} — ${p.students.join(ar ? '، ' : ', ')}`);
      p.strategies.forEach((s) => lines.push(`   – ${s.title}: ${s.steps}`));
      lines.push(`   – ${tx.groupStep}`, `   – ${tx.recheckStep}`);
    });
  }
  if (r.notes.length) {
    lines.push('', ar ? `ملاحظات على الطلاب دون ${t.developingMin}%` : `NOTES ON STUDENTS BELOW ${t.developingMin}%`);
    r.notes.forEach((n) => lines.push(`• ${n.name}: ${n.text}`));
  }
  return lines.join('\n');
}

export const PLAN_STEPS = (lang: Lang) => [L[lang].groupStep, L[lang].recheckStep];
export const levelLabel = (lang: Lang, lv: Level) => L[lang][lv];

/** The AI report as shown on screen: codes already replaced by real names (on the device). */
export interface AiReportView { summary: string; levels: string; skillFindings: string[]; actionPlan: string[]; notes: { studentId: number; name: string; note: string }[] }

/** What the AI receives: numbers and codes only (no names, IDs or class name). */
export function anonymizeReport(r: TestReport, t: Thresholds) {
  return {
    test: /^test\s*\d+$/i.test(r.title.trim()) ? r.title.trim() : 'Test',
    level: 'Middle school ESL English (Grades 6–7, Common Core ELA)',
    rules: { aboveLevelFromPercent: t.strengthMin, weakBelowPercent: t.developingMin, failBelowPercent: t.failBelow },
    studentsTested: r.taken, absent: r.absent, classAveragePercent: r.avgPct, passRatePercent: r.passRate,
    levelCounts: { aboveLevel: r.levels.above.length, atLevel: r.levels.at.length, belowLevel: r.levels.below.length, failing: r.failures },
    skills: r.skills.map((s) => ({ skill: s.name, maxMarks: s.max, classAveragePercent: s.avgPct, percentOfClassMastered: s.masteredPct, studentsBelow70: s.weak.length })),
    students: r.students.map((s) => ({ student: s.code, totalPercent: s.totalPct, level: s.level, failing: s.failing, skills: Object.fromEntries(s.skills.map((k) => [k.name, k.pct])) })),
  };
}
