import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Eye, LogOut, Search, TriangleAlert } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { useOrganizationsControllerList } from '@/shared/api/generated/auth/organizations/organizations';
import { toApiProblem } from '@/shared/api/problem';
import { sharedKeys } from '@/shared/api/query-keys';
import { viewAsRolesFor, type ViewAsRole } from '@/shared/auth/auth-api';
import { useSession } from '@/shared/auth/hooks';
import { HOME_PATH } from '@/shared/auth/paths';
import { permissionsOfRoles, satisfies } from '@/shared/auth/permissions';
import { SessionEndedError, sessionStore, startViewAs } from '@/shared/auth/session';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { cn } from '@/shared/lib/utils';
import { useViewAsDialog, type ViewAsOrganization } from '@/shared/stores/view-as-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { RadioGroup, RadioGroupItem } from '@/shared/ui/radio-group';
import { Spinner } from '@/shared/ui/spinner';
import { toast } from '@/shared/ui/sonner';

import { useRouteHandle } from './route-handle';
import { VIEW_AS_BANNER_ID } from './view-as-banner';
import {
  rememberViewAsReturn,
  useExitViewAs,
  useRoleLabel,
  viewAsProblemMessage,
} from './use-view-as';

/** The least privileged role: a preview changes real data, so nothing writes by default. */
const DEFAULT_ROLE: ViewAsRole = 'viewer';

/**
 * "View as" (POST /auth/view-as): a super admin picks an organization and one of its roles and
 * sees the platform as that role until they exit. Rendered once by the app shell and opened
 * through `openViewAsDialog` (user menu, command palette, admin organization list).
 */
export function ViewAsDialog() {
  const open = useViewAsDialog((state) => state.open);
  const preset = useViewAsDialog((state) => state.organization);
  const close = useViewAsDialog((state) => state.close);
  const { isPlatformAdmin, isViewingAs } = useSession();
  // Only a super admin's own token may start a view (a view's token is no platform admin): the
  // dialog closes as soon as the session is a view (started here or in another tab).
  const available = isPlatformAdmin && !isViewingAs;

  useEffect(() => {
    if (open && !available) close();
  }, [open, available, close]);

  return (
    <Dialog open={open && available} onOpenChange={(next) => !next && close()}>
      {open && available && (
        <DialogContent
          className="sm:max-w-xl"
          data-testid="view-as-dialog"
          onCloseAutoFocus={(event) => {
            // Closed because the view started (the store already holds its token): the banner
            // tells where the session is now and how to leave; otherwise focus goes back.
            const { viewAs, claims } = sessionStore.getState();
            if (!viewAs && !claims?.actor) return;
            event.preventDefault();
            document.getElementById(VIEW_AS_BANNER_ID)?.focus({ preventScroll: true });
          }}
        >
          <ViewAsForm key={preset?.id ?? 'none'} preset={preset} onDone={close} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function ViewAsForm({ preset, onDone }: { preset: ViewAsOrganization | null; onDone: () => void }) {
  const { t } = useTranslation();
  const roleLabel = useRoleLabel();
  const navigate = useNavigate();
  const location = useLocation();
  const handle = useRouteHandle();
  const queryClient = useQueryClient();
  const { exit, exiting } = useExitViewAs();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [organization, setOrganization] = useState<ViewAsOrganization | null>(preset);
  const [role, setRole] = useState<ViewAsRole>(DEFAULT_ROLE);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // GET /organizations (super admins; pages of at most 100, the search finds the others).
  const organizations = useOrganizationsControllerList(
    { page: 1, pageSize: 100, ...(term ? { search: term } : {}) },
    { query: { staleTime: 60_000, placeholderData: keepPreviousData } },
  );
  const options = useMemo(() => {
    const list: ViewAsOrganization[] = (organizations.data?.data ?? []).map((org) => ({
      id: org.id,
      name: org.name,
      kind: org.kind,
    }));
    // The chosen organization stays visible whatever the search shows.
    if (organization && !list.some((org) => org.id === organization.id)) list.unshift(organization);
    return list;
  }, [organizations.data, organization]);

  const roles = viewAsRolesFor(organization?.kind);
  // Authority exists only in authorities: never send a role the organization cannot have.
  const chosenRole = roles.includes(role) ? role : DEFAULT_ROLE;
  const problemCode = error ? toApiProblem(error).code : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!organization || pending) return;
    setPending(true);
    setError(null);
    const from = `${location.pathname}${location.search}${location.hash}`;
    try {
      const answer = await startViewAs({ orgId: organization.id, role: chosenRole });
      rememberViewAsReturn(from);
      void queryClient.invalidateQueries({ queryKey: sharedKeys.me });
      toast.success(
        t('viewAs.started', {
          org: answer.viewAs?.orgName ?? organization.name,
          role: roleLabel(chosenRole),
        }),
        { description: t('viewAs.banner.note') },
      );
      onDone();
      // Stay on the page when the viewed role may open it; otherwise go home (every role may).
      const granted = permissionsOfRoles(sessionStore.getState().claims?.roles);
      if (!handle.permissions.every((requirement) => satisfies(granted, requirement))) {
        void navigate(HOME_PATH);
      }
    } catch (failure) {
      if (failure instanceof SessionEndedError) {
        onDone();
        return;
      }
      setError(failure);
      if (toApiProblem(failure).code === 'ORGANIZATION_NOT_FOUND') void organizations.refetch();
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-5">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Eye className="size-5 text-primary" aria-hidden />
          {t('viewAs.title')}
        </DialogTitle>
        <DialogDescription>{t('viewAs.description')}</DialogDescription>
      </DialogHeader>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t('viewAs.organization')}</legend>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t('viewAs.searchOrganizations')}
            placeholder={t('viewAs.searchOrganizations')}
            className="pl-8"
          />
        </div>
        <div
          className="max-h-56 min-h-24 overflow-y-auto rounded-lg border bg-background/40"
          aria-busy={organizations.isFetching}
        >
          {organizations.isPending ? (
            <p className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
              <Spinner /> {t('viewAs.loadingOrganizations')}
            </p>
          ) : organizations.isError && options.length === 0 ? (
            <p className="px-3 py-4 text-sm text-danger">{t('viewAs.organizationsFailed')}</p>
          ) : options.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">{t('viewAs.noOrganizations')}</p>
          ) : (
            <RadioGroup
              value={organization?.id ?? ''}
              onValueChange={(id) => {
                setOrganization(options.find((org) => org.id === id) ?? null);
                setError(null);
              }}
              aria-label={t('viewAs.organization')}
              className="gap-0 p-1"
            >
              {options.map((org) => (
                <Label
                  key={org.id}
                  htmlFor={`view-as-org-${org.id}`}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 font-normal hover:bg-accent/50',
                    organization?.id === org.id && 'bg-primary/10',
                  )}
                >
                  <RadioGroupItem id={`view-as-org-${org.id}`} value={org.id} />
                  <span className="min-w-0 flex-1 truncate text-sm">{org.name}</span>
                  {org.kind && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {t(`viewAs.orgKinds.${org.kind}`, { defaultValue: org.kind })}
                    </span>
                  )}
                </Label>
              ))}
            </RadioGroup>
          )}
        </div>
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-2" disabled={!organization}>
        <legend className="mb-2 text-sm font-medium">{t('viewAs.role')}</legend>
        {organization ? (
          <RadioGroup
            value={chosenRole}
            onValueChange={(next) => {
              setRole(next as ViewAsRole);
              setError(null);
            }}
            aria-label={t('viewAs.role')}
            className="grid gap-2 sm:grid-cols-2"
          >
            {roles.map((option) => (
              <Label
                key={option}
                htmlFor={`view-as-role-${option}`}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg border bg-background/40 p-3 font-normal hover:bg-accent/40',
                  chosenRole === option && 'border-primary/60 bg-primary/8',
                )}
              >
                <RadioGroupItem id={`view-as-role-${option}`} value={option} className="mt-0.5" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-medium">{roleLabel(option)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t(`viewAs.roleHints.${option}`)}
                  </span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        ) : (
          <p className="text-sm text-muted-foreground">{t('viewAs.chooseOrganization')}</p>
        )}
        {organization && organization.kind !== 'authority' && (
          <p className="text-xs text-muted-foreground">{t('viewAs.authorityHint')}</p>
        )}
      </fieldset>

      <Alert variant="warning">
        <TriangleAlert aria-hidden />
        <AlertDescription>{t('viewAs.realChanges')}</AlertDescription>
      </Alert>

      {error !== null && (
        <Alert variant="destructive" data-testid="view-as-error">
          <TriangleAlert aria-hidden />
          <AlertTitle>{t('viewAs.failed')}</AlertTitle>
          <AlertDescription>
            <p>{viewAsProblemMessage(t, error)}</p>
            {problemCode === 'VIEW_AS_ACTIVE' && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={exiting}
                onClick={() => void exit().then(() => setError(null))}
              >
                {exiting ? <Spinner /> : <LogOut aria-hidden />}
                {t('viewAs.exitCurrent')}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('actions.cancel')}
        </Button>
        <Button type="submit" disabled={!organization || pending} data-testid="view-as-start">
          {pending ? <Spinner /> : <Eye aria-hidden />}
          {pending ? t('viewAs.starting') : t('viewAs.start')}
        </Button>
      </DialogFooter>
    </form>
  );
}
