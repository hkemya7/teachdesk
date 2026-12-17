import { NavLink, useLocation } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { useT } from '../i18n/useT';
import type { TKey } from '../i18n/en';

const tabs: { to: string; icon: IconName; label: TKey }[] = [
  { to: '/', icon: 'home', label: 'tab.home' },
  { to: '/todo', icon: 'checkCircle', label: 'tab.todo' },
  { to: '/classes', icon: 'users', label: 'tab.classes' },
  { to: '/analysis', icon: 'chart', label: 'tab.analysis' },
  { to: '/settings', icon: 'cog', label: 'tab.settings' },
];

/** Floating bottom tab bar above the iPhone home indicator; the active tab gets a soft pill. */
export function BottomTabs() {
  const { t } = useT();
  // Class Mode is a full-screen classroom tool: no tab bar (it has its own back button).
  const { pathname } = useLocation();
  if (pathname.endsWith('/class-mode')) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))]">
      <ul className="mx-auto flex max-w-xl rounded-[26px] border border-slate-200/80 bg-white/90 p-1.5 shadow-lift backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90">
        {tabs.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink to={tab.to} end={tab.to === '/'}
              className={({ isActive }) => `flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold transition ${isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
              {({ isActive }) => (
                <>
                  <Icon name={tab.icon} className="h-6 w-6" strokeWidth={isActive ? 2.1 : 1.7} />
                  {t(tab.label)}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
