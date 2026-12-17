import { useEffect, useState } from 'react';
import type { ResponseScore } from '../../db/types';
import { useSettings } from '../../db/settings';
import { tagLabel } from '../../db/notes';
import { Segmented, TipCard } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import type { PickCard, Picker } from './usePicker';
import type { ToolProps } from './types';

type Mode = 'one' | 'many' | 'team';

export const RESULTS: { score: ResponseScore; key: string; symbol: string; label: 'cm.correct' | 'cm.partly' | 'cm.incorrect' | 'cm.pass'; color: string }[] = [
  { score: 1, key: '1', symbol: '✓', label: 'cm.correct', color: 'bg-emerald-600 text-white hover:bg-emerald-700' },
  { score: 0.5, key: '2', symbol: '½', label: 'cm.partly', color: 'bg-amber-500 text-white hover:bg-amber-600' },
  { score: 0, key: '3', symbol: '✗', label: 'cm.incorrect', color: 'bg-rose-600 text-white hover:bg-rose-700' },
  { score: null, key: 'P', symbol: '⏭', label: 'cm.pass', color: 'bg-slate-500 text-white hover:bg-slate-600' },
];

/** Name picker: pick one, several or a team; then record how the answer went. */
export function PickerTool(p: ToolProps & { mode: Mode; setMode: (m: Mode) => void; count: number; setCount: (n: number) => void }) {
  const { t } = useT();
  const { picker, projector, mode, count } = p;
  const activeSet = p.groupSets.find((g) => g.id === p.state.activeGroupSetId);
  const controls = useFadingControls(projector, picker.cards);

  const doPick = () => (mode === 'team' && activeSet ? picker.pickTeam(activeSet.groups) : picker.pick(mode === 'many' ? count : 1));

  return (
    <div className="flex flex-col items-center" onPointerDown={controls.show}>
      {!projector && <div className="w-full"><TipCard id="cm-picker" title={t('tips.cmPicker.title')}>{t('tips.cmPicker.body')}</TipCard></div>}

      <div className={`mb-4 w-full max-w-md transition-opacity duration-500 ${controls.visible ? '' : 'pointer-events-none opacity-0'}`}>
        <Segmented<Mode> value={mode} onChange={p.setMode} options={[
          { value: 'one', label: t('cm.pickOne') },
          { value: 'many', label: t('cm.pickMany') },
          ...(activeSet ? [{ value: 'team' as Mode, label: t('cm.pickTeam') }] : []),
        ]} />
        {mode === 'many' && (
          <div className="mt-2 flex items-center justify-center gap-3">
            <button className="btn-soft h-11 w-11 !px-0" onClick={() => p.setCount(Math.max(2, count - 1))} aria-label="−">−</button>
            <span className="min-w-[90px] text-center font-semibold">{t('cm.studentsN', { n: count })}</span>
            <button className="btn-soft h-11 w-11 !px-0" onClick={() => p.setCount(Math.min(8, count + 1))} aria-label="+">+</button>
          </div>
        )}
      </div>

      {/* Stage */}
      {picker.team && !picker.spinning && (
        <div className="mb-3 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{t('cm.team')}</p>
          <p className={`font-bold ${projector ? 'text-5xl' : 'text-3xl'}`}>{t('cm.groupN', { n: picker.team.index + 1 })}</p>
          <p className={`auto-dir mt-1 text-slate-500 ${projector ? 'text-2xl' : 'text-sm'}`}>{picker.team.members.map(p.nameOf).join(' · ')}</p>
        </div>
      )}
      <Stage p={p} controlsVisible={controls.visible} />

      <button className={`btn-primary mt-6 w-full max-w-md ${projector ? 'h-20 text-3xl' : 'h-16 text-xl'}`} onClick={doPick}
        disabled={picker.spinning || !picker.total || (mode === 'team' && !activeSet)}>
        <Icon name="star" className="h-7 w-7" />{picker.cards.length ? t('cm.pickAgain') : t('picker.pick')}
        {!projector && <kbd className="ms-2 rounded-md bg-white/20 px-1.5 text-xs font-medium">Space</kbd>}
      </button>

      <p className={`mt-3 text-slate-500 ${projector ? 'text-lg' : 'text-sm'}`}>{t('picker.progress', { n: picker.pickedCount, m: picker.total })}</p>
      <button className={`btn-soft mt-3 transition-opacity ${controls.visible ? '' : 'pointer-events-none opacity-0'}`} onClick={picker.newRound}>
        <Icon name="refresh" className="h-5 w-5" />{t('picker.reset')}
      </button>
    </div>
  );
}

/** The picked name(s), big. Shows random names while shuffling. */
function Stage({ p, controlsVisible }: { p: ToolProps & { mode: Mode }; controlsVisible: boolean }) {
  const { t } = useT();
  const { picker, projector } = p;
  const names = picker.shuffle ?? picker.cards.map((c) => p.nameOf(c.studentId));
  const big = names.length <= 1;
  if (!names.length) {
    return (
      <div className={`card flex w-full max-w-2xl items-center justify-center ${projector ? 'min-h-[38vh]' : 'min-h-[180px]'}`}>
        <span className="text-6xl font-bold text-slate-300 dark:text-slate-700">?</span>
      </div>
    );
  }
  return (
    <div className={`grid w-full grid-cols-1 gap-3 ${big ? 'max-w-2xl' : 'max-w-4xl sm:grid-cols-2'}`}>
      {names.map((name, i) => {
        const card = picker.shuffle ? undefined : picker.cards[i];
        return (
          <div key={i} className={`card flex min-w-0 flex-col items-center justify-center gap-4 text-center ${big ? (projector ? 'min-h-[38vh]' : 'min-h-[180px]') : 'min-h-[120px]'} ${card ? 'ring-2 ring-brand-500 motion-safe:animate-pop' : ''}`}>
            <span className={`auto-dir px-2 font-bold leading-tight ${picker.shuffle ? 'opacity-50' : ''}`}
              style={{ fontSize: big ? (projector ? 'clamp(2.5rem, 7vw, 6.5rem)' : 'clamp(2rem, 7vw, 3rem)') : (projector ? 'clamp(1.75rem, 3.5vw, 3rem)' : '1.4rem') }}>
              {name}
            </span>
            {card && <ResultControls p={p} card={card} index={i} visible={controlsVisible} active={i === picker.activeIndex} />}
          </div>
        );
      })}
      {picker.cards.length > 1 && !projector && <p className="col-span-full text-center text-xs text-slate-500">{t('cm.keysHint')}</p>}
    </div>
  );
}

/**
 * Result buttons under a picked name. On the projector they are neutral, fade after a few seconds,
 * never show which result was saved and never show quick tags (behavior stays private).
 */
export function ResultControls({ p, card, index, visible, active, picker: pk }: { p: Pick<ToolProps, 'projector'>; card: PickCard; index: number; visible: boolean; active?: boolean; picker?: Picker }) {
  const { t, lang } = useT();
  const { quickTags } = useSettings();
  const picker = pk ?? (p as ToolProps).picker;
  const projector = p.projector;
  const result = RESULTS.find((r) => card.score !== undefined && r.score === card.score);

  if (card.score !== undefined || card.tags.length) {
    return (
      <div className={`flex flex-wrap items-center justify-center gap-2 text-sm transition-opacity ${visible || !projector ? '' : 'opacity-0'}`}>
        {projector ? <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">✓ {t('cm.saved')}</span> : (
          <>
            {result && <span className={`rounded-full px-3 py-1 font-semibold ${result.color}`}>{result.symbol} {t(result.label)}</span>}
            {card.tags.map((id) => { const tag = quickTags.find((x) => x.id === id); return tag ? <span key={id} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800">{tagLabel(tag, lang)}</span> : null; })}
          </>
        )}
        <button className="rounded-full px-2 py-1 font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300" onClick={() => picker.undo(index)}>{t('cm.undo')}</button>
        {card.score === undefined && <ScoreButtons picker={picker} index={index} projector={projector} active={active} />}
      </div>
    );
  }
  return (
    <div className={`flex w-full flex-col items-center gap-2 transition-opacity duration-500 ${visible ? '' : 'pointer-events-none opacity-0'}`}>
      <ScoreButtons picker={picker} index={index} projector={projector} active={active} />
      {!projector && (
        <div className="no-scrollbar flex max-w-full gap-1.5 overflow-x-auto px-1">
          {quickTags.map((tag) => (
            <button key={tag.id} className={`chip-off !min-h-[32px] !px-2.5 !text-xs ${tag.tone === 'positive' ? '!text-emerald-700 dark:!text-emerald-400' : '!text-rose-700 dark:!text-rose-400'}`}
              onClick={() => picker.tag(index, tag)}>
              {tag.tone === 'positive' ? '+' : '−'} {tagLabel(tag, lang)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ScoreButtons({ picker, index, projector, active }: { picker: Picker; index: number; projector: boolean; active?: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {RESULTS.map((r) => (
        <button key={r.key} onClick={() => picker.record(index, r.score)} title={`${t(r.label)} (${r.key})`}
          className={`btn !min-h-[44px] !px-3 text-sm ${projector ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200' : r.color}`}>
          <span className="text-base">{r.symbol}</span>{!projector && t(r.label)}
          {active && !projector && <kbd className="rounded bg-white/25 px-1 text-[10px]">{r.key}</kbd>}
        </button>
      ))}
    </div>
  );
}

/** In projector mode, teacher controls fade out a few seconds after a pick; a tap or mouse move brings them back. */
function useFadingControls(projector: boolean, deps: unknown) {
  const [visible, setVisible] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    setVisible(true);
    if (!projector) return;
    const id = window.setTimeout(() => setVisible(false), 6000);
    return () => window.clearTimeout(id);
  }, [projector, deps, nonce]);
  return { visible: visible || !projector, show: () => setNonce((n) => n + 1) };
}
