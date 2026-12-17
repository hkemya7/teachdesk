import { useEffect, useState } from 'react';
import { Sheet, toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { useT } from '../i18n/useT';

type Nav = Navigator & { canShare?: (d: ShareData) => boolean };

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Phones and tablets get the share sheet (Save to Files, AirDrop, WhatsApp…).
 * Computers get a normal download: Windows' share panel refuses or hides Excel files.
 * (iPadOS reports itself as a Mac, so a Mac with a touch screen counts as a tablet.)
 */
export function isMobileDevice() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

type SavePicker = (opts: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) =>
  Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>;

/**
 * Computers (Edge/Chrome): open a normal "Save as" window and write the file directly.
 * This avoids download managers (e.g. IDM) that intercept and drop downloads made by web apps.
 * Returns null when the browser has no Save-as window, so the caller falls back to a download.
 */
async function trySaveAs(blob: Blob, filename: string): Promise<'saved' | 'cancelled' | 'blocked' | null> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) return null;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const mime = blob.type || 'application/octet-stream';
  try {
    const handle = await picker({ suggestedName: filename, types: [{ description: ext.toUpperCase() || 'File', accept: { [mime]: [`.${ext}`] } }] });
    const out = await handle.createWritable();
    await out.write(blob);
    await out.close();
    return 'saved';
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === 'AbortError') return 'cancelled';
    if (name === 'SecurityError' || name === 'NotAllowedError') return 'blocked'; // needs a fresh click
    return null;
  }
}

/** 'shared' | 'saved' | 'cancelled' | 'blocked' (needs a fresh tap) | 'downloaded' */
async function tryShare(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Nav;
  if (!isMobileDevice()) {
    const saved = await trySaveAs(blob, filename);
    if (saved) return saved;
  }
  if (isMobileDevice() && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      const name = (e as DOMException).name;
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError') return 'blocked';
    }
  }
  download(blob, filename);
  return 'downloaded';
}

let offer: ((f: { blob: Blob; filename: string }) => void) | null = null;

/**
 * Save or share a file.
 * - iPhone/iPad: the share sheet (Save to Files, AirDrop, Mail…).
 * - Computers: a "Save as" window (or a normal download in browsers without one).
 * Both need a recent tap/click, so if preparing the file took too long we show a
 * "File ready" sheet with a button for one more tap.
 */
export async function shareOrDownload(blob: Blob, filename: string) {
  const result = await tryShare(blob, filename);
  if (result === 'blocked') offer?.({ blob, filename });
  else if (result === 'saved') toast(document.documentElement.lang === 'ar' ? `تم الحفظ: ${filename}` : `Saved: ${filename}`);
}

/** Mounted once in App. */
export function ShareHost() {
  const { lang } = useT();
  const [file, setFile] = useState<{ blob: Blob; filename: string } | null>(null);
  useEffect(() => { offer = setFile; return () => { offer = null; }; }, []);
  return (
    <Sheet open={!!file} onClose={() => setFile(null)} title={lang === 'ar' ? 'الملف جاهز' : 'File ready'}>
      <p className="mb-4 break-all text-sm text-slate-500" dir="auto">{file?.filename}</p>
      <button className="btn-primary w-full" onClick={async () => { if (file) { await tryShare(file.blob, file.filename); setFile(null); } }}>
        <Icon name="upload" className="h-5 w-5" />{lang === 'ar' ? 'مشاركة / حفظ' : 'Share / Save'}
      </button>
    </Sheet>
  );
}
