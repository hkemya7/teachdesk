import { useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../../db/schema';
import type { Test } from '../../db/types';
import type { ClassData } from '../../analysis/engine';
import { useThresholds } from '../../analysis/useAnalysis';
import { anonymizeReport, buildTestReport, levelLabel, PLAN_STEPS, reportToText, type AiReportView, type Level } from '../../analysis/testReport';
import { useSettings } from '../../db/settings';
import { Badge, Segmented, toast } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n/useT';
import type { AiErrorKind } from '../../ai/anthropic';

const LEVEL_STYLE: Record<Level, { bar: string; chip: string; dot: string }> = {
  above: { bar: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200', dot: 'bg-emerald-500' },
  at: { bar: 'bg-amber-400', chip: 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200', dot: 'bg-amber-400' },
  below: { bar: 'bg-rose-500', chip: 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200', dot: 'bg-rose-500' },
};

/**
 * Written report for one test: levels, skills, action plan for below-level students and a note on
 * every student under 70%. Built in (offline) — plus an optional AI-written version.
 */
export function TestReportCard({ test, data, className, classId }: { test: Test; data: ClassData; className: string; classId: number }) {
  const { t, lang } = useT();
  const th = useThresholds();
  const { aiEnabled, aiKey, aiModel } = useSettings();
  const strategies = useLiveQuery(() => db.strategies.toArray(), []) ?? [];
  const report = useMemo(() => buildTestReport(data, test, th, lang, strategies, className), [data, test, th, lang, strategies, className]);
  const [view, setView] = useState<'built' | 'ai'>(test.aiReport ? 'ai' : 'built');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AiErrorKind | null>(null);

  // The saved AI report, with names matched on this device.
  const ai: AiReportView | null = test.aiReport ? {
    summary: test.aiReport.summary, levels: test.aiReport.levels, skillFindings: test.aiReport.skillFindings, actionPlan: test.aiReport.actionPlan,
    notes: test.aiReport.notes.map((n) => ({ ...n, name: report.students.find((s) => s.studentId === n.studentId)?.name ?? '—' })),
  } : null;
  const showAi = view === 'ai' && !!ai;

  if (!report.taken) return null;
  const total = report.taken;
  const text = () => reportToText(report, lang, th, showAi ? ai : null);

  const copy = async () => { try { await navigator.clipboard.writeText(text()); toast(t('report.copied')); } catch { toast(t('msg.copyFail')); } };
  const share = async () => { if (navigator.share) { try { await navigator.share({ title: `${report.title} — ${report.className}`, text: text() }); } catch { /* closed */ } } else copy(); };

  const writeWithAi = async () => {
    setBusy(true); setError(null);
    try {
      const { runTestReport } = await import('../../ai/anthropic');
      const res = await runTestReport({ apiKey: aiKey, model: aiModel, lang, data: anonymizeReport(report, th) });
      // Swap the codes ("S-04") back to students — this happens only on the device.
      const byCode = new Map(report.students.map((s) => [s.code, s.studentId]));
      const notes = res.studentNotes.flatMap((n) => { const id = byCode.get(n.student.trim()); return id ? [{ studentId: id, note: n.note.replace(/S-\d{2}/g, (c) => report.students.find((s) => s.code === c)?.name ?? c) }] : []; });
      const named = (s: string) => s.replace(/S-\d{2}/g, (c) => report.students.find((x) => x.code === c)?.name ?? c);
      await db.tests.update(test.id!, { aiReport: {
        createdAt: new Date().toISOString(), lang, model: aiModel,
        summary: named(res.summary), levels: named(res.levels), skillFindings: res.skillFindings.map(named), actionPlan: res.actionPlan.map(named), notes,
      } });
      setView('ai');
    } catch (e) {
      setError((e as { kind?: AiErrorKind }).kind ?? 'other');
    } finally { setBusy(false); }
  };

  return (
    <div className="card md:col-span-2">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200"><Icon name="clipboard" className="h-5 w-5" /></span>
        <h2 className="flex-1 text-lg font-bold">{t('report.title')}</h2>
        <button className="btn-icon h-10 w-10" onClick={copy} aria-label={t('report.copy')}><Icon name="copy" className="h-5 w-5" /></button>
        <button className="btn-icon h-10 w-10" onClick={share} aria-label={t('msg.share')}><Icon name="upload" className="h-5 w-5" /></button>
      </div>

      {/* Levels at a glance: one stacked bar, always with written labels and counts. */}
      <div className="mb-2 flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="img"
        aria-label={(['above', 'at', 'below'] as Level[]).map((lv) => `${levelLabel(lang, lv)} ${report.levels[lv].length}`).join(', ')}>
        {(['above', 'at', 'below'] as Level[]).map((lv) => report.levels[lv].length > 0 && (
          <div key={lv} className={`${LEVEL_STYLE[lv].bar} h-full border-e-2 border-white last:border-0 dark:border-slate-900`} style={{ width: `${(report.levels[lv].length / total) * 100}%` }} />
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {(['above', 'at', 'below'] as Level[]).map((lv) => (
          <span key={lv} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${LEVEL_STYLE[lv].dot}`} />{levelLabel(lang, lv)} <b className="tabular-nums">{report.levels[lv].length}</b></span>
        ))}
        {report.failures > 0 && <span className="font-semibold text-rose-600">⚠ {t('report.failing', { n: report.failures, f: th.failBelow })}</span>}
      </div>
      <p className="mb-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {t('report.lead', { n: report.taken, avg: report.avgPct ?? '—', pass: report.passRate ?? '—' })}
        {report.absent > 0 && ` ${t('report.absent', { n: report.absent })}`}
      </p>

      {ai && <div className="mb-3"><Segmented value={view} onChange={setView} options={[{ value: 'built', label: t('report.builtIn') }, { value: 'ai', label: `✨ ${t('report.aiVersion')}` }]} /></div>}

      {showAi ? (
        <div className="space-y-2" dir={test.aiReport!.lang === 'ar' ? 'rtl' : 'ltr'}>
          <Section title={t('report.summary')} open><p className="leading-relaxed">{ai!.summary}</p><p className="mt-2 leading-relaxed">{ai!.levels}</p></Section>
          {ai!.skillFindings.length > 0 && <Section title={t('report.skills')}><ul className="list-disc space-y-1 ps-5">{ai!.skillFindings.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>}
          <Section title={t('report.plan')} open><ol className="list-decimal space-y-1.5 ps-5">{ai!.actionPlan.map((x, i) => <li key={i}>{x}</li>)}</ol></Section>
          <Section title={t('report.notes', { n: th.developingMin })} badge={ai!.notes.length} open>
            <ul className="space-y-2">{ai!.notes.map((n) => (
              <li key={n.studentId} className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <Link to={`/classes/${classId}/students/${n.studentId}`} className="auto-dir font-semibold text-brand-700 dark:text-brand-300">{n.name}</Link>
                <p className="mt-0.5 leading-relaxed">{n.note}</p>
              </li>))}</ul>
          </Section>
          <p className="text-xs text-slate-400">{t('report.aiNote', { m: test.aiReport!.model })}</p>
        </div>
      ) : (
        <div className="space-y-2">
          <Section title={t('report.levels')}>
            {(['above', 'at', 'below'] as Level[]).map((lv) => report.levels[lv].length > 0 && (
              <div key={lv} className="mb-2">
                <p className="mb-1 text-xs font-semibold text-slate-500">{levelLabel(lang, lv)} · {report.levels[lv].length}</p>
                <div className="flex flex-wrap gap-1.5">{report.levels[lv].map((s) => (
                  <Link key={s.studentId} to={`/classes/${classId}/students/${s.studentId}`} className={`rounded-full px-2.5 py-1 text-xs font-medium ${LEVEL_STYLE[lv].chip}`}>
                    <span className="auto-dir">{s.name}</span> <b className="tabular-nums">{Math.round(s.totalPct)}%</b>{s.failing && ' ⚠'}
                  </Link>))}</div>
              </div>
            ))}
          </Section>
          <Section title={t('report.skills')}>
            <ul className="space-y-2">{report.skills.map((s) => (
              <li key={s.skillId}>
                <div className="mb-1 flex text-sm"><span className="flex-1 font-medium">{s.name}</span><span className="tabular-nums text-slate-500">{t('report.mastered', { p: s.masteredPct, a: s.avgPct })}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${s.masteredPct >= th.developingMin ? 'bg-brand-500' : 'bg-rose-500'}`} style={{ width: `${Math.max(3, s.masteredPct)}%` }} /></div>
              </li>))}</ul>
          </Section>
          {report.plan.length > 0 && (
            <Section title={t('report.plan')} badge={report.plan.length} open>
              <ol className="space-y-3">{report.plan.map((p, i) => (
                <li key={p.skillId} className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <p className="font-semibold">{i + 1}. {p.name} <span className="font-normal text-slate-500">· {t('report.studentsN', { n: p.students.length })}</span></p>
                  <p className="auto-dir mt-1 text-xs text-slate-500">{p.students.join(lang === 'ar' ? '، ' : ', ')}</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {p.strategies.map((s) => <li key={s.id} dir="auto">• <b>{s.title}</b>: {s.steps}</li>)}
                    {PLAN_STEPS(lang).map((x) => <li key={x}>• {x}</li>)}
                  </ul>
                </li>))}</ol>
            </Section>
          )}
          {report.notes.length > 0 && (
            <Section title={t('report.notes', { n: th.developingMin })} badge={report.notes.length} open>
              <ul className="space-y-2">{report.notes.map((n) => (
                <li key={n.studentId} className="rounded-2xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <Link to={`/classes/${classId}/students/${n.studentId}`} className="auto-dir font-semibold text-brand-700 dark:text-brand-300">{n.name}</Link>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{n.text}</p>
                </li>))}</ul>
            </Section>
          )}
        </div>
      )}

      {/* AI version */}
      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
        {!aiEnabled ? (
          <p className="text-xs text-slate-500">✨ {t('report.aiOff')} <Link to="/settings/ai" className="font-semibold text-brand-700 underline dark:text-brand-300">{t('ai.settings')}</Link></p>
        ) : !aiKey ? (
          <p className="text-xs text-amber-700">{t('ai.noKey')} <Link to="/settings/ai" className="underline">{t('ai.settings')}</Link></p>
        ) : (
          <>
            <button className="btn-tint w-full" disabled={busy} onClick={writeWithAi}>
              {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />{t('ai.working')}</> : <><Icon name="sparkles" className="h-5 w-5" />{ai ? t('report.aiRewrite') : t('report.aiWrite')}</>}
            </button>
            {error && <p className="mt-2 text-sm text-rose-600">{t(`ai.err.${error}`)}</p>}
            <details className="mt-2 text-xs text-slate-500">
              <summary className="cursor-pointer">{t('ai.whatSent')}</summary>
              <pre dir="ltr" className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-100 p-2 text-[11px] dark:bg-slate-800">{JSON.stringify(anonymizeReport(report, th), null, 2)}</pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, children, open, badge }: { title: string; children: ReactNode; open?: boolean; badge?: number }) {
  return (
    <details open={open} className="group rounded-2xl border border-slate-200/80 px-3 py-2 dark:border-slate-800">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 font-semibold">
        <span className="text-slate-400 transition group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90">›</span>
        <span className="flex-1">{title}</span>
        {badge !== undefined && badge > 0 && <Badge color="red">{badge}</Badge>}
      </summary>
      <div className="pb-2 pt-1 text-sm">{children}</div>
    </details>
  );
}
