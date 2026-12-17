import { db } from './schema';
import { getSetting, setSetting } from './settings';
import type { Skill, Term } from './types';
import { DEFAULT_TEMPLATES } from './messageTemplates';
import { paragraphRubric } from '../assess/assess';
import { OLD_SKILL_TO_CATEGORY, SKILL_GRAMMAR, SKILL_READING, SKILL_VOCAB, SKILL_WRITING, STRATEGY_LIBRARY } from './strategyLibrary';

/** The four skill categories used in the test analysis. Editable later in Settings. */
export const DEFAULT_SKILLS: Omit<Skill, 'id'>[] = [
  { name: SKILL_VOCAB, ccStandard: 'L.7.4', order: 1 },
  { name: SKILL_READING, ccStandard: 'RL.7 / RI.7', order: 2 },
  { name: SKILL_GRAMMAR, ccStandard: 'L.7.1', order: 3 },
  { name: SKILL_WRITING, ccStandard: 'W.7', order: 4 },
];

/** Academic year label for a date, assuming the year starts in August. */
export function academicYearFor(d = new Date()): string {
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/** Four quarters: Q1+Q2 = Semester 1, Q3+Q4 = Semester 2. Dates are editable later. */
function defaultTerms(year: string): Omit<Term, 'id'>[] {
  const [a, b] = year.split('-');
  return [
    { academicYear: year, quarter: 1, semester: 1, startDate: `${a}-08-25`, endDate: `${a}-10-31` },
    { academicYear: year, quarter: 2, semester: 1, startDate: `${a}-11-01`, endDate: `${b}-01-15` },
    { academicYear: year, quarter: 3, semester: 2, startDate: `${b}-01-16`, endDate: `${b}-03-31` },
    { academicYear: year, quarter: 4, semester: 2, startDate: `${b}-04-01`, endDate: `${b}-06-20` },
  ];
}

/** Runs once on the very first launch. */
export async function seedIfNeeded() {
  if (!(await getSetting('seeded'))) {
    await db.transaction('rw', db.skills, db.terms, db.settings, async () => {
      if ((await db.skills.count()) === 0) await db.skills.bulkAdd(DEFAULT_SKILLS);
      if ((await db.terms.count()) === 0) await db.terms.bulkAdd(defaultTerms(academicYearFor()));
      await setSetting('seeded', true);
    });
  }
  // Version 3: switch to the four skill categories (Vocabulary, Reading & Literary Skills,
  // Grammar, Writing), move any data from the old sub-skills, reload the strategy library,
  // and set weak = below 70%. Runs once, also on existing installs.
  if ((await getSetting('seedVersion')) < 3) {
    await db.transaction('rw', [db.skills, db.strategies, db.questions, db.rubrics, db.exitTickets, db.interventions, db.settings], async () => {
      // 1. Make sure the four categories exist, in order.
      const idByName = new Map<string, number>();
      for (const def of DEFAULT_SKILLS) {
        const existing = await db.skills.where('name').equals(def.name).first();
        if (existing) { await db.skills.update(existing.id!, { order: def.order, archived: false }); idByName.set(def.name, existing.id!); }
        else idByName.set(def.name, await db.skills.add(def));
      }
      // 2. Move everything tagged with an old sub-skill to its category, then remove the old skill.
      for (const old of await db.skills.toArray()) {
        const target = OLD_SKILL_TO_CATEGORY[old.name];
        if (!target) continue;
        const to = idByName.get(target)!;
        await db.questions.where('skillId').equals(old.id!).modify({ skillId: to });
        await db.strategies.where('skillId').equals(old.id!).modify({ skillId: to });
        await db.exitTickets.where('skillId').equals(old.id!).modify({ skillId: to });
        await db.interventions.where('skillId').equals(old.id!).modify({ skillId: to });
        await db.rubrics.toCollection().modify((r) => { r.criteria.forEach((c) => { if (c.skillId === old.id) c.skillId = to; }); });
        await db.skills.delete(old.id!);
      }
      // Custom skills you added yourself are kept, after the four categories.
      let order = DEFAULT_SKILLS.length;
      for (const s of await db.skills.orderBy('order').toArray()) if (!DEFAULT_SKILLS.some((d) => d.name === s.name)) await db.skills.update(s.id!, { order: ++order });
      // 3. Replace the built-in strategies (your own strategies are kept).
      await db.strategies.where('builtIn').equals(1).delete();
      for (const [name, lib] of Object.entries(STRATEGY_LIBRARY)) {
        await db.strategies.bulkAdd(lib.map((s) => ({ ...s, skillId: idByName.get(name)!, builtIn: 1 as const })));
      }
      // 4. Your school's rules: weak below 70% in a skill; fail below 60% overall.
      await setSetting('developingMin', 70);
      await setSetting('strengthMin', 85);
      await setSetting('failBelow', 60);
      await setSetting('seedVersion', 3);
    });
  }
  // Version 4 (phase 4): default parent-message templates in English and Arabic.
  if ((await getSetting('seedVersion')) < 4) {
    await db.transaction('rw', db.templates, db.settings, async () => {
      if ((await db.templates.where('kind').equals('parent-msg').count()) === 0) await db.templates.bulkAdd(DEFAULT_TEMPLATES);
      await setSetting('seedVersion', 4);
    });
  }
  // Version 5 (exit tickets, rubrics, interventions): a ready-made "Paragraph writing" rubric.
  if ((await getSetting('seedVersion')) < 5) {
    await db.transaction('rw', db.rubrics, db.skills, db.settings, async () => {
      if ((await db.rubrics.count()) === 0) {
        const id = async (n: string) => (await db.skills.where('name').equals(n).first())?.id ?? 0;
        await db.rubrics.add(paragraphRubric(await id(SKILL_WRITING), await id(SKILL_GRAMMAR), await id(SKILL_VOCAB)));
      }
      await setSetting('seedVersion', 5);
    });
  }
}
