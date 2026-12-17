import { useEffect, useState } from 'react';
import { Header, Page, Segmented, Sheet, toast } from '../../components/ui';
import { useT } from '../../i18n/useT';
import { setSetting, useSettings, type SecuritySettings } from '../../db/settings';
import { hashPin, verifyPin } from '../../security/crypto';
import { passkeyAvailable, registerPasskey } from '../../security/passkey';
import { PinPad, lockApp } from '../../security/LockScreen';

type Flow = null | 'set' | 'change' | 'off' | 'faceid';

/** Settings → App lock: PIN, Face ID, auto-lock. */
export function SecurityScreen() {
  const { t } = useT();
  const { security } = useSettings();
  const [flow, setFlow] = useState<Flow>(null);
  const [canFace, setCanFace] = useState(false);
  useEffect(() => { passkeyAvailable().then(setCanFace); }, []);

  const update = (patch: Partial<SecuritySettings>) => security && setSetting('security', { ...security, ...patch });

  return (
    <>
      <Header back="/settings" title={t('lock.title')} />
      <Page>
        <p className="mb-4 text-sm text-slate-500">{t('lock.help')}</p>
        {!security ? (
          <button className="btn-primary w-full" onClick={() => setFlow('set')}>{t('lock.setPin')}</button>
        ) : (
          <div className="space-y-4">
            <div className="card flex items-center justify-between">
              <span className="font-medium">{t('lock.on', { n: security.pinLength })}</span>
              <button className="btn-soft" onClick={() => lockApp()}>{t('lock.lockNow')}</button>
            </div>

            <div className="card">
              <div className="mb-2 font-medium">{t('lock.faceId')}</div>
              {canFace ? (
                security.passkeyId
                  ? <button className="btn-soft w-full" onClick={() => update({ passkeyId: undefined })}>{t('lock.faceIdOff')}</button>
                  : <button className="btn-soft w-full" onClick={() => setFlow('faceid')}>{t('lock.faceIdOn')}</button>
              ) : <p className="text-sm text-slate-500">{t('lock.faceIdNA')}</p>}
              <p className="mt-2 text-xs text-slate-500">{t('lock.faceIdNote')}</p>
            </div>

            <div className="card">
              <div className="mb-2 font-medium">{t('lock.autoLock')}</div>
              <Segmented<string> value={String(security.autoLockMin)} onChange={(v) => update({ autoLockMin: Number(v) as SecuritySettings['autoLockMin'] })}
                options={[{ value: '0', label: t('lock.immediately') }, { value: '1', label: '1 min' }, { value: '5', label: '5 min' }, { value: '15', label: '15 min' }]} />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button className="btn-soft" onClick={() => setFlow('change')}>{t('lock.changePin')}</button>
              <button className="btn-soft text-rose-600" onClick={() => setFlow('off')}>{t('lock.turnOff')}</button>
            </div>
          </div>
        )}
      </Page>
      {flow && <PinFlow flow={flow} security={security} onDone={() => setFlow(null)} />}
    </>
  );
}

/**
 * Step-by-step PIN sheet:
 *  set:    new → confirm
 *  change: current → new → confirm
 *  off:    current
 *  faceid: current → Face ID prompt
 */
function PinFlow({ flow, security: securityAtOpen, onDone }: { flow: Exclude<Flow, null>; security: SecuritySettings | null; onDone: () => void }) {
  const { t } = useT();
  // Keep the settings as they were when the sheet opened: saving changes them while the sheet is still on screen.
  const [security] = useState(securityAtOpen);
  const needsCurrent = flow !== 'set';
  const [step, setStep] = useState<'current' | 'new' | 'confirm'>(needsCurrent ? 'current' : 'new');
  const [length, setLength] = useState(4);
  const [first, setFirst] = useState('');
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState('');
  const [faceReady, setFaceReady] = useState(false);
  const fail =(m: string) => { setError(true); setMsg(m); setTimeout(() => setError(false), 400); };

  const onPin = async (pin: string) => {
    if (step === 'current') {
      if (!security || !(await verifyPin(pin, security.pin))) return fail(t('lock.wrongShort'));
      if (flow === 'off') { await setSetting('security', null); toast(t('lock.offDone')); return onDone(); }
      // iOS only shows Face ID right after a tap, so ask for one more tap on a button.
      if (flow === 'faceid') { setFaceReady(true); return; }
      setStep('new'); setMsg('');
      return;
    }
    if (step === 'new') { setFirst(pin); setStep('confirm'); setMsg(''); return; }
    if (pin !== first) { setStep('new'); setFirst(''); return fail(t('lock.mismatch')); }
    const hash = await hashPin(pin);
    await setSetting('security', { pin: hash, pinLength: pin.length, passkeyId: security?.passkeyId, autoLockMin: security?.autoLockMin ?? 1 });
    toast(t('lock.saved'));
    onDone();
  };

  const title = step === 'current' ? t('lock.current') : step === 'new' ? t('lock.newPin') : t('lock.confirmPin');
  if (faceReady && security) {
    return (
      <Sheet open onClose={onDone} title={t('lock.faceId')}>
        <button className="btn-primary w-full" onClick={async () => {
          try { await setSetting('security', { ...security, passkeyId: await registerPasskey() }); toast(t('lock.faceIdDone')); }
          catch { toast(t('lock.faceIdFail')); }
          onDone();
        }}>{t('lock.faceIdOn')}</button>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onDone} title={title}>
      {step === 'new' && (
        <div className="mx-auto mb-6 max-w-xs">
          <Segmented<string> value={String(length)} onChange={(v) => setLength(Number(v))} options={[4, 5, 6].map((n) => ({ value: String(n), label: t('lock.digits', { n }) }))} />
        </div>
      )}
      {msg && <p className="mb-3 text-center text-sm text-rose-600">{msg}</p>}
      <div className="pb-4">
        <PinPad key={`${step}-${length}`} length={step === 'current' ? security!.pinLength : step === 'confirm' ? first.length : length} onComplete={onPin} error={error} />
      </div>
    </Sheet>
  );
}
