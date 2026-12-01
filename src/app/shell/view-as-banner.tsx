import { Eye, LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useActiveView } from '@/shared/auth/hooks';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';

import { useExitViewAs, useRoleLabel } from './use-view-as';

/** Id of the banner: the view-as dialog moves focus there once the view started. */
export const VIEW_AS_BANNER_ID = 'view-as-banner';

/**
 * Persistent strip above the top bar while a super admin views the platform as an organization
 * role: which role of which organization, that changes are real, and the way back. Everything
 * else in the shell follows the view's token (sidebar, pages, actions, realtime rooms).
 */
export function ViewAsBanner() {
  const { t } = useTranslation();
  const view = useActiveView();
  const roleLabel = useRoleLabel();
  const { exit, exiting } = useExitViewAs();
  if (!view) return null;

  return (
    <section
      id={VIEW_AS_BANNER_ID}
      tabIndex={-1}
      aria-label={t('viewAs.banner.label')}
      data-testid="view-as-banner"
      className="flex h-10 shrink-0 items-center gap-2 bg-warning px-3 text-warning-foreground outline-none sm:gap-3 sm:px-4 lg:px-6"
    >
      <Eye className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 truncate text-sm">
        <span className="font-semibold">
          {t('viewAs.banner.viewing', { role: roleLabel(view.role) })}
        </span>
        <span aria-hidden> · </span>
        <span data-testid="view-as-organization">
          {view.orgName ?? t('viewAs.banner.unknownOrganization')}
        </span>
        {/* A view is the real role, not a read-only preview (auth openapi): always said, shown
            from md on (it truncates first), read out below md. */}
        <span className="sr-only opacity-90 md:not-sr-only"> — {t('viewAs.banner.note')}</span>
      </p>
      <Button
        size="xs"
        onClick={() => void exit()}
        disabled={exiting}
        className="shrink-0 bg-warning-foreground text-warning shadow-xs hover:bg-warning-foreground/90 focus-visible:ring-warning-foreground/50"
        data-testid="view-as-exit"
        // Phones show the short label (the role and organization keep the room); the name stays
        // the full one, which starts with it (WCAG 2.5.3).
        aria-label={t('viewAs.banner.exit')}
      >
        {exiting ? <Spinner /> : <LogOut aria-hidden />}
        <span className="sm:hidden">
          {exiting ? t('viewAs.banner.exiting') : t('viewAs.banner.exitShort')}
        </span>
        <span className="hidden sm:inline">
          {exiting ? t('viewAs.banner.exiting') : t('viewAs.banner.exit')}
        </span>
      </Button>
    </section>
  );
}
