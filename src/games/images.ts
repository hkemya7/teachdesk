// Pictures for words: shrunk on the device before saving, so backups stay small.
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';

export const IMAGE_MAX = 800;

/** Shrink a photo so its longest side is at most 800 px and save it as JPEG. Returns the media id. */
export async function saveImage(file: Blob): Promise<number> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.82));
  return db.media.add({ blob, mime: 'image/jpeg', width, height, createdAt: new Date().toISOString() });
}

/** An object URL for a stored picture (revoked automatically). */
export function useMediaUrl(id?: number): string | undefined {
  const item = useLiveQuery(() => (id === undefined ? undefined : db.media.get(id)), [id]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!item) { setUrl(undefined); return; }
    const u = URL.createObjectURL(item.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  return url;
}
