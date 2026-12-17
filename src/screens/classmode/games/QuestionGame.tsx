import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameType, ResponseScore } from '../../../db/types';
import type { BankItem } from '../../../games/bank';
import { Icon } from '../../../components/Icon';
import { useT } from '../../../i18n/useT';
import { makeQuestion, revealOrder, type Question } from '../../../games/questions';
import { mmss } from '../state';
import { Answerer, MarkButtons, Picture, Progress, RevealCard, TeamScores, useKeys, type GameProps } from './parts';

const LETTERS = ['A', 'B', 'C', 'D'];

/**
 * The question-by-question games (Flash Reveal, Meaning Match, Fill the Gap, Picture Guess, Unscramble,
 * Mystery Word, True or False, Part-of-Speech Sort, Synonym / Antonym).
 * Each question: pick a student → ask → teacher marks (or taps the option the student chose) → reveal.
 */
export interface OneQuestion {
  game: GameType;
  item: BankItem;
  points: number;              // team points for a correct answer (half for partly)
  teamIndex?: number;          // the team whose turn it is
  onEnd: (score: ResponseScore | undefined) => void;
}

export function QuestionGame(p: GameProps & { one?: OneQuestion }) {
  const { t } = useT();
  const { one } = p;
  // A board game (Quiz Board, Tic-Tac-Toe) runs a single question with its own game type.
  const run = useMemo(() => (one ? { ...p.run, game: one.game, deck: [one.item] } : p.run), [one, p.run]);
  const [i, setI] = useState(0);
  const [stage, setStage] = useState<'pick' | 'ask'>(run.mode === 'warmup' ? 'ask' : 'pick');
  const [waiting, setWaiting] = useState(false);
  const [marked, setMarked] = useState<ResponseScore | undefined>(undefined);
  const [chosen, setChosen] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [shown, setShown] = useState(0); // Mystery Word: letters shown

  const item = run.deck[i];
  const q: Question = useMemo(() => makeQuestion(run.game, item, run.pool), [run.game, item, run.pool]);
  const order = useMemo(() => revealOrder(item.answer), [item]);

  const ask = useCallback(() => {
    setStage('ask');
    if (run.timePer) p.timer.start(run.timePer);
  }, [run.timePer, p.timer]);

  // Warm-up asks straight away; otherwise the question appears once the picker has landed.
  useEffect(() => { if (run.mode === 'warmup' && i === 0) ask(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (waiting && !p.picker.spinning && p.picker.cards[0]) { setWaiting(false); ask(); }
  }, [waiting, p.picker.spinning, p.picker.cards, ask]);
  // Time's up: reveal the answer if the teacher chose automatic reveal.
  useEffect(() => { if (p.timer.finished && stage === 'ask' && run.timePer && run.autoReveal) setRevealed(true); }, [p.timer.finished, stage, run.timePer, run.autoReveal]);

  const pick = () => { if (stage === 'pick' && !waiting) { setWaiting(true); p.pickNext(one?.teamIndex); } };
  const onMark = async (score: ResponseScore) => {
    if (marked !== undefined || stage !== 'ask') return;
    setMarked(score);
    p.timer.reset();
    if (run.autoReveal) setRevealed(true);
    await p.mark(score, item, one ? (score === 1 ? one.points : score === 0.5 ? one.points / 2 : 0) : undefined);
  };
  const choose = (opt: string) => {
    if (marked !== undefined) return;
    setChosen(opt);
    void onMark(opt.toLowerCase() === q.correct.toLowerCase() ? 1 : 0);
  };
  const next = () => {
    p.timer.reset();
    if (one) { one.onEnd(marked); return; }
    if (i + 1 >= run.deck.length) { p.finish(); return; }
    setI(i + 1);
    setMarked(undefined); setChosen(null); setRevealed(false); setShown(0);
    p.picker.clear();
    if (run.mode === 'warmup') ask(); else setStage('pick');
  };
  const showLetter = () => setShown((n) => Math.min(order.length, n + 1));

  useKeys(p.keys, useCallback((k: string) => {
    if (k === ' ') { if (stage === 'pick') pick(); else if (marked !== undefined || revealed) next(); else return false; return true; }
    if (stage !== 'ask') return false;
    if (k === '1') { void onMark(1); return true; }
    if (k === '2') { void onMark(0.5); return true; }
    if (k === '3') { void onMark(0); return true; }
    if (k === 'p') { void onMark(null); return true; }
    if (k === 'r') { setRevealed(true); return true; }
    if (k === 'l' && run.game === 'mystery') { showLetter(); return true; }
    const li = LETTERS.findIndex((x) => x.toLowerCase() === k);
    if (li >= 0 && q.options?.[li]) { choose(q.options[li]); return true; }
    return false;
  }, [stage, marked, revealed, q, run.game, i])); // eslint-disable-line react-hooks/exhaustive-deps

  const big = p.projector ? 'text-6xl' : 'text-4xl';
  const optionLabel = (o: string) => (run.game === 'truefalse' ? t(o === 'true' ? 'game.true' : 'game.false') : run.game === 'pos' ? t(`pos.${o as 'noun'}`) : o);

  return (
    <div className="flex flex-col items-center gap-4">
      {!one && <Progress i={i} n={run.deck.length} projector={p.projector} />}
      {!one && run.mode === 'team' && <TeamScores p={p} />}

      {stage === 'pick' ? (
        <div className="flex min-h-[30vh] flex-col items-center justify-center gap-4">
          <Answerer p={p} />
          <button className={`btn-primary ${p.projector ? 'h-20 px-10 text-3xl' : 'h-16 px-8 text-xl'}`} onClick={pick} disabled={waiting}>
            <Icon name="star" className="h-7 w-7" />{run.mode === 'team' ? t('game.pickTeam') : t('picker.pick')}
          </button>
        </div>
      ) : (
        <>
          <Answerer p={p} />
          {run.timePer > 0 && !revealed && marked === undefined && (
            <div className="w-full max-w-md">
              <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className={`h-full rounded-full transition-all ${p.timer.left <= 5 ? 'bg-rose-500' : 'bg-brand-500'}`} style={{ width: `${(p.timer.left / run.timePer) * 100}%` }} />
              </div>
              <p className="mt-1 text-center text-sm font-semibold tabular-nums text-slate-500">{p.timer.finished ? t('cm.timeUp') : mmss(p.timer.left)}</p>
            </div>
          )}

          {/* The question */}
          <div className="card flex w-full max-w-3xl flex-col items-center gap-4 text-center" dir="ltr">
            {run.game === 'flash' && (run.reverse
              ? <><Picture id={item.imageId} className={p.projector ? 'max-h-[30vh]' : 'max-h-44'} /><p className={p.projector ? 'text-4xl' : 'text-2xl'}>{item.definition}</p></>
              : <p className={`font-bold ${big}`}>{item.answer}</p>)}
            {run.game === 'match' && <p className={p.projector ? 'text-4xl' : 'text-2xl'}>{item.definition}</p>}
            {run.game === 'gap' && <p className={p.projector ? 'text-4xl leading-snug' : 'text-2xl leading-snug'}>{q.sentence}</p>}
            {run.game === 'picture' && <Picture id={item.imageId} className={p.projector ? 'max-h-[40vh]' : 'max-h-60'} />}
            {run.game === 'unscramble' && (
              <div className="flex flex-wrap justify-center gap-2">
                {[...(q.scrambled ?? '')].map((ch, k) => ch === ' '
                  ? <span key={k} className="w-4" />
                  : <span key={k} className={`flex items-center justify-center rounded-xl bg-brand-100 font-bold text-brand-900 dark:bg-brand-900 dark:text-brand-100 ${p.projector ? 'h-20 w-16 text-5xl' : 'h-12 w-10 text-2xl'}`}>{ch}</span>)}
              </div>
            )}
            {run.game === 'mystery' && (
              <>
                <p className={p.projector ? 'text-3xl' : 'text-xl'}>{item.definition}</p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {[...item.answer].map((ch, k) => ch === ' ' ? <span key={k} className="w-4" /> : (
                    <span key={k} className={`flex items-end justify-center border-b-4 border-slate-400 font-bold ${p.projector ? 'h-16 w-12 text-5xl' : 'h-10 w-8 text-2xl'}`}>
                      {revealed || order.slice(0, shown).includes(k) ? ch.toUpperCase() : ''}
                    </span>
                  ))}
                </div>
                {/* A balloon that fills as letters are shown. */}
                <div className="flex w-full max-w-md items-center gap-2">
                  <span className="text-2xl">🎈</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"><div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${((revealed ? order.length : shown) / Math.max(1, order.length)) * 100}%` }} /></div>
                </div>
                {!revealed && marked === undefined && <button className="btn-soft" onClick={showLetter} disabled={shown >= order.length}>{t('game.showLetter')} <kbd className="text-xs">L</kbd></button>}
              </>
            )}
            {run.game === 'truefalse' && (
              <>
                <p className={`font-bold ${big}`}>{item.answer}</p>
                <p className="text-slate-500">{t('game.means')}</p>
                <p className={p.projector ? 'text-4xl' : 'text-2xl'}>{q.shownDefinition}</p>
              </>
            )}
            {run.game === 'pos' && <p className={`font-bold ${big}`}>{item.answer}</p>}
            {run.game === 'synant' && (
              <>
                <p className={`text-slate-500 ${p.projector ? 'text-2xl' : 'text-base'}`}>{t(q.asks === 'synonym' ? 'game.chooseSynonym' : 'game.chooseAntonym')}</p>
                <p className={`font-bold ${big}`}>{item.answer}</p>
              </>
            )}
          </div>

          {/* Options: tap the one the student says. On the projector, a wrong choice is never shown in red. */}
          {q.options && (
            <div className={`grid w-full max-w-3xl gap-2 ${q.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`} dir="ltr">
              {q.options.map((o, k) => {
                const done = marked !== undefined || revealed;
                const right = done && o.toLowerCase() === q.correct.toLowerCase();
                const wrong = done && !p.projector && chosen === o && !right;
                return (
                  <button key={o} onClick={() => choose(o)} disabled={marked !== undefined}
                    className={`btn justify-start text-start ${p.projector ? 'min-h-[72px] text-3xl' : 'min-h-[56px] text-lg'} ${right ? 'bg-emerald-600 text-white' : wrong ? 'bg-rose-600 text-white' : 'bg-white ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700'}`}>
                    <span className="rounded-lg bg-slate-100 px-2 text-sm font-bold text-slate-500 dark:bg-slate-800">{LETTERS[k]}</span>{optionLabel(o)}
                  </button>
                );
              })}
            </div>
          )}

          {marked === undefined && <MarkButtons onMark={onMark} projector={p.projector} />}
          {revealed && <RevealCard item={item} projector={p.projector} />}
          <div className="flex flex-wrap justify-center gap-2">
            {!revealed && <button className="btn-soft" onClick={() => setRevealed(true)}>{t('game.revealAnswer')} <kbd className="text-xs">R</kbd></button>}
            {(marked !== undefined || revealed) && (
              <button className={`btn-primary ${p.projector ? 'h-16 px-8 text-2xl' : ''}`} onClick={next}>
                {one ? t('game.backToBoard') : i + 1 >= run.deck.length ? t('game.finish') : t('game.next')} <kbd className="rounded bg-white/20 px-1 text-xs">Space</kbd>
              </button>
            )}
          </div>
          {marked !== undefined && p.projector && <p className="text-xl text-slate-500">{t('game.thanks')}</p>}
        </>
      )}
    </div>
  );
}
