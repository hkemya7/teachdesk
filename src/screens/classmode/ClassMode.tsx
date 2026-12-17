import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/schema';
import { displayName } from '../../db/repo';
import type { ResponseScore } from '../../db/types';
import { Header, PillTabs, Sheet, TipCard } from '../../components/ui';
import { Icon, type IconName } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import type { TKey } from '../../i18n/en';
import { skillLabel } from '../../i18n/skills';
import { useClassAnalysis } from '../../analysis/useAnalysis';
import { focusWeights } from '../../classmode/picker';
import { mmss, useAbsentToday, useClassModeState, useReducedMotion, useTimer } from './state';
import { usePicker } from './usePicker';
import { PickerTool, RESULTS } from './PickerTool';
import { TimerTool } from './TimerTool';
import { GroupsTool } from './GroupsTool';
import { SeatingTool } from './SeatingTool';
import { ScoreTool } from './ScoreTool';
import type { Tool, ToolProps } from './types';
import { GamesTool } from './games/GamesTool';
import type { KeyHandler } from './games/parts';

const TOOLS: { value: Tool; label: TKey; icon: IconName; key: string }[] = [
  { value: 'picker', label: 'cm.picker', icon: 'star', key: 'N' },
  { value: 'games', label: 'cm.games', icon: 'sparkles', key: 'V' },
  { value: 'timer', label: 'cm.timer', icon: 'timer', key: 'T' },
  { value: 'groups', label: 'cm.groups', icon: 'users', key: 'G' },
  { value: 'seating', label: 'cm.seating', icon: 'grid', key: 'S' },
  { value: 'score', label: 'cm.score', icon: 'trophy', key: 'B' },
];

const TOOL_KEY = 'teachdesk.classModeTool';
const readTool = (): Tool => { try { const v = localStorage.getItem(TOOL_KEY); return TOOLS.some((x) => x.value === v) ? (v as Tool) : 'picker'; } catch { return 'picker'; } };
const saveTool = (v: Tool) => { try { localStorage.setItem(TOOL_KEY, v); } catch { /* private mode */ } };

/** Old address /classes/:id/picker now opens Class Mode. */
export function PickerRedirect() {
  const { classId } = useParams();
  return <Navigate to={`/classes/${classId}/class-mode`} replace />;
}

/**
 * Class Mode: the tools a teacher uses during the lesson (name picker, timer, groups, seating chart,
 * scoreboard), with a full-screen projector view. The projector view never shows marks, results,
 * notes, behavior tags or incidents.
 */
export function ClassMode() {
  const { classId } = useParams();
  const cid = Number(classId);
  const { t, lang } = useT();
  const nav = useNavigate();
  const cls = useLiveQuery(() => db.classes.get(cid).then((c) => c ?? null), [cid]);
  const students = useLiveQuery(() => db.students.where('classId').equals(cid).sortBy('name'), [cid]);
  const groupSets = useLiveQuery(() => db.groupSets.where('classId').equals(cid).reverse().sortBy('createdAt'), [cid]) ?? [];
  const skills = useLiveQuery(() => db.skills.orderBy('order').toArray(), []) ?? [];
  const absent = useAbsentToday(cid);
  const analysis = useClassAnalysis(cid);
  const { state, update } = useClassModeState(cid);
  const reduced = useReducedMotion();

  // Links from a word set ("Play", "Reteach these words") open the games with that set.
  const [search] = useSearchParams();
  const gamesStart = useMemo(() => ({
    setId: Number(search.get('set')) || undefined,
    wordIds: (search.get('words') ?? '').split(',').map(Number).filter(Boolean),
  }), [search]);
  const [tool, setToolState] = useState<Tool>(() => { const q = search.get('tool'); return q === 'games' || q === 'timer' ? q : readTool(); });
  const gameKeys = useRef<KeyHandler | null>(null);
  const setTool = useCallback((v: Tool) => { setToolState(v); saveTool(v); }, []);
  const [projector, setProjector] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skipAbsent, setSkipAbsent] = useState(true);
  const [mode, setMode] = useState<'one' | 'many' | 'team'>('one');
  const [count, setCount] = useState(3);

  // Focus skill: students weak in "today's skill" are picked a bit more often (never shown on screen).
  const weights = useMemo(() => {
    if (!state?.focus || !state.skillId || !analysis) return undefined;
    const weak = [...analysis.byStudent.entries()].filter(([, sc]) => sc.some((x) => x.skillId === state.skillId && x.band === 'weakness')).map(([id]) => id);
    return focusWeights(weak);
  }, [state?.focus, state?.skillId, analysis]);

  const timer = useTimer(state?.sound ?? true);
  // "3 min" from the Today card opens Class Mode with ?tool=timer&timer=180: start it straight away (once).
  const autoTimer = useRef(Number(search.get('timer')) || 0);
  useEffect(() => {
    if (autoTimer.current > 0) { timer.start(Math.min(autoTimer.current, 99 * 60)); autoTimer.current = 0; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const picker = usePicker({ classId: cid, students: students ?? [], absent, skipAbsent, weights, sound: state?.sound ?? true, reduced, skillId: state?.skillId, lang });
  const activeSet = groupSets.find((g) => g.id === state?.activeGroupSetId);
  const pickMode = mode === 'team' && !activeSet ? 'one' : mode;
  const doPick = useCallback(() => (pickMode === 'team' && activeSet ? picker.pickTeam(activeSet.groups) : picker.pick(pickMode === 'many' ? count : 1)), [pickMode, activeSet, picker, count]);

  // ── Projector (full screen) ──
  const enterProjector = useCallback(() => {
    setProjector(true);
    document.documentElement.requestFullscreen?.().catch(() => { /* not available (e.g. iPhone): the in-app view is used */ });
  }, []);
  const exitProjector = useCallback(() => {
    setProjector(false);
    if (document.fullscreenElement) void document.exitFullscreen?.();
  }, []);
  useEffect(() => {
    // Leaving full screen with the browser's own Esc also leaves projector mode.
    const on = () => { if (!document.fullscreenElement) setProjector(false); };
    document.addEventListener('fullscreenchange', on);
    return () => { document.removeEventListener('fullscreenchange', on); if (document.fullscreenElement) void document.exitFullscreen?.(); };
  }, []);

  // In projector mode the top bar hides after 3 seconds without mouse or touch.
  const [barVisible, setBarVisible] = useState(true);
  const idle = useRef<number>();
  useEffect(() => {
    if (!projector) { setBarVisible(true); return; }
    const wake = () => {
      setBarVisible(true);
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => setBarVisible(false), 3000);
    };
    wake();
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    return () => { window.removeEventListener('pointermove', wake); window.removeEventListener('pointerdown', wake); window.clearTimeout(idle.current); };
  }, [projector]);

  // ── Keyboard shortcuts ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"]')) return; // a sheet is open: it handles its own keys
      // A running game handles its own keys first (Space = pick / next, 1 2 3 P = mark, R = reveal…).
      if (tool === 'games' && gameKeys.current?.(e.key.toLowerCase())) { e.preventDefault(); return; }
      // In the games, picker keys never act on their own (the game decides what Space and 1–3 mean).
      if (tool === 'games' && [' ', '1', '2', '3', 'p'].includes(e.key.toLowerCase())) return;
      const k = e.key.toLowerCase();
      const score = (s: ResponseScore) => { if (picker.activeIndex >= 0) { e.preventDefault(); void picker.record(picker.activeIndex, s); } };
      if (k === ' ') {
        e.preventDefault();
        if (tool === 'timer') timer.toggle();
        else if (tool === 'picker' || tool === 'seating') doPick();
        else { setTool('picker'); doPick(); }
      } else if (k === '1') score(RESULTS[0].score);
      else if (k === '2') score(RESULTS[1].score);
      else if (k === '3') score(RESULTS[2].score);
      else if (k === 'p') score(null);
      else if (k === 't') { if (tool === 'timer') timer.toggle(); else setTool('timer'); }
      else if (k === 'g') setTool('groups');
      else if (k === 's') setTool('seating');
      else if (k === 'b') setTool('score');
      else if (k === 'n') setTool('picker');
      else if (k === 'v') setTool('games');
      else if (k === 'f') (projector ? exitProjector : enterProjector)();
      else if (k === 'escape') { if (projector) exitProjector(); else nav(`/classes/${cid}`); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, timer, doPick, picker, projector, enterProjector, exitProjector, nav, cid, setTool]);

  if (cls === undefined || !students || !state) return null;
  if (cls === null) return <Navigate to="/classes" replace />;

  const nameOf = (id: number) => { const s = students.find((x) => x.id === id); return s ? displayName(s, lang) : '—'; };
  const props: ToolProps = { classId: cid, students, absent, skipAbsent, projector, state, update, timer, picker, byStudent: analysis?.byStudent, groupSets, nameOf };
  const timerChip = timer.running && tool !== 'timer' && (
    <button className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 font-bold tabular-nums ${timer.left <= 10 ? 'bg-amber-500 text-white' : 'bg-brand-700 text-white dark:bg-brand-500 dark:text-brand-950'} ${projector ? 'text-2xl' : 'text-sm'}`}
      onClick={() => setTool('timer')} aria-label={t('cm.timer')}>
      <Icon name="timer" className={projector ? 'h-6 w-6' : 'h-4 w-4'} />{mmss(timer.left)}
    </button>
  );
  const body = (
    <>
      {tool === 'picker' && <PickerTool {...props} mode={pickMode} setMode={setMode} count={count} setCount={setCount} />}
      {tool === 'timer' && <TimerTool {...props} />}
      {tool === 'groups' && <GroupsTool {...props} />}
      {tool === 'seating' && <SeatingTool {...props} onPick={() => picker.pick(1)} />}
      {tool === 'score' && <ScoreTool {...props} />}
      {/* Games stay mounted, so a game in progress survives switching to the timer or scoreboard. */}
      <div className={tool === 'games' ? '' : 'hidden'}><GamesTool {...props} keys={gameKeys} start={gamesStart} /></div>
      {!students.length && <p className="mt-6 text-center text-sm text-slate-500">{t('student.empty')}</p>}
    </>
  );
  const settings = (
    <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={t('cm.settings')}>
      <label className="mb-4 block">
        <span className="label">{t('cm.todaySkill')}</span>
        <select className="input" value={state.skillId ?? ''} onChange={(e) => update({ skillId: e.target.value ? Number(e.target.value) : undefined, ...(e.target.value ? {} : { focus: false }) })}>
          <option value="">{t('cm.noSkill')}</option>
          {skills.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{skillLabel(s, lang)}{s.ccStandard ? ` (${s.ccStandard})` : ''}</option>)}
        </select>
        <span className="mt-1 block text-xs text-slate-500">{t('cm.todaySkillHint')}</span>
      </label>
      {/* The focus option explains who is weighted, so it is hidden while the class can see the screen. */}
      {!projector && <Toggle checked={state.focus} disabled={!state.skillId} onChange={(v) => update({ focus: v })} label={t('cm.focus')} hint={t('cm.focusHint')} />}
      <Toggle checked={skipAbsent} onChange={setSkipAbsent} label={t('picker.skipAbsent', { n: absent.length })} />
      <Toggle checked={state.sound} onChange={(v) => update({ sound: v })} label={t('cm.sound')} />
      <p className="section-title">{t('cm.shortcuts')}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {([['Space', 'cm.kPick'], ['1 / 2 / 3', 'cm.kResult'], ['P', 'cm.pass'], ['T', 'cm.timer'], ['G', 'cm.groups'], ['S', 'cm.seating'], ['B', 'cm.score'], ['N', 'cm.picker'], ['V', 'cm.games'], ['F', 'cm.projector'], ['Esc', 'cm.kExit']] as [string, TKey][]).map(([k, label]) => (
          <div key={k} className="flex items-center gap-2"><kbd className="min-w-[64px] rounded-lg bg-slate-100 px-2 py-0.5 text-center text-xs font-semibold dark:bg-slate-800">{k}</kbd><span>{t(label)}</span></div>
        ))}
      </div>
    </Sheet>
  );

  // One tree for both views: switching to the projector only changes classes and the top bar, so the
  // open tool keeps its state (new groups, seating edits, picked names).
  return (
    <>
      <div className={projector ? 'fixed inset-0 z-[55] overflow-y-auto bg-white text-slate-950 dark:bg-black dark:text-white' : ''}>
        {projector ? (
          <div className={`sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-white/90 px-4 py-2 backdrop-blur transition-opacity duration-500 dark:bg-black/80 ${barVisible ? '' : 'pointer-events-none opacity-0'}`}>
            <span className="me-2 text-lg font-bold">{cls.name}</span>
            {TOOLS.map((x) => (
              <button key={x.value} onClick={() => setTool(x.value)} className={tool === x.value ? 'chip-on' : 'chip-off'} aria-label={t(x.label)}>
                <Icon name={x.icon} className="h-5 w-5" /><span className="hidden md:inline">{t(x.label)}</span>
              </button>
            ))}
            <span className="flex-1" />
            {timerChip}
            <button className="btn-icon" onClick={() => setSettingsOpen(true)} aria-label={t('cm.settings')}><Icon name="cog" /></button>
            <button className="btn-soft !min-h-[40px]" onClick={exitProjector}><Icon name="x" className="h-5 w-5" />{t('cm.exitProjector')}</button>
          </div>
        ) : (
          <Header back={`/classes/${cid}`} title={t('cm.title')} subtitle={`${cls.name} · ${t('classes.count', { n: students.length })}`}
            actions={<>
              {timerChip}
              <button className="btn-icon" onClick={() => setSettingsOpen(true)} aria-label={t('cm.settings')}><Icon name="cog" className="h-5 w-5" /></button>
              <button className="btn-tint !min-h-[40px] !px-3 text-sm" onClick={enterProjector} title={`${t('cm.projector')} (F)`}>
                <Icon name="present" className="h-5 w-5" /><span className="hidden sm:inline">{t('cm.projector')}</span>
              </button>
            </>} />
        )}
        <main className={projector ? 'mx-auto w-full max-w-6xl px-4 pb-10 pt-4 text-lg' : 'mx-auto w-full max-w-5xl animate-rise px-4 pb-12 pt-4'}>
          {!projector && <TipCard id="class-mode" title={t('tips.classMode.title')}>{t('tips.classMode.body')}</TipCard>}
          {!projector && (
            <div className="mb-4">
              <PillTabs<Tool> value={tool} onChange={setTool} options={TOOLS.map((x) => ({ value: x.value, label: t(x.label), icon: x.icon }))} />
            </div>
          )}
          {body}
        </main>
      </div>
      {settings}
    </>
  );
}

function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`mb-3 flex items-start gap-3 ${disabled ? 'opacity-50' : ''}`}>
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-700" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}
