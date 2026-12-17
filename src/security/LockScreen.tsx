import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import type { SecuritySettings } from '../db/settings';
import { useT } from '../i18n/useT';
import { verifyPin } from './crypto';
import { verifyPasskey } from './passkey';
import { eraseAllData } from '../io/backup';
import { Sheet } from '../components/ui';

/** Number pad with PIN dots. Calls onComplete when `length` digits are entered. */
export function PinPad({ length, onComplete, error, faceId }: { length: number; onComplete: (pin: string) => void; error?: boolean; faceId?: ReactNode }) {
  const [pin, setPin] = useState('');
  useEffect(() => { if (error) setPin(''); }, [error]);
  const press = (d: string) => {
    if (pin.length >= length) return;
    const next = pin + d;
    setPin(next);
    if (next.length === length) setTimeout(() => { onComplete(next); setPin(''); }, 120);
  };
  // Hardware keyboard support (iPad keyboards, desktop testing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const key = 'flex h-[72px] w-[72px] items-center justify-center rounded-full text-3xl font-light transition active:scale-95';
  return (
    <div dir="ltr" className="flex flex-col items-center">
      <div className={`mb-8 flex gap-4 ${error ? 'animate-[shake_0.3s]' : ''}`} aria-label={`${pin.length} of ${length}`}>
        {Array.from({ length }, (_, i) => (
          <span key={i} className={`h-4 w-4 rounded-full border-2 ${error ? 'border-rose-500' : 'border-slate-500 dark:border-slate-300'} ${i < pin.length ? (error ? 'bg-rose-500' : 'bg-slate-700 dark:bg-white') : ''}`} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" className={`${key} bg-slate-200/80 dark:bg-slate-800`} onClick={() => press(d)}>{d}</button>
        ))}
        <div className="flex items-center justify-center">{faceId}</div>
        <button type="button" className={`${key} bg-slate-200/80 dark:bg-slate-800`} onClick={() => press('0')}>0</button>
        <button type="button" className={`${key} text-base`} onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete">⌫</button>
      </div>
    </div>
  );
}

let lockNow: (() => void) | null = null;
/** Lock the app immediately (from Settings → Lock now). */
export const lockApp = () => lockNow?.();

/**
 * Shows the lock screen instead of the app while locked.
 * Locks on launch and after the app has been in the background for the chosen time.
 */
export function LockGate({ children }: { children: ReactNode }) {
  // undefined = still loading (show nothing, so the app never flashes before the lock appears)
  const security = useLiveQuery(() => db.settings.get('security').then((r) => (r?.value as SecuritySettings | null) ?? null), []);
  const [locked, setLocked] = useState(true);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => { lockNow = () => setLocked(true); return () => { lockNow = null; }; }, []);
  useEffect(() => { if (security === null) setLocked(false); }, [security]);

  useEffect(() => {
    if (!security) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (hiddenAt.current !== null && Date.now() - hiddenAt.current >= security.autoLockMin * 60_000) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [security]);

  if (security === undefined) return null;
  if (security && locked) return <LockScreen security={security} onUnlock={() => setLocked(false)} />;
  return <>{children}</>;
}

const MAX_TRIES = 5;
const COOLDOWN_MS = 30_000;

function LockScreen({ security, onUnlock }: { security: SecuritySettings; onUnlock: () => void }) {
  const { t } = useT();
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [forgot, setForgot] = useState(false);
  const [erase, setErase] = useState('');

  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [waitUntil]);
  const waiting = waitUntil > now;

  const check = useCallback(async (pin: string) => {
    if (waitUntil > Date.now()) return;
    if (await verifyPin(pin, security.pin)) { onUnlock(); return; }
    setError(true);
    setTimeout(() => setError(false), 400);
    const n = tries + 1;
    setTries(n);
    if (n >= MAX_TRIES) { setWaitUntil(Date.now() + COOLDOWN_MS); setNow(Date.now()); setTries(0); }
  }, [security.pin, tries, waitUntil, onUnlock]);

  const faceId = async () => { if (security.passkeyId && (await verifyPasskey(security.passkeyId))) onUnlock(); };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-50 px-6 pb-safe-b pt-safe-t dark:bg-slate-950">
      <img src="icons/icon-192.png" alt="" className="mb-4 h-16 w-16 rounded-2xl" />
      <h1 className="mb-1 text-xl font-semibold">TeachDesk</h1>
      <p className="mb-8 text-sm text-slate-500">
        {waiting ? t('lock.wait', { n: Math.ceil((waitUntil - now) / 1000) }) : tries > 0 ? t('lock.wrong', { n: MAX_TRIES - tries }) : t('lock.enter')}
      </p>
      <div className={waiting ? 'pointer-events-none opacity-40' : ''}>
        <PinPad length={security.pinLength} onComplete={check} error={error}
          faceId={security.passkeyId ? (
            <button type="button" onClick={faceId} className="flex h-[72px] w-[72px] flex-col items-center justify-center rounded-full text-xs text-brand-700 dark:text-brand-500" aria-label={t('lock.faceId')}>
              <span className="text-3xl">☺</span>{t('lock.faceIdShort')}
            </button>
          ) : null} />
      </div>
      <button className="mt-8 text-sm text-slate-500 underline" onClick={() => setForgot(true)}>{t('lock.forgot')}</button>

      <Sheet open={forgot} onClose={() => setForgot(false)} title={t('lock.forgot')}>
        <p className="mb-3 text-sm">{t('lock.forgotHelp')}</p>
        <label className="label">{t('lock.typeErase')}</label>
        <input className="input mb-3" dir="ltr" value={erase} onChange={(e) => setErase(e.target.value)} placeholder="ERASE" autoCapitalize="characters" />
        <button className="btn-danger w-full" disabled={erase.trim().toUpperCase() !== 'ERASE'}
          onClick={async () => { await eraseAllData(); location.reload(); }}>{t('lock.eraseAll')}</button>
      </Sheet>
    </div>
  );
}
