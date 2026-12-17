import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../../db/schema';
import type { GameMode, GameType, ResponseScore } from '../../../db/types';
import { useSettings } from '../../../db/settings';
import { Badge, Empty, Segmented, TipCard } from '../../../components/ui';
import { Icon } from '../../../components/Icon';
import { useT } from '../../../i18n/useT';
import { todayISO } from '../../../utils/dates';
import { wordToItem, type BankItem } from '../../../games/bank';
import { availability, buildDeck, GAMES } from '../../../games/questions';
import { reviewWeights, wordMastery, wordsToReview } from '../../../games/mastery';
import type { ToolProps } from '../types';
import { QuestionGame } from './QuestionGame';
import { MemoryGame, QuizBoard, TicTacToe } from './BoardGames';
import type { GameProps, KeysRef, Running } from './parts';

/** One shared empty list, so memoized values do not recalculate on every render. */
const NONE: never[] = [];

export interface GamesStart { setId?: number; wordIds?: number[] }

/** Points for team mode: ✓ 2, ½ 1. */
export const pointsFor = (s: ResponseScore) => (s === 1 ? 2 : s === 0.5 ? 1 : 0);

/**
 * Vocabulary games: choose a word set, a game and a mode, then play with the class.
 * Answers are recorded per student and word (not in warm-up). The end screen for the class never
 * shows names next to results; the teacher's summary is hidden on the projector.
 */
export function GamesTool(p: ToolProps & { keys: KeysRef; start?: GamesStart }) {
  const { t } = useT();
  const { developingMin } = useSettings();
  const linkedSets = useLiveQuery(() => db.wordSets.where('classIds').equals(p.classId).toArray(), [p.classId]) ?? [];
  const allSets = useLiveQuery(() => db.wordSets.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const [showAll, setShowAll] = useState(false);
  const sets = showAll ? allSets : linkedSets;
  const [setId, setSetId] = useState<number | null>(p.start?.setId ?? null);
  const set = allSets.find((s) => s.id === setId) ?? linkedSets[0];
  const words = useLiveQuery(() => (set ? db.words.where('setId').equals(set.id!).sortBy('order') : []), [set?.id]) ?? NONE;
  const responses = useLiveQuery(() => (set ? db.responses.where('setId').equals(set.id!).filter((r) => r.classId === p.classId).toArray() : []), [set?.id, p.classId]) ?? NONE;

  const [game, setGame] = useState<GameType>('match');
  const [mode, setMode] = useState<GameMode>('picker');
  const [count, setCount] = useState(10);
  const [timePer, setTimePer] = useState(0);
  const [autoReveal, setAutoReveal] = useState(true);
  const [reverse, setReverse] = useState(false);
  const [onlyReview, setOnlyReview] = useState(!!p.start?.wordIds?.length);
  const [run, setRun] = useState<Running | null>(null);
  const [ended, setEnded] = useState<Running | null>(null);
  // The latest game state, so finishing right after a mark never misses that answer.
  const runRef = useRef<Running | null>(null);
  runRef.current = run;

  const activeGroups = p.groupSets.find((g) => g.id === p.state.activeGroupSetId);
  const stats = useMemo(() => wordMastery(responses), [responses]);
  const review = useMemo(() => (p.start?.wordIds?.length ? p.start.wordIds : wordsToReview(stats, developingMin)), [p.start, stats, developingMin]);
  const allItems = useMemo(() => words.map((w) => wordToItem(w, set?.skillId)), [words, set?.skillId]);
  const items = onlyReview && review.length ? allItems.filter((i) => review.includes(i.wordId!)) : allItems;
  const avail = availability(game, items);
  const effectiveMode = mode === 'team' && !activeGroups ? 'picker' : mode;

  // A word set chosen by "Play" / "Reteach" opens straight in the games.
  useEffect(() => { if (p.start?.setId) setSetId(p.start.setId); }, [p.start?.setId]);

  const startGame = async (again?: Running) => {
    const base = again ?? null;
    const usable = base ? base.deck.filter((v, i, a) => a.findIndex((x) => x.key === v.key) === i) : avail.usable;
    if (!set || !usable.length) return;
    const priority = new Map([...stats.values()].map((s) => [`w${s.wordId}`, s.pct]));
    // "All" (0) = every usable word once; a larger number repeats words only after all were asked.
    const n = GAMES.find((g) => g.type === (base?.game ?? game))!.board ? usable.length : count || usable.length;
    const deck = buildDeck(usable, base ? base.deck.length : n, priority);
    const m = base?.mode ?? effectiveMode;
    const sessionId = m === 'warmup' ? undefined : await db.gameSessions.add({
      classId: p.classId, setId: set.id!, game: base?.game ?? game, mode: m, date: todayISO(), startedAt: new Date().toISOString(), questions: 0, wordIds: deck.map((d) => d.wordId!).filter(Boolean),
    });
    p.picker.clear();
    setEnded(null);
    setRun({
      sessionId, setId: set.id!, setName: set.name, game: base?.game ?? game, mode: m, timePer: base?.timePer ?? timePer,
      autoReveal: base?.autoReveal ?? autoReveal, reverse: base?.reverse ?? reverse, pool: allItems, deck,
      weights: reviewWeights(responses, review), results: [],
    });
  };

  const finish = useCallback(() => {
    const current = runRef.current;
    if (!current) return;
    if (current.sessionId) void db.gameSessions.update(current.sessionId, { endedAt: new Date().toISOString(), questions: current.results.length });
    p.timer.reset();
    p.picker.clear();
    setEnded(current);
    setRun(null);
  }, [p.timer, p.picker]);

  const mark = useCallback(async (score: ResponseScore, item: BankItem, points?: number) => {
    if (!run) return;
    const card = p.picker.cards[0];
    const teamIndex = p.picker.team?.index;
    // Add to the summary first (instantly), then save.
    const result = { studentId: run.mode === 'warmup' ? undefined : card?.studentId, key: item.key, wordId: item.wordId, score, teamIndex };
    runRef.current = { ...run, results: [...run.results, result] };
    setRun((r) => r && { ...r, results: [...r.results, result] });
    if (run.mode !== 'warmup' && card) {
      await p.picker.record(0, score, {
        source: 'game', gameType: run.game, setId: run.setId, ...(run.sessionId ? { sessionId: run.sessionId } : {}),
        ...(item.wordId ? { wordId: item.wordId } : {}), ...(item.skillId ? { skillId: item.skillId } : {}),
      });
    }
    const pts = points ?? pointsFor(score);
    if (run.mode === 'team' && teamIndex !== undefined && pts) {
      const i = teamIndex % Math.max(1, p.state.teams.length);
      await p.update({ teams: p.state.teams.map((x, j) => (j === i ? { ...x, points: x.points + pts } : x)) });
    }
  }, [run, p]);

  const pickNext = useCallback((teamIndex?: number) => {
    if (!run || run.mode === 'warmup') return;
    if (run.mode === 'team' && activeGroups) p.picker.pickTeam(activeGroups.groups, run.weights, teamIndex);
    else p.picker.pick(1, run.weights);
  }, [run, activeGroups, p.picker]);

  if (run) {
    const gp: GameProps = { ...p, run, keys: p.keys, mark, pickNext, finish };
    return (
      <div>
        <div className="mb-3 flex items-center gap-2">
          <span className={`flex-1 truncate font-semibold ${p.projector ? 'text-xl' : ''}`}>{GAMES.find((g) => g.type === run.game)!.icon} {t(`game.${run.game}`)} · {run.setName}</span>
          <button className="btn-soft !min-h-[38px] text-sm" onClick={finish}>{t('game.end')}</button>
        </div>
        {run.game === 'memory' ? <MemoryGame {...gp} />
          : run.game === 'board' ? <QuizBoard {...gp} />
          : run.game === 'tictactoe' ? <TicTacToe {...gp} />
          : <QuestionGame {...gp} />}
      </div>
    );
  }

  if (ended) return <EndScreen p={p} run={ended} onAgain={() => startGame(ended)} onReview={(keys) => { setOnlyReview(true); void startGame({ ...ended, deck: ended.deck.filter((d) => keys.includes(d.key)) }); }} onDone={() => setEnded(null)} />;

  if (p.projector) return <p className="py-10 text-center text-2xl text-slate-500">{t('game.chooseFirst')}</p>;

  return (
    <div>
      <TipCard id="cm-games" title={t('tips.cmGames.title')}>{t('tips.cmGames.body')}</TipCard>
      {!sets.length && !showAll ? (
        <Empty icon="book" action={<div className="flex flex-wrap justify-center gap-2">
          <Link className="btn-primary" to={`/words?class=${p.classId}`}><Icon name="plus" className="h-5 w-5" />{t('game.createSet')}</Link>
          {allSets.length > 0 && <button className="btn-soft" onClick={() => setShowAll(true)}>{t('game.useLibrary')}</button>}
        </div>}>{t('game.noSets')}</Empty>
      ) : (
        <>
          <div className="card mb-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="label !mb-0 flex-1">{t('game.wordSet')}</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-500"><input type="checkbox" className="accent-brand-700" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{t('game.allSets')}</label>
            </div>
            <select className="input" value={set?.id ?? ''} onChange={(e) => setSetId(Number(e.target.value))}>
              {sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {set && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <span>{t('words.countN', { n: words.length })}</span>
                {review.length > 0 && <Badge color="amber">{t('game.reviewN', { n: review.length })}</Badge>}
                <Link to={`/words/${set.id}`} className="ms-auto font-semibold text-brand-700 dark:text-brand-300">{t('game.editWords')}</Link>
              </div>
            )}
            {review.length > 0 && (
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-brand-700" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} />{t('game.onlyReview', { n: review.length })}</label>
            )}
          </div>

          <p className="section-title !mt-0">{t('game.chooseGame')}</p>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {GAMES.map((g) => {
              const a = availability(g.type, items);
              return (
                <button key={g.type} onClick={() => a.ok && setGame(g.type)} disabled={!a.ok}
                  className={`flex min-h-[86px] flex-col items-start gap-1 rounded-2xl border p-3 text-start transition ${game === g.type ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-950' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'} ${a.ok ? '' : 'opacity-50'}`}>
                  <span className="text-2xl">{g.icon}</span>
                  <span className="text-sm font-semibold leading-tight">{t(`game.${g.type}`)}</span>
                  <span className="text-[11px] leading-tight text-slate-500">{a.ok ? t(`game.desc.${g.type}`) : t(`game.needs.${a.missing ?? 'definition'}`)}</span>
                </button>
              );
            })}
          </div>

          <div className="card mb-4 space-y-3">
            <div>
              <span className="label">{t('game.mode')}</span>
              <Segmented<GameMode> value={effectiveMode} onChange={setMode} options={[
                { value: 'picker', label: t('game.modePicker') },
                ...(activeGroups ? [{ value: 'team' as GameMode, label: t('game.modeTeam') }] : []),
                { value: 'warmup', label: t('game.modeWarmup') },
              ]} />
              <p className="mt-1 text-xs text-slate-500">{t(`game.modeHint.${effectiveMode}`)}{!activeGroups && ` ${t('game.teamNeedsGroups')}`}</p>
            </div>
            {!GAMES.find((g) => g.type === game)!.board && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Choice label={t('game.questions')} value={count} onChange={setCount} options={[[5, '5'], [10, '10'], [15, '15'], [0, t('game.all')]]} />
                <Choice label={t('game.timePer')} value={timePer} onChange={setTimePer} options={[[0, t('game.off')], [15, '15 s'], [30, '30 s'], [60, '60 s']]} />
                <Choice label={t('game.reveal')} value={autoReveal ? 1 : 0} onChange={(v) => setAutoReveal(v === 1)} options={[[1, t('game.revealAuto')], [0, t('game.revealTap')]]} />
                {game === 'flash' && <Choice label={t('game.direction')} value={reverse ? 1 : 0} onChange={(v) => setReverse(v === 1)} options={[[0, t('game.wordToMeaning')], [1, t('game.meaningToWord')]]} />}
              </div>
            )}
          </div>

          <button className="btn-primary h-14 w-full text-lg" onClick={() => startGame()} disabled={!avail.ok || !set}>
            <Icon name="play" className="h-6 w-6" />{t('game.start')}
          </button>
          {!avail.ok && <p className="mt-2 text-center text-sm text-amber-700">{t(`game.needs.${avail.missing ?? 'definition'}`)}</p>}
        </>
      )}
    </div>
  );
}

function Choice({ label, value, onChange, options }: { label: string; value: number; onChange: (v: number) => void; options: [number, string][] }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => <button key={v} className={value === v ? 'chip-on' : 'chip-off'} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  );
}

/**
 * End of the game. For the class (projector-safe): team scores, class % correct and words to review,
 * never names. For the teacher only: each student's answers.
 */
function EndScreen({ p, run, onAgain, onReview, onDone }: { p: ToolProps; run: Running; onAgain: () => void; onReview: (keys: string[]) => void; onDone: () => void }) {
  const { t } = useT();
  const answered = run.results.filter((r) => r.score !== null);
  const pct = answered.length ? Math.round((answered.reduce((a, r) => a + (r.score ?? 0), 0) / answered.length) * 100) : null;
  const missedKeys = [...new Set(run.results.filter((r) => r.score !== null && r.score < 1).map((r) => r.key))];
  const word = (key: string) => run.pool.find((i) => i.key === key)?.answer ?? key;
  const byStudent = new Map<number, typeof run.results>();
  run.results.forEach((r) => { if (r.studentId !== undefined) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]); });
  const symbol = (s: ResponseScore) => (s === 1 ? '✓' : s === 0.5 ? '½' : s === 0 ? '✗' : '⏭');
  const teamGame = run.mode === 'team' || run.game === 'board' || run.game === 'tictactoe';

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className={`font-bold ${p.projector ? 'text-5xl' : 'text-3xl'}`}>🎉 {t('game.wellDone')}</p>
      {pct !== null && <p className={p.projector ? 'text-3xl' : 'text-xl'}>{t('game.classPct', { p: pct })}</p>}
      {teamGame && (
        <div className="flex flex-wrap justify-center gap-3">
          {[...p.state.teams].sort((a, b) => b.points - a.points).map((team, i) => (
            <div key={team.id} className={`card min-w-[120px] ${i === 0 && team.points > 0 ? 'ring-2 ring-amber-400' : ''}`}>
              <p className="font-semibold">{i === 0 && team.points > 0 ? '🏆 ' : ''}{team.name}</p>
              <p className={`font-bold tabular-nums ${p.projector ? 'text-5xl' : 'text-3xl'}`}>{team.points}</p>
            </div>
          ))}
        </div>
      )}
      {missedKeys.length > 0 && (
        <div className="card w-full max-w-2xl">
          <p className="mb-2 font-semibold">{t('game.wordsToReview')}</p>
          <div className="flex flex-wrap justify-center gap-2" dir="ltr">
            {missedKeys.map((k) => <span key={k} className={`rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200 ${p.projector ? 'text-2xl' : 'text-sm'}`}>{word(k)}</span>)}
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn-primary" onClick={onAgain}><Icon name="refresh" className="h-5 w-5" />{t('game.playAgain')}</button>
        {missedKeys.length > 0 && <button className="btn-tint" onClick={() => onReview(missedKeys)}>{t('game.reviewMissed')}</button>}
        <button className="btn-soft" onClick={onDone}>{t('game.newGame')}</button>
      </div>

      {/* Teacher only: never on the projector. */}
      {!p.projector && byStudent.size > 0 && (
        <div className="card w-full max-w-2xl text-start">
          <p className="mb-1 font-semibold">{t('game.teacherSummary')}</p>
          <p className="mb-2 text-xs text-slate-500">{t('game.teacherSummaryHint')}</p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...byStudent.entries()].map(([sid, rs]) => (
              <li key={sid} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="auto-dir flex-1 truncate font-medium">{p.nameOf(sid)}</span>
                <span dir="ltr" className="text-slate-500">{rs.map((r) => `${word(r.key)} ${symbol(r.score)}`).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!p.projector && run.mode === 'team' && <p className="text-xs text-slate-500">{t('game.pointsHint')}</p>}
    </div>
  );
}
