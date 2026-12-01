import { parseRoles, type Role } from '@darmawanweb/ais-its-contracts/auth';
import * as z from 'zod';

import { http } from '@/shared/api/http';
import { ApiProblem } from '@/shared/api/problem';
import { appConfig } from '@/shared/config/env';
import { createRequestId } from '@/shared/lib/utils';

/**
 * Hand-written client of the session endpoints (spec §13.1, stable) used by the session layer:
 * it needs per-request control (no token, no refresh-on-401, keepalive) and validates every
 * response with zod. The shapes match the auth service's openapi.json (auth-api.test.ts parses
 * fixtures typed with the generated DTOs, so a contract change fails the typecheck). Everything
 * else of the auth service (users, organizations, members, API keys, audit logs, sessions UI)
 * uses the generated client in src/shared/api/generated/auth.
 */
const BASE = '/api/v2/auth';
const LOGOUT_TIMEOUT_MS = 10_000;

/** Absolute URL of an API path, as axios builds it from the base URL. */
function apiUrl(path: string): string {
  const base = appConfig.apiBaseUrl.replace(/\/+$/, '');
  return new URL(`${base}${path}`, window.location.origin).toString();
}

export const AuthUserSchema = z.looseObject({
  id: z.string(),
  email: z.string(),
  name: z.string().nullish(),
  mfaEnabled: z.boolean().optional(),
  isPlatformAdmin: z.boolean().optional(),
  status: z.string().optional(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

const RawMembershipSchema = z.looseObject({
  orgId: z.string().optional(),
  organizationId: z.string().optional(),
  role: z.string(),
  orgName: z.string().optional(),
  orgSlug: z.string().optional(),
  orgKind: z.string().optional(),
  organization: z
    .looseObject({
      id: z.string(),
      name: z.string(),
      slug: z.string().optional(),
      kind: z.string().optional(),
    })
    .optional(),
});

/** A membership of the user in an organization (normalized). */
export interface Membership {
  readonly orgId: string;
  readonly orgName: string;
  readonly orgSlug: string | null;
  readonly orgKind: string | null;
  readonly role: string;
}

export function normalizeMemberships(value: unknown): Membership[] {
  const parsed = z.array(RawMembershipSchema).safeParse(value);
  if (!parsed.success) return [];
  return parsed.data.flatMap((raw) => {
    const orgId = raw.orgId ?? raw.organizationId ?? raw.organization?.id;
    if (!orgId) return [];
    return [
      {
        orgId,
        orgName: raw.orgName ?? raw.organization?.name ?? orgId,
        orgSlug: raw.orgSlug ?? raw.organization?.slug ?? null,
        orgKind: raw.orgKind ?? raw.organization?.kind ?? null,
        role: raw.role,
      },
    ];
  });
}

export const TokenResponseSchema = z.looseObject({
  accessToken: z.string().min(10),
  expiresIn: z.number().positive(),
});
export type TokenResponse = z.infer<typeof TokenResponseSchema>;

export const LoginSuccessSchema = TokenResponseSchema.extend({
  user: AuthUserSchema.optional(),
  memberships: z.unknown().optional(),
  activeOrgId: z.string().nullish(),
});
export type LoginSuccess = z.infer<typeof LoginSuccessSchema>;

export const MfaChallengeSchema = z.looseObject({
  mfaRequired: z.literal(true),
  mfaToken: z.string().min(1),
});
export type MfaChallenge = z.infer<typeof MfaChallengeSchema>;

export function isMfaChallenge(value: LoginSuccess | MfaChallenge): value is MfaChallenge {
  return value.mfaRequired === true && typeof value.mfaToken === 'string';
}

/** Organization roles a super admin can view the platform as (auth 0.2.2; never super_admin). */
export const VIEW_AS_ROLES = ['org_admin', 'fleet_manager', 'authority', 'viewer'] as const;
export type ViewAsRole = (typeof VIEW_AS_ROLES)[number];

/** Roles of the view an organization of `orgKind` allows (`authority` only in authorities). */
export function viewAsRolesFor(orgKind: string | null | undefined): ViewAsRole[] {
  return VIEW_AS_ROLES.filter((role) => role !== 'authority' || orgKind === 'authority');
}

/**
 * The view of a super admin (`ViewAsDto` of GET /me and the view-as answers): the session's
 * access tokens carry exactly `role` in the organization `orgId` until POST /auth/view-as/exit.
 */
export interface ViewAs {
  readonly role: ViewAsRole;
  readonly orgId: string;
  readonly orgName: string;
  readonly orgSlug: string | null;
  readonly orgKind: string | null;
  /** Roles of the token the exit returns (e.g. ['super_admin']). */
  readonly realRoles: readonly Role[];
  /** Organization active again after the exit (null: none). */
  readonly returnOrgId: string | null;
  readonly startedAt: string | null;
}

export const ViewAsSchema = z
  .object({
    role: z.enum(VIEW_AS_ROLES),
    orgId: z.string().min(1),
    orgName: z.string(),
    orgSlug: z.string().nullish(),
    orgKind: z.string().nullish(),
    realRoles: z.array(z.string()).optional(),
    returnOrgId: z.string().nullish(),
    startedAt: z.string().nullish(),
  })
  .transform((raw): ViewAs => ({
    role: raw.role,
    orgId: raw.orgId,
    orgName: raw.orgName,
    orgSlug: raw.orgSlug ?? null,
    orgKind: raw.orgKind ?? null,
    realRoles: parseRoles(raw.realRoles ?? []),
    returnOrgId: raw.returnOrgId ?? null,
    startedAt: raw.startedAt ?? null,
  }));

/**
 * A `viewAs` member: the view, `null` (no view) or `undefined` when the answer did not report
 * one (auth before 0.2.2, or a shape this version cannot read: the access token stays the
 * authority, see SessionClaims.actor).
 */
export function parseViewAs(value: unknown): ViewAs | null | undefined {
  if (value === null) return null;
  if (value === undefined) return undefined;
  const parsed = ViewAsSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Answer of POST /auth/view-as and /auth/view-as/exit (`ViewAsResponseDto`). */
export interface ViewAsResponse extends TokenResponse {
  readonly activeOrgId: string | null;
  readonly viewAs: ViewAs | null | undefined;
}

export const ViewAsResponseSchema = TokenResponseSchema.extend({
  activeOrgId: z.string().nullish(),
  viewAs: z.unknown().optional(),
}).transform((raw): ViewAsResponse => ({
  ...raw,
  activeOrgId: raw.activeOrgId ?? null,
  viewAs: parseViewAs(raw.viewAs),
}));

export const MeSchema = AuthUserSchema.extend({
  memberships: z.unknown().optional(),
  activeOrgId: z.string().nullish(),
  roles: z.array(z.string()).optional(),
  viewAs: z.unknown().optional(),
});

export interface Me extends AuthUser {
  readonly memberships: Membership[];
  /** Active organization of the token that loaded the profile (`undefined`: not reported). */
  readonly activeOrgId?: string | null | undefined;
  /** Roles of the token that loaded the profile (`undefined`: not reported). */
  readonly roles?: readonly string[] | undefined;
  /** The session's view (auth 0.2.2): `null` when none, `undefined` when not reported. */
  readonly viewAs: ViewAs | null | undefined;
}

export const MfaSetupSchema = z.looseObject({ secret: z.string(), otpauthUrl: z.string() });
export type MfaSetup = z.infer<typeof MfaSetupSchema>;

export const AuthSessionSchema = z.looseObject({
  id: z.string(),
  createdAt: z.string().optional(),
  lastUsedAt: z.string().nullish(),
  ip: z.string().nullish(),
  userAgent: z.string().nullish(),
  current: z.boolean().optional(),
});
export type AuthSession = z.infer<typeof AuthSessionSchema>;

const publicConfig = { skipAuth: true, skipAuthRefresh: true } as const;

export const authApi = {
  async login(body: { email: string; password: string }): Promise<LoginSuccess | MfaChallenge> {
    const { data } = await http.post<unknown>(`${BASE}/login`, body, publicConfig);
    const challenge = MfaChallengeSchema.safeParse(data);
    if (challenge.success) return challenge.data;
    return LoginSuccessSchema.parse(data);
  },

  async verifyMfa(body: { mfaToken: string; code: string }): Promise<LoginSuccess> {
    const { data } = await http.post<unknown>(`${BASE}/mfa/verify`, body, publicConfig);
    return LoginSuccessSchema.parse(data);
  },

  /** Rotates the refresh cookie (aisits_rt) and returns a new access token. */
  async refresh(): Promise<TokenResponse> {
    const { data } = await http.post<unknown>(`${BASE}/refresh`, undefined, publicConfig);
    return TokenResponseSchema.parse(data);
  },

  /**
   * Revokes the refresh token family (POST /auth/logout, cookie only). Uses fetch with
   * `keepalive` so the request survives closing the tab right after "sign out". Resolves when
   * the server revoked the family or had nothing to revoke (401); rejects with an ApiProblem
   * on network errors, throttling and server errors.
   */
  async logout(): Promise<void> {
    const requestId = createRequestId();
    let response: Response;
    try {
      response = await fetch(apiUrl(`${BASE}/logout`), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { Accept: 'application/json', 'X-Request-Id': requestId },
        // fetch has no timeout of its own; the session layer holds the cross-tab lock meanwhile.
        ...(typeof AbortSignal.timeout === 'function'
          ? { signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS) }
          : {}),
      });
    } catch (error) {
      throw new ApiProblem({
        kind: 'network',
        status: 0,
        code: 'NETWORK_ERROR',
        title: 'Network error',
        requestId,
        cause: error,
      });
    }
    if (response.ok || response.status === 401) return;
    throw new ApiProblem({
      kind: 'http',
      status: response.status,
      code: response.status === 429 ? 'RATE_LIMITED' : 'LOGOUT_FAILED',
      title: response.statusText || 'Sign-out failed',
      requestId,
    });
  },

  async switchOrg(orgId: string): Promise<TokenResponse> {
    const { data } = await http.post<unknown>(`${BASE}/switch-org`, { orgId });
    return TokenResponseSchema.parse(data);
  },

  /**
   * POST /auth/view-as (super admin): the session becomes a view of `orgId` as `role`. The
   * session layer calls it under the cross-tab lock of refreshes, so a 401 is not answered with
   * a refresh here (that refresh would wait for the same lock): the caller refreshes and retries.
   */
  async startViewAs(body: { orgId: string; role: ViewAsRole }): Promise<ViewAsResponse> {
    const { data } = await http.post<unknown>(`${BASE}/view-as`, body, { skipAuthRefresh: true });
    return ViewAsResponseSchema.parse(data);
  },

  /** POST /auth/view-as/exit: the own access again, in the same session (see startViewAs). */
  async exitViewAs(): Promise<ViewAsResponse> {
    const { data } = await http.post<unknown>(`${BASE}/view-as/exit`, undefined, {
      skipAuthRefresh: true,
    });
    return ViewAsResponseSchema.parse(data);
  },

  async forgotPassword(email: string): Promise<void> {
    await http.post(`${BASE}/password/forgot`, { email }, publicConfig);
  },

  /** Resets a password or accepts an invite (token from the e-mail link). */
  async resetPassword(body: { token: string; password: string }): Promise<void> {
    await http.post(`${BASE}/password/reset`, body, publicConfig);
  },

  async changePassword(body: { currentPassword: string; newPassword: string }): Promise<void> {
    await http.post(`${BASE}/password/change`, body);
  },

  async mfaSetup(): Promise<MfaSetup> {
    const { data } = await http.post<unknown>(`${BASE}/mfa/setup`);
    return MfaSetupSchema.parse(data);
  },

  async mfaEnable(code: string): Promise<void> {
    await http.post(`${BASE}/mfa/enable`, { code });
  },

  async mfaDisable(code: string): Promise<void> {
    await http.post(`${BASE}/mfa/disable`, { code });
  },

  async listSessions(): Promise<AuthSession[]> {
    const { data } = await http.get<unknown>(`${BASE}/sessions`);
    const list = Array.isArray(data) ? data : (data as { data?: unknown } | null)?.data;
    return z.array(AuthSessionSchema).parse(list ?? []);
  },

  async revokeSession(id: string): Promise<void> {
    await http.delete(`${BASE}/sessions/${encodeURIComponent(id)}`);
  },

  async me(): Promise<Me> {
    const { data } = await http.get<unknown>('/api/v2/me');
    const me = MeSchema.parse(data);
    return {
      ...me,
      memberships: normalizeMemberships(me.memberships),
      viewAs: parseViewAs(me.viewAs),
    };
  },

  async updateMe(body: { name: string }): Promise<AuthUser> {
    const { data } = await http.patch<unknown>('/api/v2/me', body);
    return AuthUserSchema.parse(data);
  },
};
