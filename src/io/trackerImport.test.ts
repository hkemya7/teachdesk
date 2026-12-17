import { describe, expect, it } from 'vitest';
import { mergeList, sameItem, splitChoices } from './trackerImport';

const reasons = ['Lack of discipline', 'Distracted easily', 'Needs improvement in punctuation, capitalization, and sentence construction'];

describe('Tracker 70% import', () => {
  it('splits a cell into its choices, keeping items that contain commas', () => {
    expect(splitChoices('Distracted easily, Needs improvement in punctuation, capitalization, and sentence construction.', reasons))
      .toEqual(['Distracted easily', 'Needs improvement in punctuation, capitalization, and sentence construction']);
  });
  it('keeps unknown text as its own choice', () => {
    expect(splitChoices('Lack of discipline, sleeps in class', reasons)).toEqual(['Lack of discipline', 'sleeps in class']);
  });
  it("uses the app's spelling for the same item", () => {
    expect(splitChoices('playful, Engage them in hetrogenous groups or pairs', ['playful', 'Engage them in hetrogenous groups or pairs'], ['Playful', 'Engage them in heterogeneous groups or pairs']))
      .toEqual(['Playful', 'Engage them in heterogeneous groups or pairs']);
  });
  it('spots near-duplicates but keeps different short words apart', () => {
    expect(sameItem('Engage them in hetrogenous groups or pairs', 'Engage them in heterogeneous groups or pairs')).toBe(true);
    expect(sameItem('consistly joining the remedial', 'Consistently joining the remedial')).toBe(true);
    expect(sameItem('Below level', 'Above level')).toBe(false);
    expect(mergeList(['Playful', 'Developing'], ['playful', 'New case'])).toEqual(['Playful', 'Developing', 'New case']);
  });
});
