import { describe, expect, it } from 'vitest';
import { builtInReport, fillPeople, supportAreas } from './support';
import type { SkillScore } from './engine';
import type { StudentGrades } from '../grades/gradebook';

const th = { strengthMin: 85, developingMin: 70, failBelow: 60 };
const skills = [{ id: 1, name: 'Vocabulary', order: 0 }, { id: 4, name: 'Writing', order: 3 }];
const sc = (skillId: number, pct: number): SkillScore => ({ skillId, earned: pct, possible: 100, pct, band: pct >= 85 ? 'strength' : pct >= 70 ? 'developing' : 'weakness', history: [], trend: null });
const grades: StudentGrades = { components: {}, groups: { cwp: 9, hw: 2, attendance: 5, quizzes: 6, tests: 30, writing: 10 }, total: 62, analysisPct: 60 };

describe('support areas', () => {
  it('lists weak test skills and gradebook parts below 70%, weakest first', () => {
    const a = supportAreas([sc(1, 55), sc(4, 90)], skills, grades, 2, th);
    expect(a.map((x) => x.key)).toEqual(['part:hw', 'part:writing', 'skill:1', 'part:quizzes', 'part:tests', 'analysis']);
    expect(a.find((x) => x.key === 'part:hw')).toMatchObject({ pct: 40, en: 'Homework (Q2)', ar: 'الواجب (Q2)' });
  });
  it('does not list Writing twice when it is already a weak test skill', () => {
    const a = supportAreas([sc(4, 50)], skills, grades, 1, th);
    expect(a.filter((x) => x.tip === 'Writing' || x.key === 'part:writing')).toHaveLength(1);
  });
  it('adds the total only below the fail line', () => {
    expect(supportAreas([], skills, { ...grades, total: 55 }, 1, th).some((x) => x.key === 'total')).toBe(true);
    expect(supportAreas([], skills, grades, 1, th).some((x) => x.key === 'total')).toBe(false);
  });
  it('a student with no weak areas needs no report', () => {
    expect(supportAreas([sc(1, 80)], skills, { ...grades, groups: { cwp: 9, hw: 4 }, total: 90, analysisPct: 90 }, 1, th)).toEqual([]);
  });
});

describe('parent report', () => {
  const people = { name: 'Omar', parent: 'Parent of Omar', teacher: 'Mr Hossam', className: '7A' };
  it('built-in report names the areas with percent and home tips, in both languages', () => {
    const areas = supportAreas([sc(1, 55)], skills, undefined, undefined, th);
    const en = builtInReport(areas, people, 'en');
    expect(en).toContain('Dear Parent of Omar');
    expect(en).toContain('Vocabulary: 55%');
    expect(en).toContain('word cards');
    expect(en.trim().endsWith('Mr Hossam')).toBe(true);
    expect(builtInReport(areas, { ...people, parent: 'ولي أمر عمر' }, 'ar')).toContain('المفردات: 55%');
  });
  it('fills the placeholders the AI writes', () => {
    expect(fillPeople('Dear {parent}, {name} in {class}. {teacher}', people)).toBe('Dear Parent of Omar, Omar in 7A. Mr Hossam');
  });
});
