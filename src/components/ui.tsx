import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useT } from '../i18n/useT';
import { setSetting, useSettings } from '../db/settings';

/** Screen header with optional back button and right-side actions. Sticks below the notch. */
export function Header({ title, back, actions, subtitle }: { title: ReactNode; back?: boolean | string; actions?: ReactNode; subtitle?: ReactNode }) {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/60 bg-slate-50/85 pt-safe-t backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex min-h-[60px] max-w-5xl items-center gap-1 px-2">
        {back && (
          <button className="btn-icon" aria-label={t('common.back')}
            onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}>
            <Icon name="back" className="h-6 w-6 rtl:rotate-180" />
          </button>
        )}
        <div className={`min-w-0 flex-1 ${back ? '' : 'ps-2'}`}>
          <h1 className="truncate text-[22px] font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="truncate text-xs font-medium text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-0.5">{actions}</div>
      </div>
    </header>
  );
}

/** Scrollable page body with room for the bottom tab bar. */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto w-full max-w-3xl animate-rise px-4 pb-32 pt-4 ${className}`}>{children}</main>;
}

/** Bottom sheet on phones, centered dialog on iPad. */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-[2px] md:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true"
        className="flex max-h-[92vh] w-full animate-rise flex-col rounded-t-[28px] bg-slate-50 shadow-lift dark:bg-slate-900 md:max-w-lg md:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700 md:hidden" />
        <div className="flex items-center gap-2 px-5 pb-2 pt-3">
          <h2 className="flex-1 text-lg font-bold">{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label={t('common.close')}><Icon name="x" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-slate-200 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/** Friendly empty state: a soft icon, a sentence and (optionally) the next step as a button. */
export function Empty({ children, icon = 'note', action }: { children: ReactNode; icon?: IconName; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300">
        <Icon name={icon} className="h-8 w-8" />
      </div>
      <p className="max-w-xs text-sm leading-relaxed text-slate-500">{children}</p>
      {action}
    </div>
  );
}

const badgeColors = {
  gray: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  red: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  blue: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  teal: 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100',
};
export type BadgeColor = keyof typeof badgeColors;

export function Badge({ color = 'gray', children }: { color?: BadgeColor; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeColors[color]}`}>{children}</span>;
}

/** Segmented control, e.g. Academic | Behavior. */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex rounded-2xl bg-slate-200/60 p-1 dark:bg-slate-800/80">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`min-h-[40px] flex-1 rounded-xl px-2 text-sm font-semibold transition ${value === o.value ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Scrollable row of pill tabs with icons (used for the class page). */
export function PillTabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon: IconName; count?: number }[] }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)} className={value === o.value ? 'chip-on' : 'chip-off'}>
          <Icon name={o.icon} className="h-4 w-4" />{o.label}
          {o.count !== undefined && o.count > 0 && <span className={`rounded-full px-1.5 text-[11px] ${value === o.value ? 'bg-white/25' : 'bg-slate-100 dark:bg-slate-800'}`}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Floating "+" button above the tab bar. */
export function Fab({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label}
      className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] end-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-lift transition active:scale-95 dark:bg-brand-500 dark:text-brand-950 md:end-8">
      <Icon name="plus" className="h-7 w-7" strokeWidth={2.2} />
    </button>
  );
}

/** Section heading with an optional icon, count and "See all" link. */
export function SectionTitle({ title, icon, to, count, action }: { title: ReactNode; icon?: IconName; to?: string; count?: number; action?: ReactNode }) {
  const { t } = useT();
  return (
    <div className="section-title">
      {icon && <Icon name={icon} className="h-4 w-4" />}
      <span className="flex-1">{title}</span>
      {count ? <Badge color="amber">{count}</Badge> : null}
      {action}
      {to && <Link to={to} className="text-[13px] font-semibold text-brand-700 dark:text-brand-300">{t('common.seeAll')}</Link>}
    </div>
  );
}

/** A number with a label, e.g. "12 · Students". `tone` colours the number. */
export function StatTile({ value, label, tone = 'default', icon }: { value: ReactNode; label: string; tone?: 'default' | 'good' | 'warn' | 'bad' | 'brand'; icon?: IconName }) {
  const color = { default: 'text-slate-900 dark:text-white', good: 'text-emerald-600 dark:text-emerald-400', warn: 'text-amber-600 dark:text-amber-400', bad: 'text-rose-600 dark:text-rose-400', brand: 'text-brand-700 dark:text-brand-300' }[tone];
  return (
    <div className="card flex flex-col gap-0.5 p-3">
      {icon && <Icon name={icon} className="mb-1 h-4 w-4 text-slate-400" />}
      <div className={`text-2xl font-bold tabular-nums leading-tight ${color}`}>{value}</div>
      <div className="text-[11px] font-medium leading-tight text-slate-500">{label}</div>
    </div>
  );
}

/** Big friendly button with an icon tile, for the Home quick actions. */
export function QuickAction({ to, onClick, icon, label, color }: { to?: string; onClick?: () => void; icon: IconName; label: string; color: string }) {
  const inner = (
    <>
      <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${color}`}><Icon name={icon} className="h-6 w-6" /></span>
      <span className="text-center text-[12px] font-semibold leading-tight text-slate-700 dark:text-slate-200">{label}</span>
    </>
  );
  const cls = 'flex flex-col items-center gap-1.5 rounded-3xl p-2 transition hover:bg-white active:scale-95 dark:hover:bg-slate-900';
  return to ? <Link to={to} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

/**
 * A short tip for first-time use. Tap × to hide it for good (remembered on this device).
 * `id` must be unique per tip.
 */
export function TipCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { dismissedTips } = useSettings();
  const { t } = useT();
  if (dismissedTips.includes(id)) return null;
  return (
    <div className="mb-3 flex gap-3 rounded-3xl border border-amber-200/80 bg-amber-50 p-3.5 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-200/70 text-lg dark:bg-amber-900/70">💡</span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{title}</p>
        <div className="mt-0.5 leading-relaxed opacity-90">{children}</div>
      </div>
      <button className="-me-1 -mt-1 h-8 w-8 shrink-0 rounded-full text-amber-800 hover:bg-amber-200/60 dark:text-amber-200" aria-label={t('tips.hide')}
        onClick={() => setSetting('dismissedTips', [...dismissedTips, id])}>✕</button>
    </div>
  );
}

/** A stable soft colour for a class or student, picked from its name. */
const PALETTE = [
  'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100',
  'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200',
];
export function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Round initials avatar. */
export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const dim = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg' }[size];
  return <span className={`flex shrink-0 items-center justify-center rounded-full font-bold ${dim} ${colorFor(name)}`}>{initials || '?'}</span>;
}

// ── Toast ──
let pushToast: ((msg: string) => void) | null = null;
/** Show a short message at the bottom of the screen. */
export function toast(msg: string) { pushToast?.(msg); }

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  useEffect(() => {
    pushToast = (m) => {
      setMsg(m);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMsg(null), 2400);
    };
    return () => { pushToast = null; };
  }, []);
  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4">
      <div className="animate-rise rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lift dark:bg-white dark:text-slate-900">{msg}</div>
    </div>
  );
}

/** Media query hook, used for iPad split view. */
export function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}
