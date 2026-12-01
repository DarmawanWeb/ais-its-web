import { ROLE_LABELS, type Role } from '@darmawanweb/ais-its-contracts/auth';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { problemMessage } from '@/shared/api/problem-copy';
import { toApiProblem } from '@/shared/api/problem';
import { sharedKeys } from '@/shared/api/query-keys';
import { safeRedirect } from '@/shared/auth/paths';
import {
  exitViewAs,
  getAccessToken,
  refreshAccessToken,
  SessionEndedError,
} from '@/shared/auth/session';
import { useAppLanguage } from '@/shared/i18n';
import { toast } from '@/shared/ui/sonner';

/** Where this tab was when the view started (sessionStorage: per tab, survives a reload). */
const RETURN_KEY = 'ais-view-as:return';

export function rememberViewAsReturn(path: string): void {
  try {
    window.sessionStorage.setItem(RETURN_KEY, path);
  } catch {
    // storage blocked: the exit stays on the current page
  }
}

function takeViewAsReturn(): string | null {
  try {
    const path = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return path;
  } catch {
    return null;
  }
}

const VIEW_AS_PROBLEMS = new Set([
  'VIEW_AS_ACTIVE',
  'VIEW_AS_NOT_ACTIVE',
  'ORGANIZATION_NOT_FOUND',
  'ROLE_NOT_GRANTABLE',
  'PLATFORM_ADMIN_REQUIRED',
  'ACCOUNT_DISABLED',
]);

/**
 * Message of a failed view-as call: the auth service's view-as codes, a 404 of an auth service
 * that does not know view-as yet (0.2.1 replicas during a rollout), else the shared copy.
 */
export function viewAsProblemMessage(t: TFunction, error: unknown): string {
  const problem = toApiProblem(error);
  if (VIEW_AS_PROBLEMS.has(problem.code)) return t(`viewAs.problems.${problem.code}`);
  if (problem.status === 404 && problem.code === 'NOT_FOUND') return t('viewAs.problems.NOT_FOUND');
  return problemMessage(t, error);
}

/** Localized label of a role (contracts ROLE_LABELS). */
export function useRoleLabel(): (role: Role | null | undefined) => string {
  const locale = useAppLanguage();
  return useCallback((role) => (role ? ROLE_LABELS[role][locale] : ''), [locale]);
}

/** Moves focus to the content area (the element that had it may be gone). */
export function focusMainContent(): void {
  document.getElementById('main-content')?.focus({ preventScroll: true });
}

/**
 * Leaves the view (POST /auth/view-as/exit): adopts the super admin's own token (the session
 * layer resets the caches and the realtime connection follows the new roles), refreshes /me and
 * goes back to the page the view started from.
 */
export function useExitViewAs(): { exit: () => Promise<void>; exiting: boolean } {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [exiting, setExiting] = useState(false);

  const exit = useCallback(async () => {
    setExiting(true);
    try {
      await exitViewAs();
      void queryClient.invalidateQueries({ queryKey: sharedKeys.me });
      toast.success(t('viewAs.exited'));
      const back = takeViewAsReturn();
      if (back) void navigate(safeRedirect(back));
      focusMainContent();
    } catch (error) {
      // Signed out meanwhile: the login page takes over.
      if (error instanceof SessionEndedError) return;
      if (toApiProblem(error).code === 'VIEW_AS_NOT_ACTIVE') {
        // The view ended elsewhere (another tab): adopt the session's own token.
        takeViewAsReturn();
        await refreshAccessToken(getAccessToken());
        void queryClient.invalidateQueries({ queryKey: sharedKeys.me });
        toast.info(t('viewAs.problems.VIEW_AS_NOT_ACTIVE'));
        return;
      }
      toast.error(t('viewAs.exitFailed'), { description: viewAsProblemMessage(t, error) });
    } finally {
      setExiting(false);
    }
  }, [navigate, queryClient, t]);

  return { exit, exiting };
}
