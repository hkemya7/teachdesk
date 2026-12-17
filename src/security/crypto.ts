// Small WebCrypto helpers. Everything runs on the device; nothing is sent anywhere.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function pbkdf2Key(secret: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  return { base, params: { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' } as Pbkdf2Params };
}

// ── PIN ──
// The PIN itself is never stored, only a slow salted hash of it.

export interface PinHash { hash: string; salt: string; iterations: number }

export async function hashPin(pin: string, salt = randomBytes(16), iterations = 210_000): Promise<PinHash> {
  const { base, params } = await pbkdf2Key(pin, salt, iterations);
  const bits = await crypto.subtle.deriveBits(params, base, 256);
  return { hash: toB64(bits), salt: toB64(salt), iterations };
}

export async function verifyPin(pin: string, stored: PinHash): Promise<boolean> {
  const check = await hashPin(pin, fromB64(stored.salt), stored.iterations);
  // Constant-time-ish compare.
  let diff = check.hash.length ^ stored.hash.length;
  for (let i = 0; i < Math.min(check.hash.length, stored.hash.length); i++) diff |= check.hash.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  return diff === 0;
}

// ── Password-protected backups (AES-GCM, key from PBKDF2) ──

export interface Encrypted { salt: string; iv: string; iterations: number; cipher: string }

async function aesKey(password: string, salt: Uint8Array, iterations: number) {
  const { base, params } = await pbkdf2Key(password, salt, iterations);
  return crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(text: string, password: string): Promise<Encrypted> {
  const salt = randomBytes(16), iv = randomBytes(12), iterations = 210_000;
  const key = await aesKey(password, salt, iterations);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { salt: toB64(salt), iv: toB64(iv), iterations, cipher: toB64(cipher) };
}

/** Throws if the password is wrong (AES-GCM authentication fails). */
export async function decryptText(e: Encrypted, password: string): Promise<string> {
  const key = await aesKey(password, fromB64(e.salt), e.iterations);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(e.iv) }, key, fromB64(e.cipher));
  return dec.decode(plain);
}
