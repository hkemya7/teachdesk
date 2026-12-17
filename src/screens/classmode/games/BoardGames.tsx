import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameType, ResponseScore } from '../../../db/types';
import { Icon } from '../../../components/Icon';
import { useT } from '../../../i18n/useT';
import { shuffle } from '../../../classmode/groups';
import { availability, GAMES } from '../../../games/questions';
import type { BankItem } from '../../../games/bank';
import { Answerer, Picture, TeamScores, teamName, useKeys, type GameProps } from './parts';
import { QuestionGame, type OneQuestion } from './QuestionGame';

/** Pick button for board games (not in warm-up). */
function PickBar({ p, onPick, label }: { p: GameProps; onPick: () => void; label?: string }) {
  const { t } = useT();
  if (p.run.mode === 'warmup') return null;
  return (
    <div className="flex flex-col items-center gap-2">
      <Answerer p={p} />
      <button className={`btn-primary ${p.projector ? 'h-16 px-8 text-2xl' : ''}`} onClick={onPick} disabled={p.picker.spinning}>
        <Icon name="star" className="h-6 w-6" />{label ?? t('picker.pick')}
      </button>
    </div>
  );
}

/**
 * Memory Pairs: flip two cards to match a word with its meaning (or picture). The picked student
 * chooses the cards; a match is recorded as a correct answer for that word. Misses are not recorded
 * (it is a memory game, not a vocabulary check).
 */
export function MemoryGame(p: GameProps) {
  const { t } = useT();
  const pairs = useMemo(() => p.run.deck.slice(0, 8), [p.run.deck]);
  const cards = useMemo(() => shuffle(pairs.flatMap((it) => [{ id: `${it.key}-w`, key: it.key, side: 'word' as const }, { id: `${it.key}-m`, key: it.key, side: 'meaning' as const }])), [pairs]);
  const [open, setOpen] = useState<string[]>([]);
  const [matched, setMatched] = useState<string[]>([]);
  const item = (key: string) => pairs.find((x) => x.key === key)!;
  const needPick = p.run.mode !== 'warmup' && !p.picker.cards[0];

  const flip = async (id: string) => {
    if (needPick || open.length >= 2 || open.includes(id)) return;
    const c = cards.find((x) => x.id === id)!;
    if (matched.includes(c.key)) return;
    const next = [...open, id];
    setOpen(next);
    if (next.length < 2) return;
    const [a, b] = next.map((x) => cards.find((y) => y.id === x)!);
    if (a.key === b.key) {
      await p.mark(1, item(a.key));
      setMatched((m) => [...m, a.key]);
      setOpen([]);
      if (p.run.mode !== 'warmup') p.picker.clear();
    } else {
      window.setTimeout(() => { setOpen([]); if (p.run.mode !== 'warmup') p.picker.clear(); }, 1400);
    }
  };
  useEffect(() => { if (pairs.length && matched.length === pairs.length) { const id = window.setTimeout(p.finish, 1200); return () => window.clearTimeout(id); } }, [matched, pairs.length, p.finish]);
  useKeys(p.keys, useCallback((k: string) => { if (k === ' ' && needPick) { p.pickNext(); return true; } return false; }, [needPick, p]));

  return (
    <div className="flex flex-col items-center gap-4">
      {p.run.mode === 'team' && <TeamScores p={p} />}
      {needPick ? <PickBar p={p} onPick={() => p.pickNext()} /> : <Answerer p={p} />}
      <div className="grid w-full max-w-5xl grid-cols-3 gap-2 sm:grid-cols-4" dir="ltr">
        {cards.map((c) => {
          const it = item(c.key);
          const face = open.includes(c.id) || matched.includes(c.key);
          return (
            <button key={c.id} onClick={() => flip(c.id)} disabled={face || needPick}
              className={`flex items-center justify-center rounded-2xl p-2 text-center font-semibold transition ${p.projector ? 'min-h-[18vh] text-2xl' : 'min-h-[96px] text-sm'}
                ${matched.includes(c.key) ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100' : face ? 'bg-white ring-2 ring-brand-500 dark:bg-slate-900' : 'bg-brand-600 text-white hover:bg-brand-700'}`}>
              {!face ? <span className="text-3xl">?</span>
                : c.side === 'word' ? it.answer
                : it.imageId !== undefined && !it.definition ? <Picture id={it.imageId} className="max-h-24" />
                : <span className={p.projector ? 'text-xl font-normal' : 'text-xs font-normal'}>{it.definition}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-sm text-slate-500">{t('game.pairsLeft', { n: pairs.length - matched.length })}</p>
    </div>
  );
}

/** Up to four question types the board can use (those the word set supports). */
function boardTypes(items: BankItem[]): GameType[] {
  const prefer: GameType[] = ['match', 'gap', 'synant', 'truefalse', 'pos', 'unscramble', 'mystery', 'picture', 'flash'];
  return prefer.filter((g) => availability(g, items).ok).slice(0, 4);
}

/**
 * Quiz Board (Jeopardy style): columns are question types, rows are 100–400 points. Teams take
 * turns choosing a square; points go to the scoreboard (half for a partly correct answer).
 */
export function QuizBoard(p: GameProps) {
  const { t } = useT();
  const types = useMemo(() => boardTypes(p.run.pool), [p.run.pool]);
  const points = [100, 200, 300, 400];
  // Each square gets a different word where possible (words that fit that question type).
  const cells = useMemo(() => {
    const used = new Set<string>();
    return points.map(() => types.map((g) => {
      const usable = availability(g, p.run.deck.length ? p.run.deck : p.run.pool).usable;
      const it = usable.find((x) => !used.has(`${g}:${x.key}`) && !used.has(x.key)) ?? usable[Math.floor(Math.random() * usable.length)];
      used.add(it.key); used.add(`${g}:${it.key}`);
      return it;
    }));
  }, [types, p.run.deck, p.run.pool]); // eslint-disable-line react-hooks/exhaustive-deps
  const [done, setDone] = useState<string[]>([]);
  const [turn, setTurn] = useState(0);
  const [one, setOne] = useState<OneQuestion | null>(null);
  const teams = p.state.teams.length;

  const openCell = (r: number, c: number) => {
    const id = `${r}:${c}`;
    if (done.includes(id)) return;
    p.picker.clear();
    setOne({
      game: types[c], item: cells[r][c], points: points[r], teamIndex: p.run.mode === 'team' ? turn % Math.max(1, teams) : undefined,
      onEnd: () => {
        setDone((d) => [...d, id]);
        setTurn((x) => x + 1);
        setOne(null);
        p.picker.clear();
      },
    });
  };
  useEffect(() => { if (types.length && done.length === types.length * points.length) p.finish(); }, [done, types.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (one) return <QuestionGame {...p} one={one} key={`${one.item.key}-${done.length}`} />;
  return (
    <div className="flex flex-col items-center gap-4">
      <TeamScores p={p} />
      {p.run.mode === 'team' && <p className={`font-semibold text-brand-700 dark:text-brand-300 ${p.projector ? 'text-2xl' : ''}`}>{t('game.turn', { team: teamName(p, turn % Math.max(1, teams)) })}</p>}
      <div className="grid w-full max-w-5xl gap-2" style={{ gridTemplateColumns: `repeat(${types.length}, minmax(0, 1fr))` }}>
        {types.map((g) => <div key={g} className={`rounded-xl bg-slate-200 p-2 text-center font-bold dark:bg-slate-800 ${p.projector ? 'text-xl' : 'text-xs'}`}>{GAMES.find((x) => x.type === g)!.icon} {t(`game.${g}`)}</div>)}
        {points.map((pt, r) => types.map((_, c) => {
          const used = done.includes(`${r}:${c}`);
          return (
            <button key={`${r}:${c}`} onClick={() => openCell(r, c)} disabled={used}
              className={`rounded-2xl font-bold tabular-nums transition ${p.projector ? 'min-h-[14vh] text-5xl' : 'min-h-[72px] text-2xl'} ${used ? 'bg-slate-100 text-slate-300 dark:bg-slate-900 dark:text-slate-700' : 'bg-brand-600 text-white hover:bg-brand-700'}`}>
              {used ? '✓' : pt}
            </button>
          );
        }))}
      </div>
    </div>
  );
}

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** "X" / "O" winner, "draw", or null while the game goes on. */
export function tttResult(board: (0 | 1 | null)[]): 0 | 1 | 'draw' | null {
  for (const [a, b, c] of LINES) if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) return board[a] as 0 | 1;
  return board.every((x) => x !== null) ? 'draw' : null;
}

/**
 * Tic-Tac-Toe Teams: two teams (X and O) take turns. A team chooses a square, answers a question
 * and claims the square only with a correct answer. Three in a row wins.
 */
export function TicTacToe(p: GameProps) {
  const { t } = useT();
  const types = useMemo(() => boardTypes(p.run.pool), [p.run.pool]);
  const [board, setBoard] = useState<(0 | 1 | null)[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<0 | 1>(0);
  const [qn, setQn] = useState(0);
  const [one, setOne] = useState<OneQuestion | null>(null);
  const result = tttResult(board);
  const side = (x: 0 | 1) => (p.run.mode === 'team' ? teamName(p, x) : x === 0 ? 'X' : 'O');

  const openSquare = (sq: number) => {
    if (board[sq] !== null || result !== null) return;
    p.picker.clear();
    const item = p.run.deck[qn % p.run.deck.length];
    const game = types.length ? types[qn % types.length] : 'flash';
    setOne({
      game, item, points: 0, teamIndex: p.run.mode === 'team' ? turn : undefined,
      onEnd: (score: ResponseScore | undefined) => {
        if (score === 1) setBoard((b) => b.map((v, i) => (i === sq ? turn : v)));
        setTurn((x) => (x === 0 ? 1 : 0));
        setQn((n) => n + 1);
        setOne(null);
        p.picker.clear();
      },
    });
  };

  if (one) return <QuestionGame {...p} one={one} key={`q${qn}`} />;
  return (
    <div className="flex flex-col items-center gap-4">
      {result === null
        ? <p className={`font-bold ${p.projector ? 'text-4xl' : 'text-2xl'}`}>{t('game.turn', { team: `${turn === 0 ? '✖' : '◯'} ${side(turn)}` })}</p>
        : <p className={`font-bold ${p.projector ? 'text-5xl' : 'text-3xl'}`}>{result === 'draw' ? t('game.draw') : `🏆 ${t('game.wins', { team: side(result) })}`}</p>}
      <div className={`grid grid-cols-3 gap-2 ${p.projector ? 'w-[min(70vh,90vw)]' : 'w-72'}`}>
        {board.map((v, sq) => (
          <button key={sq} onClick={() => openSquare(sq)} disabled={v !== null || result !== null}
            className={`aspect-square rounded-2xl font-bold ${p.projector ? 'text-8xl' : 'text-6xl'} ${v === null ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700' : v === 0 ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
            {v === 0 ? '✖' : v === 1 ? '◯' : ''}
          </button>
        ))}
      </div>
      {result !== null && <button className="btn-primary" onClick={p.finish}>{t('game.finish')}</button>}
      {result === null && <p className="text-sm text-slate-500">{t('game.tttHint')}</p>}
    </div>
  );
}
