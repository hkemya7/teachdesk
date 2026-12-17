// Upgrading from v0.6.0 (database version 2) must keep every record, and backups must round-trip.
import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';

// The v0.6.0 database layout (versions 1 and 2), copied so this test does not depend on today's schema.
async function createV2Database() {
  const old = new Dexie('teachdesk');
  old.version(1).stores({
    settings: 'key', terms: '++id, academicYear, quarter', skills: '++id, &name, order', strategies: '++id, skillId, builtIn',
    classes: '++id, name, academicYear', students: '++id, classId, schoolId, name', todos: '++id, dueDate, done, priority, classId, studentId',
    notes: '++id, studentId, classId, date, kind', incidents: '++id, date, status, classId, *studentIds', tests: '++id, classId, date, termId',
    questions: '++id, testId, skillId, order', marks: '[testId+studentId+questionId], testId, studentId', rubrics: '++id, name',
    rubricScores: '++id, rubricId, studentId, classId, date, termId', commentBank: '++id, scope, lang', exitTickets: '++id, classId, date, skillId, termId',
    interventions: '++id, status, reviewDate, skillId, classId, *studentIds', checkIns: '++id, interventionId, date',
    attendance: '[classId+date+studentId], classId, date, studentId', pickerState: 'classId', templates: '++id, kind, lang',
    reportComments: '++id, studentId, termKey, classId', audioClips: '++id, [ownerType+ownerId], createdAt',
  });
  old.version(2).stores({ gradeItems: '++id, classId, [classId+quarter]', grades: '[itemId+studentId], itemId, studentId', tracker: '[classId+studentId], classId' });
  await old.open();
  const classId = Number(await old.table('classes').add({ name: '6B', subject: 'English', academicYear: '2026-2027' }));
  await old.table('students').bulkAdd([
    { classId, schoolId: '1', name: 'Ali', studentCode: 'S-6B-01' },
    { classId, schoolId: '2', name: 'Sara', studentCode: 'S-6B-02' },
  ]);
  await old.table('notes').add({ studentId: 1, classId, date: '2026-10-01', kind: 'behavior', tone: 'positive', text: 'Participated', tags: [] });
  await old.table('pickerState').put({ classId, remainingIds: [2] });
  await old.table('settings').put({ key: 'teacherName', value: 'Ms Test' });
  old.close();
  return classId;
}

describe('database upgrade and backups', () => {
  it('upgrades v0.6.0 data to the current version without losing anything', async () => {
    const classId = await createV2Database();
    const { db } = await import('./schema');
    await db.open();
    expect(db.verno).toBe(4);
    expect(await db.classes.count()).toBe(1);
    expect(await db.students.count()).toBe(2);
    expect(await db.notes.count()).toBe(1);
    expect((await db.pickerState.get(classId))?.remainingIds).toEqual([2]);
    // New tables work.
    await db.responses.add({ classId, studentId: 1, date: '2026-10-23', at: '2026-10-23T08:00:00Z', score: 1, source: 'picker' });
    await db.groupSets.add({ classId, name: 'G', kind: 'random', groups: [[1], [2]], createdAt: '' });
    await db.seating.put({ classId, cols: 2, rows: 1, desks: [{ studentId: 1, col: 0, row: 0 }] });
    await db.classMode.put({ classId, teams: [], focus: false, sound: true });
    expect(await db.responses.where('studentId').equals(1).count()).toBe(1);
    const setId = await db.wordSets.add({ name: 'Unit 1', classIds: [classId], createdAt: '', updatedAt: '' });
    await db.words.add({ setId, order: 0, word: 'brave', definition: 'not afraid' });
    await db.media.add({ blob: new Blob(['x'], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 1, height: 1, createdAt: '' });
    expect(await db.wordSets.where('classIds').equals(classId).count()).toBe(1);
  });

  it('backs up and restores every table, including the new ones', async () => {
    const { db } = await import('./schema');
    const { createBackup, readBackup, restoreBackup } = await import('../io/backup');
    const { blob, filename } = await createBackup();
    expect(filename).toMatch(/TeachDesk-backup/);
    const file = new File([await blob.text()], filename);
    const preview = await readBackup(file);
    expect(preview.counts.responses).toBe(1);
    expect(preview.counts.seating).toBe(1);
    expect(preview.counts.words).toBe(1);
    expect(preview.counts.media).toBe(1);

    await db.responses.clear();
    await db.students.clear();
    await restoreBackup(preview);
    expect(await db.students.count()).toBe(2);
    expect(await db.responses.count()).toBe(1);
    expect(await db.groupSets.count()).toBe(1);
    expect((await db.seating.toArray())[0].desks).toHaveLength(1);
    // Pictures survive the round trip as real Blobs.
    const m = (await db.media.toArray())[0];
    expect(m.blob).toBeInstanceOf(Blob);
    expect(await m.blob.text()).toBe('x');
  });

  it('restores an old (v0.6.0) backup that has none of the new tables', async () => {
    const { db } = await import('./schema');
    const { readBackup, restoreBackup } = await import('../io/backup');
    const oldFile = {
      app: 'TeachDesk', format: 1, schema: 2, exportedAt: '2026-10-01T00:00:00Z',
      tables: { classes: [{ id: 1, name: '7A', subject: 'English', academicYear: '2026-2027' }], students: [{ id: 5, classId: 1, schoolId: '9', name: 'Omar', studentCode: 'S-7A-01' }] },
    };
    const preview = await readBackup(new File([JSON.stringify(oldFile)], 'old.json'));
    await restoreBackup(preview);
    expect((await db.classes.toArray()).map((c) => c.name)).toEqual(['7A']);
    expect(await db.students.count()).toBe(1);
    expect(await db.responses.count()).toBe(0); // new tables simply start empty
  });

  it('deleting a class removes its Class Mode records', async () => {
    const { db } = await import('./schema');
    const { deleteClass } = await import('./repo');
    await db.responses.add({ classId: 1, studentId: 5, date: '2026-10-23', at: '', score: 0, source: 'picker' });
    await db.seating.put({ classId: 1, cols: 1, rows: 1, desks: [{ studentId: 5, col: 0, row: 0 }] });
    await db.classMode.put({ classId: 1, teams: [], focus: false, sound: true });
    await deleteClass(1);
    expect(await db.responses.count()).toBe(0);
    expect(await db.seating.count()).toBe(0);
    expect(await db.classMode.count()).toBe(0);
  });
});
