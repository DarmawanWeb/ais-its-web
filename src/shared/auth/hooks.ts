import type { Permission, Role } from '@darmawanweb/ais-its-contracts/auth';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { sharedKeys } from '@/shared/api/query-keys';

import { authApi, type AuthUser, type Me, type Membership, type ViewAs } from './auth-api';
import {
  claimsCanAccessOrg,
  isPlatformAdminRoles,
  permissionsOfRoles,
  satisfies,
  type PermissionRequirement,
} from './permissions';
import { type SessionEndReason, type SessionStatus, setProfile, useSessionStore } from './session';
import type { SessionClaims } from './token';

export interface SessionView {
  readonly status: SessionStatus;
  readonly isAuthenticated: boolean;
  /** Decoded access token claims (sub, org, roles, email, name, …). */
  readonly claims: SessionClaims | null;
  readonly userId: string | null;
  /** Active organization id. */
  readonly orgId: string | null;
  readonly roles: readonly Role[];
  readonly email: string;
  readonly name: string;
  readonly isPlatformAdmin: boolean;
  readonly user: AuthUser | null;
  readonly memberships: readonly Membership[];
  readonly activeMembership: Membership | null;
  /**
   * A super admin views the platform as an organization role (POST /auth/view-as): the token
   * carries only that role, so `roles`, `isPlatformAdmin` and every permission are the role's.
   */
  readonly isViewingAs: boolean;
  /** Details of the view once the auth service reported them (useActiveView merges the hint). */
  readonly viewAs: ViewAs | null;
  readonly endReason: SessionEndReason | null;
}

const NO_ROLES: readonly Role[] = [];

/** The signed-in user's session (claims from the in-memory access token). */
export function useSession(): SessionView {
  const status = useSessionStore((s) => s.status);
  const claims = useSessionStore((s) => s.claims);
  const user = useSessionStore((s) => s.user);
  const memberships = useSessionStore((s) => s.memberships);
  const viewAs = useSessionStore((s) => s.viewAs);
  const endReason = useSessionStore((s) => s.endReason);
  return useMemo(() => {
    const roles = claims?.roles ?? NO_ROLES;
    const orgId = claims?.org ?? null;
    return {
      status,
      isAuthenticated: status === 'authenticated',
      claims,
      userId: claims?.sub ?? null,
      orgId,
      roles,
      email: claims?.email ?? user?.email ?? '',
      name: claims?.name || user?.name || claims?.email || '',
      isPlatformAdmin: isPlatformAdminRoles(roles),
      user,
      memberships,
      activeMembership: memberships.find((m) => m.orgId === orgId) ?? null,
      isViewingAs: viewAs !== null || !!claims?.actor,
      viewAs,
      endReason,
    };
  }, [status, claims, user, memberships, viewAs, endReason]);
}

/** The view of the session as the banner shows it. */
export interface ActiveView {
  /** The viewed role (the token's only role). */
  readonly role: Role | null;
  readonly orgId: string | null;
  /** Null until the auth service reported the view (only the token's `act` claim told so far). */
  readonly orgName: string | null;
  readonly orgKind: string | null;
  readonly startedAt: string | null;
}

/**
 * The view of a super admin viewing the platform as an organization role, or null: the view the
 * auth service reported (start answer, GET /me, another tab), else what the access token tells
 * (its `act` claim, its only role and organization) until GET /me answers.
 */
export function useActiveView(): ActiveView | null {
  const claims = useSessionStore((s) => s.claims);
  const viewAs = useSessionStore((s) => s.viewAs);
  const memberships = useSessionStore((s) => s.memberships);
  return useMemo(() => {
    if (viewAs) {
      return {
        role: viewAs.role,
        orgId: viewAs.orgId,
        orgName: viewAs.orgName,
        orgKind: viewAs.orgKind,
        startedAt: viewAs.startedAt,
      };
    }
    if (!claims?.actor) return null;
    const membership = memberships.find((m) => m.orgId === claims.org);
    return {
      role: claims.roles[0] ?? null,
      orgId: claims.org,
      orgName: membership?.orgName ?? null,
      orgKind: membership?.orgKind ?? null,
      startedAt: null,
    };
  }, [claims, viewAs, memberships]);
}

/** Every permission of the signed-in user (super_admin: all). */
export function usePermissions(): ReadonlySet<Permission> {
  const roles = useSessionStore((s) => s.claims?.roles);
  return useMemo(() => permissionsOfRoles(roles), [roles]);
}

/** True when the user has the permission (or any of the listed permissions). */
export function usePermission(requirement: PermissionRequirement | undefined): boolean {
  const granted = usePermissions();
  return satisfies(granted, requirement);
}

/** Tenant-private access rule of spec §8.5 for a record owned by `orgId`. */
export function useCanAccessOrg(orgId: string | null | undefined): boolean {
  const claims = useSessionStore((s) => s.claims);
  return claimsCanAccessOrg(claims, orgId ?? null);
}

/** GET /api/v2/me: profile and memberships of the signed-in user. */
export function useMe() {
  const isAuthenticated = useSessionStore((s) => s.status === 'authenticated');
  const userId = useSessionStore((s) => s.claims?.sub);
  return useQuery<Me>({
    queryKey: [...sharedKeys.me, userId],
    queryFn: async () => {
      const me = await authApi.me();
      setProfile(me, me.memberships, {
        viewAs: me.viewAs,
        activeOrgId: me.activeOrgId,
        roles: me.roles,
      });
      return me;
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
  });
}
