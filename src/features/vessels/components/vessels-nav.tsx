import { BookOpen, type LucideIcon, Ship } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';

import { cn } from '@/shared/lib/utils';

const ITEMS: { to: string; key: 'fleet' | 'registry'; icon: LucideIcon; end?: boolean }[] = [
  { to: '/vessels', key: 'fleet', icon: Ship, end: true },
  { to: '/vessels/registry', key: 'registry', icon: BookOpen },
];

/** Tabs of the Vessels page: the fleet ("Armada") and the global ship registry ("Registri"). */
export function VesselsNav() {
  const { t } = useTranslation('vessels');
  return (
    <nav aria-label={t('sectionTabs.label')} className="-mx-1 min-w-0 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max items-center gap-1 rounded-xl border bg-surface/70 p-1 shadow-xs">
        {ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                  isActive && 'bg-primary/12 text-primary hover:bg-primary/15 hover:text-primary',
                )
              }
            >
              <item.icon className="size-4" aria-hidden />
              {t(`sectionTabs.${item.key}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
