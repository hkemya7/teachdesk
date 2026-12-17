import { useEffect, type MutableRefObject } from 'react';
import type { GameMode, GameType, ResponseScore } from '../../../db/types';
import type { BankItem } from '../../../games/bank';
import { useMediaUrl } from '../../../games/images';
import { useT } from '../../../i18n/useT';
import { RESULTS } from '../PickerTool';
import type { ToolProps } from '../types';

export type KeyHandler = (key: string) => boolean;
export type KeysRef = MutableRefObject<KeyHandler | null>;

/** Register this screen's keyboard shortcuts while it is shown. */
export function useKeys(keys: KeysRef, handler: KeyHandler) {
  useEffect(() => {
    keys.current = handler;
    return () => { if (keys.current === handler) keys.current = null; };
  }, [keys, handler]);
}

/** A running game: what every game screen needs. */
export interface Running {
  sessionId?: number;
  setId: number;
  setName: string;
  game: GameType;
  mode: GameMode;
  timePer: number;            // seconds per question (0 = off)
  autoReveal: boolean;
  reverse: boolean;           // Flash Reveal: meaning → word
  pool: BankItem[];           // every item of the set (for options)
  deck: BankItem[];           // the items to ask, in order
  weights?: Map<number, number>;
  results: { studentId?: number; key: string; wordId?: number; score: ResponseScore; teamIndex?: number }[];
}

export interface GameProps extends ToolProps {
  run: Running;
  keys: KeysRef;
  /** Record an answer for the picked student (not in warm-up) and give team points. */
  mark: (score: ResponseScore, item: BankItem, points?: number) => Promise<void>;
  /** Pick the next student (or team member) using the game's weights. */
  pickNext: (teamIndex?: number) => void;
  finish: () => void;
}

/** "Correct / partly / not yet / pass" buttons. On the projector they are neutral icons. */
export function MarkButtons({ onMark, projector, disabled }: { onMark: (s: ResponseScore) => void; projector: boolean; disabled?: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {RESULTS.map((r) => (
        <button key={r.key} onClick={() => onMark(r.score)} disabled={disabled} title={`${t(r.label)} (${r.key})`}
          className={`btn !min-h-[48px] !px-4 ${projector ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200' : r.color}`}>
          <span className="text-lg">{r.symbol}</span>{!projector && t(r.label)}
          {!projector && <kbd className="rounded bg-white/25 px-1 text-[10px]">{r.key}</kbd>}
        </button>
      ))}
    </div>
  );
}

/** Who answers: the picked student (and team). Shown big for the class. */
export function Answerer({ p }: { p: GameProps }) {
  const { t } = useT();
  const card = p.picker.cards[0];
  if (p.run.mode === 'warmup') return <p className={`text-center font-semibold text-brand-700 dark:text-brand-300 ${p.projector ? 'text-2xl' : 'text-base'}`}>{t('game.everyone')}</p>;
  if (p.picker.spinning) return <p className={`auto-dir text-center font-bold opacity-50 ${p.projector ? 'text-4xl' : 'text-2xl'}`}>{p.picker.shuffle?.[0] ?? '…'}</p>;
  if (!card) return null;
  return (
    <div className="text-center motion-safe:animate-pop">
      {p.picker.team && <p className={`font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300 ${p.projector ? 'text-xl' : 'text-xs'}`}>{teamName(p, p.picker.team.index)}</p>}
      <p className={`auto-dir font-bold ${p.projector ? 'text-5xl' : 'text-3xl'}`}>{p.nameOf(card.studentId)}</p>
    </div>
  );
}

export const teamName = (p: Pick<ToolProps, 'state'>, index: number) => p.state.teams[index % Math.max(1, p.state.teams.length)]?.name ?? `Team ${index + 1}`;

export function Picture({ id, className = '' }: { id?: number; className?: string }) {
  const url = useMediaUrl(id);
  return url ? <img src={url} alt="" className={`rounded-2xl object-contain ${className}`} /> : null;
}

/** The answer, shown after the question: word, picture, meaning and example (reinforces learning). */
export function RevealCard({ item, projector }: { item: BankItem; projector: boolean }) {
  return (
    <div className="card flex w-full max-w-3xl flex-col items-center gap-2 text-center motion-safe:animate-pop" dir="ltr">
      <Picture id={item.imageId} className={projector ? 'max-h-[28vh]' : 'max-h-40'} />
      <p className={`font-bold text-brand-700 dark:text-brand-300 ${projector ? 'text-6xl' : 'text-4xl'}`}>{item.answer}</p>
      {item.pos && <p className={`italic text-slate-500 ${projector ? 'text-2xl' : 'text-sm'}`}>{item.pos}</p>}
      {item.definition && <p className={projector ? 'text-3xl' : 'text-lg'}>{item.definition}</p>}
      {item.example && <p className={`text-slate-600 dark:text-slate-300 ${projector ? 'text-2xl' : 'text-base'}`}>“{item.example}”</p>}
      {item.arabic && <p dir="rtl" className={`text-slate-500 ${projector ? 'text-2xl' : 'text-base'}`}>{item.arabic}</p>}
    </div>
  );
}

/** Progress dots / "Question 3 of 10". */
export function Progress({ i, n, projector }: { i: number; n: number; projector: boolean }) {
  const { t } = useT();
  return (
    <div className="w-full">
      <div className={`mb-1 flex justify-between font-semibold text-slate-500 ${projector ? 'text-lg' : 'text-xs'}`}>
        <span>{t('game.questionN', { i: Math.min(i + 1, n), n })}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${(Math.min(i, n) / Math.max(1, n)) * 100}%` }} />
      </div>
    </div>
  );
}

/** Team scores strip (team mode and board games). */
export function TeamScores({ p }: { p: Pick<ToolProps, 'state' | 'projector'> }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {p.state.teams.map((team) => (
        <span key={team.id} className={`rounded-full bg-slate-100 px-3 py-1 font-semibold tabular-nums dark:bg-slate-800 ${p.projector ? 'text-2xl' : 'text-sm'}`}>
          {team.name}: {team.points}
        </span>
      ))}
    </div>
  );
}
