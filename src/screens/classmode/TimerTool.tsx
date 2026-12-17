import { useState } from 'react';
import { TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import { mmss } from './state';
import type { ToolProps } from './types';

const PRESETS = [1, 3, 5, 10];

/** Big countdown with presets (1 / 3 / 5 / 10 min), a custom time and an end sound. */
export function TimerTool({ timer, projector }: ToolProps) {
  const { t } = useT();
  const [min, setMin] = useState('2');
  const [sec, setSec] = useState('30');
  const frac = timer.total ? timer.left / timer.total : 0;
  const R = 46;
  const C = 2 * Math.PI * R;
  const low = timer.running && timer.left <= 10;

  return (
    <div className="flex flex-col items-center">
      {!projector && <div className="w-full"><TipCard id="cm-timer" title={t('tips.cmTimer.title')}>{t('tips.cmTimer.body')}</TipCard></div>}

      <div className={`relative ${projector ? 'h-[min(62vh,80vw)] w-[min(62vh,80vw)]' : 'h-72 w-72'} ${timer.finished ? 'motion-safe:animate-pulse' : ''}`}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={R} fill="none" strokeWidth="6" className="stroke-slate-200 dark:stroke-slate-800" />
          <circle cx="50" cy="50" r={R} fill="none" strokeWidth="6" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - frac)}
            className={`transition-[stroke-dashoffset] duration-300 ${timer.finished ? 'stroke-rose-500' : low ? 'stroke-amber-500' : 'stroke-brand-500'}`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center" role="timer" aria-live="polite">
          <span className={`font-bold tabular-nums ${timer.finished ? 'text-rose-600 dark:text-rose-400' : ''}`}
            style={{ fontSize: projector ? 'min(16vh, 20vw)' : '4.5rem' }}>
            {timer.finished ? t('cm.timeUp') : mmss(timer.left)}
          </span>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button className={`btn-primary ${projector ? 'h-16 px-8 text-2xl' : 'h-14 px-6 text-lg'}`} onClick={timer.toggle}>
          <Icon name={timer.running ? 'pause' : 'play'} className="h-6 w-6" />{timer.running ? t('cm.pause') : t('cm.start')}
        </button>
        <button className={`btn-soft ${projector ? 'h-16 text-xl' : 'h-14'}`} onClick={timer.reset}><Icon name="refresh" className="h-5 w-5" />{t('cm.reset')}</button>
        <button className={`btn-soft ${projector ? 'h-16 text-xl' : 'h-14'}`} onClick={() => timer.add(30)}>+30s</button>
      </div>

      {/* The teacher's usual routine: model question 1, then ~3 minutes of independent work. */}
      <button className="btn-tint mt-5 h-16 w-full max-w-md text-xl" onClick={() => timer.start(180)}>
        <Icon name="timer" className="h-6 w-6" />{t('cm.threeMin')}
      </button>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {PRESETS.map((m) => <button key={m} className="chip-off !min-h-[44px] !px-5 text-base" onClick={() => timer.start(m * 60)}>{t('cm.minN', { n: m })}</button>)}
      </div>

      {!projector && (
        <form className="mt-4 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const s = (parseInt(min) || 0) * 60 + (parseInt(sec) || 0); if (s > 0) timer.start(Math.min(s, 99 * 60)); }}>
          <span className="text-sm text-slate-500">{t('cm.custom')}</span>
          <input className="input !w-16 text-center" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label={t('cm.minutes')} />
          <span className="font-bold">:</span>
          <input className="input !w-16 text-center" inputMode="numeric" value={sec} onChange={(e) => setSec(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label={t('cm.seconds')} />
          <button className="btn-soft" type="submit">{t('cm.start')}</button>
        </form>
      )}
    </div>
  );
}
