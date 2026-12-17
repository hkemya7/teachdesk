// Full backup to ONE file (all tables, including audio clips) and restore from it.
// The file is JSON; with a password it is encrypted with AES-GCM.
import { db } from '../db/schema';
import { setSetting } from '../db/settings';
import { decryptText, encryptText, fromB64, toB64, type Encrypted } from '../security/crypto';

const APP = 'TeachDesk';
const FORMAT = 1;
/** Settings that belong to this device only and are never copied by a backup/restore. */
const DEVICE_ONLY_SETTINGS = new Set(['security', 'lastBackupAt', 'demo', 'aiKey']); // the AI key never leaves the device

interface PlainBackup { app: string; format: number; schema: number; exportedAt: string; tables: Record<string, unknown[]> }
interface EncryptedBackup { app: string; format: number; encrypted: true; exportedAt: string; payload: Encrypted }
type BackupFile = PlainBackup | EncryptedBackup;

// Blobs (audio clips) can't go into JSON directly, so they are stored as base64.
export async function packValue(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return { __blob: toB64(await v.arrayBuffer()), type: v.type };
  if (Array.isArray(v)) return Promise.all(v.map(packValue));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = await packValue(x);
    return out;
  }
  return v;
}
export function unpackValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unpackValue);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.__blob === 'string') return new Blob([fromB64(o.__blob)], { type: String(o.type ?? '') });
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) out[k] = unpackValue(x);
    return out;
  }
  return v;
}

/** Create the backup file. Pass a password to encrypt it. */
export async function createBackup(password?: string): Promise<{ blob: Blob; filename: string }> {
  const tables: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    let rows = await table.toArray();
    if (table.name === 'settings') rows = rows.filter((r) => !DEVICE_ONLY_SETTINGS.has((r as { key: string }).key));
    tables[table.name] = (await packValue(rows)) as unknown[];
  }
  const exportedAt = new Date().toISOString();
  const plain: PlainBackup = { app: APP, format: FORMAT, schema: db.verno, exportedAt, tables };
  const file: BackupFile = password
    ? { app: APP, format: FORMAT, encrypted: true, exportedAt, payload: await encryptText(JSON.stringify(plain), password) }
    : plain;
  await setSetting('lastBackupAt', exportedAt);
  const stamp = exportedAt.slice(0, 10);
  return { blob: new Blob([JSON.stringify(file)], { type: 'application/json' }), filename: `TeachDesk-backup-${stamp}${password ? '-locked' : ''}.json` };
}

export interface BackupPreview { exportedAt: string; counts: Record<string, number>; data: PlainBackup }

export class NeedsPassword extends Error {}
export class WrongPassword extends Error {}
export class NotABackup extends Error {}

/** Read a backup file. Throws NeedsPassword / WrongPassword / NotABackup. */
export async function readBackup(file: File, password?: string): Promise<BackupPreview> {
  let parsed: BackupFile;
  try { parsed = JSON.parse(await file.text()); } catch { throw new NotABackup(); }
  if (!parsed || parsed.app !== APP) throw new NotABackup();
  let plain: PlainBackup;
  if ('encrypted' in parsed && parsed.encrypted) {
    if (!password) throw new NeedsPassword();
    try { plain = JSON.parse(await decryptText(parsed.payload, password)); } catch { throw new WrongPassword(); }
  } else plain = parsed as PlainBackup;
  if (!plain.tables) throw new NotABackup();
  const counts = Object.fromEntries(Object.entries(plain.tables).map(([k, v]) => [k, v.length]));
  return { exportedAt: plain.exportedAt, counts, data: plain };
}

/** Replace ALL data on this device with the backup (this device's lock settings are kept). */
export async function restoreBackup(preview: BackupPreview) {
  const keep = await db.settings.where('key').anyOf([...DEVICE_ONLY_SETTINGS]).toArray();
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
    for (const table of db.tables) {
      const rows = preview.data.tables[table.name];
      if (!rows?.length) continue;
      const clean = (unpackValue(rows) as Record<string, unknown>[])
        .filter((r) => table.name !== 'settings' || !DEVICE_ONLY_SETTINGS.has(String(r.key)));
      await table.bulkAdd(clean);
    }
    await db.settings.bulkPut(keep.filter((k) => k.key !== 'demo'));
  });
}

/** Delete everything on this device (used for "Forgot PIN" and starting fresh). */
export async function eraseAllData() {
  await db.delete();
}
