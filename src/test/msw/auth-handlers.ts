import type { Role } from '@darmawanweb/ais-its-contracts/auth';
import { delay, http, HttpResponse } from 'msw';

import type {
  StartViewAsDto,
  ViewAsDto,
  ViewAsResponseDto,
} from '@/shared/api/generated/auth/model';
import { decodeJwtPayload } from '@/shared/auth/token';

import { makeAccessToken, TEST_IDS } from '../tokens';

/**
 * In-memory auth service for tests (spec §13.1). Tests tweak `authMock` to simulate a valid
 * refresh cookie, MFA, throttling, or roles.
 */
export interface AuthMockState {
  /** The browser holds a valid refresh cookie (aisits_rt). */
  refreshValid: boolean;
  /** Number of POST /auth/refresh calls (single-flight assertions). */
  refreshCalls: number;
  roles: Role[];
  orgId: string | null;
  mfaEnabled: boolean;
  /** Seconds of Retry-After to answer 429 on login; null = no throttling. */
  throttleSeconds: number | null;
  password: string;
  email: string;
  refreshDelayMs: number;
  /**
   * The session's view (POST /auth/view-as): while set, every token of the session carries only
   * `view.role` in `view.orgId` (and `act`); the exit restores `roles` / `orgId`.
   */
  view: ViewAsDto | null;
  /** POST /auth/view-as and /auth/view-as/exit calls (serialization assertions). */
  viewAsCalls: string[];
}

/** Organizations a super admin can view in the tests (ids of TEST_IDS). */
export const VIEW_AS_ORGS = [
  {
    id: TEST_IDS.orgA,
    name: 'PT Pelayaran Nusantara',
    slug: 'pelayaran-nusantara',
    kind: 'shipping_company',
  },
  { id: TEST_IDS.orgB, name: 'KSOP Batam', slug: 'ksop-batam', kind: 'authority' },
] as const;

export const DEFAULT_PASSWORD = 'Rahasia12345';

export const authMock: AuthMockState = {
  refreshValid: false,
  refreshCalls: 0,
  roles: ['fleet_manager'],
  orgId: TEST_IDS.orgA,
  mfaEnabled: false,
  throttleSeconds: null,
  password: DEFAULT_PASSWORD,
  email: 'nakhoda@pelni.test',
  refreshDelayMs: 0,
  view: null,
  viewAsCalls: [],
};

export function resetAuthMock(): void {
  Object.assign(authMock, {
    refreshValid: false,
    refreshCalls: 0,
    roles: ['fleet_manager'],
    orgId: TEST_IDS.orgA,
    mfaEnabled: false,
    throttleSeconds: null,
    password: DEFAULT_PASSWORD,
    email: 'nakhoda@pelni.test',
    refreshDelayMs: 0,
    view: null,
    viewAsCalls: [],
  } satisfies AuthMockState);
}

function problem(
  status: number,
  code: string,
  title: string,
  headers: Record<string, string> = {},
) {
  return HttpResponse.json(
    {
      type: `urn:ais-its:problem:${code.toLowerCase().replaceAll('_', '-')}`,
      title,
      status,
      code,
      traceId: 'trace-test',
    },
    { status, headers: { 'Content-Type': 'application/problem+json', ...headers } },
  );
}

const memberships = () => [
  { orgId: TEST_IDS.orgA, orgName: 'PT Pelayaran Nusantara', role: 'fleet_manager' },
  { orgId: TEST_IDS.orgB, orgName: 'Otoritas Pelabuhan Batam', role: 'authority' },
];

function tokens() {
  const view = authMock.view;
  return {
    accessToken: makeAccessToken(
      view
        ? { roles: [view.role], org: view.orgId, email: authMock.email, actor: TEST_IDS.user }
        : { roles: authMock.roles, org: authMock.orgId, email: authMock.email },
    ),
    expiresIn: 900,
  };
}

/** Roles and organization of the request's bearer token (null without one). */
function presented(request: Request): { roles: string[]; org: string | null } | null {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const claims = token ? decodeJwtPayload(token) : null;
  if (!claims) return null;
  return {
    roles: Array.isArray(claims.roles) ? (claims.roles as string[]) : [],
    org: typeof claims.org === 'string' ? claims.org : null,
  };
}

export const authHandlers = [
  http.post('*/api/v2/auth/login', async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string };
    if (authMock.throttleSeconds !== null) {
      return problem(429, 'RATE_LIMITED', 'Too many requests', {
        'Retry-After': String(authMock.throttleSeconds),
      });
    }
    if (body.email !== authMock.email || body.password !== authMock.password) {
      return problem(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }
    if (authMock.mfaEnabled)
      return HttpResponse.json({ mfaRequired: true, mfaToken: 'mfa-token-1' });
    authMock.refreshValid = true;
    return HttpResponse.json({
      ...tokens(),
      user: { id: TEST_IDS.user, email: authMock.email, name: 'Rina Nakhoda' },
      memberships: memberships(),
      activeOrgId: authMock.orgId,
    });
  }),

  http.post('*/api/v2/auth/mfa/verify', async ({ request }) => {
    const body = (await request.json()) as { mfaToken?: string; code?: string };
    if (body.mfaToken !== 'mfa-token-1') return problem(400, 'INVALID_TOKEN', 'Invalid token');
    if (body.code !== '123456') return problem(401, 'INVALID_MFA_CODE', 'Invalid MFA code');
    authMock.refreshValid = true;
    return HttpResponse.json({
      ...tokens(),
      user: { id: TEST_IDS.user, email: authMock.email, name: 'Rina Nakhoda' },
      memberships: memberships(),
      activeOrgId: authMock.orgId,
    });
  }),

  http.post('*/api/v2/auth/refresh', async () => {
    authMock.refreshCalls += 1;
    if (authMock.refreshDelayMs > 0) await delay(authMock.refreshDelayMs);
    if (!authMock.refreshValid) return problem(401, 'UNAUTHORIZED', 'Unauthorized');
    return HttpResponse.json(tokens());
  }),

  http.post('*/api/v2/auth/logout', () => {
    authMock.refreshValid = false;
    authMock.view = null;
    return new HttpResponse(null, { status: 204 });
  }),

  http.post('*/api/v2/auth/switch-org', async ({ request }) => {
    if (authMock.view) return problem(409, 'VIEW_AS_ACTIVE', 'View-as active');
    const body = (await request.json()) as { orgId?: string };
    if (!body.orgId) return problem(400, 'VALIDATION_FAILED', 'Validation failed');
    authMock.orgId = body.orgId;
    return HttpResponse.json(tokens());
  }),

  http.post('*/api/v2/auth/view-as', async ({ request }) => {
    authMock.viewAsCalls.push('start');
    const caller = presented(request);
    if (!caller) return problem(401, 'UNAUTHORIZED', 'Unauthorized');
    if (!caller.roles.includes('super_admin')) {
      return problem(403, 'PLATFORM_ADMIN_REQUIRED', 'Platform administrator required');
    }
    if (authMock.view) return problem(409, 'VIEW_AS_ACTIVE', 'View-as active');
    const body = (await request.json()) as StartViewAsDto;
    const org = VIEW_AS_ORGS.find((candidate) => candidate.id === body.orgId);
    if (!org) return problem(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found');
    if (body.role === 'authority' && org.kind !== 'authority') {
      return problem(422, 'ROLE_NOT_GRANTABLE', 'Role not grantable');
    }
    authMock.view = {
      role: body.role,
      orgId: org.id,
      orgName: org.name,
      orgSlug: org.slug,
      orgKind: org.kind,
      realRoles: authMock.roles,
      returnOrgId: authMock.orgId,
      startedAt: new Date().toISOString(),
    };
    return HttpResponse.json({
      ...tokens(),
      activeOrgId: org.id,
      viewAs: authMock.view,
    } satisfies ViewAsResponseDto);
  }),

  http.post('*/api/v2/auth/view-as/exit', ({ request }) => {
    authMock.viewAsCalls.push('exit');
    if (!presented(request)) return problem(401, 'UNAUTHORIZED', 'Unauthorized');
    if (!authMock.view) return problem(409, 'VIEW_AS_NOT_ACTIVE', 'View-as not active');
    authMock.orgId = authMock.view.returnOrgId;
    authMock.view = null;
    return HttpResponse.json({
      ...tokens(),
      activeOrgId: authMock.orgId,
      viewAs: null,
    } satisfies ViewAsResponseDto);
  }),

  http.post('*/api/v2/auth/password/forgot', () => new HttpResponse(null, { status: 202 })),

  http.post('*/api/v2/auth/password/reset', async ({ request }) => {
    const body = (await request.json()) as { token?: string };
    if (body.token !== 'reset-token') return problem(400, 'INVALID_TOKEN', 'Invalid token');
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('*/api/v2/me', ({ request }) => {
    const caller = presented(request);
    return HttpResponse.json({
      id: TEST_IDS.user,
      email: authMock.email,
      name: 'Rina Nakhoda',
      mfaEnabled: authMock.mfaEnabled,
      memberships: memberships(),
      // roles and activeOrgId describe the presented token, viewAs the session.
      ...(caller ? { roles: caller.roles, activeOrgId: caller.org } : {}),
      viewAs: authMock.view,
    });
  }),
];
