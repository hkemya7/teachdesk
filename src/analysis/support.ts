// Which areas a student needs support in, from test skills and the class gradebook, plus a
// built-in parent report (no AI needed). Pure functions (tested).
import type { SkillScore, Thresholds } from './engine';
import type { Skill } from '../db/types';
import { GROUPS, type GroupKey, type StudentGrades } from '../grades/gradebook';
import { skillLabel } from '../i18n/skills';
import { SKILL_GRAMMAR, SKILL_READING, SKILL_VOCAB, SKILL_WRITING } from '../db/strategyLibrary';

export interface SupportArea {
  key: string;                 // "skill:3", "part:hw", "analysis", "total"
  en: string;
  ar: string;
  pct: number;
  source: 'tests' | 'gradebook';
  /** Which home tip fits (skill name or gradebook part). */
  tip: string;
}

const round = (x: number) => Math.round(x);

/**
 * Areas below the weak line: test skills (band "weakness"), gradebook parts below 70% of their
 * maximum, Tests analysis below 70%, and a total below the fail line. Weakest first.
 */
export function supportAreas(scores: SkillScore[], skills: Skill[], grades: StudentGrades | undefined, quarter: number | undefined, t: Thresholds): SupportArea[] {
  const out: SupportArea[] = [];
  for (const s of scores.filter((x) => x.band === 'weakness')) {
    const skill = skills.find((k) => k.id === s.skillId);
    out.push({ key: `skill:${s.skillId}`, en: skillLabel(skill, 'en'), ar: skillLabel(skill, 'ar'), pct: round(s.pct), source: 'tests', tip: skill?.name ?? '' });
  }
  if (grades && grades.total !== null) {
    const q = quarter ? ` (Q${quarter})` : '';
    for (const g of GROUPS) {
      const v = grades.groups[g.key];
      if (v === undefined) continue;
      const pct = (v / g.max) * 100;
      // Tests and writing already appear as skills when the class has test marks with skills.
      if (pct < t.developingMin && !out.some((a) => a.tip === partSkill[g.key])) {
        out.push({ key: `part:${g.key}`, en: `${g.label}${q}`, ar: `${g.labelAr}${q}`, pct: round(pct), source: 'gradebook', tip: g.key });
      }
    }
    if (grades.analysisPct !== null && grades.analysisPct < t.developingMin) {
      out.push({ key: 'analysis', en: `Quizzes and tests${q}`, ar: `الاختبارات القصيرة والاختبارات${q}`, pct: round(grades.analysisPct), source: 'gradebook', tip: 'tests' });
    }
    if (grades.total < t.failBelow) out.push({ key: 'total', en: `Overall English mark${q}`, ar: `الدرجة الكلية في اللغة الإنجليزية${q}`, pct: round(grades.total), source: 'gradebook', tip: 'total' });
  }
  return out.sort((a, b) => a.pct - b.pct);
}

/** Gradebook parts that mean the same as a test skill (so they are not listed twice). */
const partSkill: Partial<Record<GroupKey, string>> = { writing: SKILL_WRITING };

/** One practical thing parents can do at home, per area. */
const TIPS: Record<string, { en: string; ar: string }> = {
  [SKILL_VOCAB]: { en: 'learn 5 new words a week with word cards and use each one in a sentence', ar: 'تعلّم 5 كلمات جديدة كل أسبوع باستخدام بطاقات الكلمات واستخدام كل كلمة في جملة' },
  [SKILL_READING]: { en: 'read a short English story or article together for 15 minutes a day and talk about the main idea', ar: 'القراءة معًا لقصة أو مقال قصير بالإنجليزية لمدة 15 دقيقة يوميًا والحديث عن الفكرة الرئيسية' },
  [SKILL_GRAMMAR]: { en: 'review the grammar rule from class and write 3 example sentences each evening', ar: 'مراجعة القاعدة النحوية من الحصة وكتابة 3 جمل أمثلة كل مساء' },
  [SKILL_WRITING]: { en: 'write a short paragraph (5–6 sentences) twice a week and check capital letters and full stops', ar: 'كتابة فقرة قصيرة (5–6 جمل) مرتين في الأسبوع والتأكد من الحروف الكبيرة والنقاط' },
  hw: { en: 'check the homework planner each evening and make sure homework is finished and handed in', ar: 'متابعة دفتر الواجبات كل مساء والتأكد من إنجاز الواجب وتسليمه' },
  cwp: { en: 'ask about the classwork each day and encourage finishing tasks in class', ar: 'السؤال عن العمل الصفي يوميًا والتشجيع على إنهاء المهام في الحصة' },
  attendance: { en: 'make sure of regular, on-time attendance', ar: 'الحرص على الحضور المنتظم وفي الوقت المحدد' },
  quizzes: { en: 'revise for the short quizzes for 10 minutes the evening before', ar: 'المراجعة للاختبارات القصيرة 10 دقائق في المساء السابق' },
  tests: { en: 'make a simple study plan before each test and revise the unit vocabulary and grammar', ar: 'وضع خطة مذاكرة بسيطة قبل كل اختبار ومراجعة مفردات الوحدة وقواعدها' },
  writing: { en: 'write a short paragraph twice a week and read it aloud to check it', ar: 'كتابة فقرة قصيرة مرتين في الأسبوع وقراءتها بصوت عالٍ لمراجعتها' },
  total: { en: 'keep in close contact with me so we can follow the progress together', ar: 'التواصل المستمر معي لنتابع التقدم معًا' },
};

export interface ReportPeople { name: string; parent: string; teacher: string; className: string }

/** The built-in parent report (used without AI, or when offline). */
export function builtInReport(areas: SupportArea[], p: ReportPeople, lang: 'en' | 'ar'): string {
  const list = areas.slice(0, 4);
  const tips = [...new Set(list.map((a) => a.tip))].map((k) => TIPS[k]?.[lang]).filter(Boolean);
  if (lang === 'ar') {
    return [
      `${p.parent} المحترم/ة،`,
      '',
      `أود أن أطلعكم على مستوى ${p.name} في مادة اللغة الإنجليزية (${p.className}). يحتاج ${p.name} إلى دعم إضافي في:`,
      ...list.map((a) => `• ${a.ar}: ${a.pct}%`),
      '',
      'نقدّم الدعم في الحصة من خلال مجموعات صغيرة وتدريبات إضافية. وهذه بعض الأفكار للتدريب في البيت:',
      ...tips.map((x) => `• ${x}`),
      '',
      `أنا واثق/ة من أن ${p.name} سيتحسن بالمتابعة المنتظمة. لا تترددوا في التواصل معي لأي استفسار.`,
      '',
      'مع خالص التحية،',
      p.teacher,
    ].join('\n');
  }
  return [
    `Dear ${p.parent},`,
    '',
    `I would like to update you on ${p.name}'s progress in English (${p.className}). ${p.name} needs extra support in:`,
    ...list.map((a) => `• ${a.en}: ${a.pct}%`),
    '',
    'In class, I am giving extra help in small groups with focused practice. Some ideas for practice at home:',
    ...tips.map((x) => `• ${x}`),
    '',
    `I am confident that ${p.name} will improve with regular practice. Please contact me if you have any questions.`,
    '',
    'Kind regards,',
    p.teacher,
  ].join('\n');
}

/** Fill the {name} {parent} {teacher} {class} placeholders the AI writes (names never leave the device). */
export const fillPeople = (text: string, p: ReportPeople) =>
  text.replace(/\{name\}/g, p.name).replace(/\{parent\}/g, p.parent).replace(/\{teacher\}/g, p.teacher).replace(/\{class\}/g, p.className);
