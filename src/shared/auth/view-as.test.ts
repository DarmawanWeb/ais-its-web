import { delay, http as mswHttp, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import type { ViewAsDto } from '@/shared/api/generated/auth/model';
import { authMock } from '@/test/msw/auth-handlers';
import { problemResponse } from '@/test/msw/problem';
import { server } from '@/test/msw/server';
import { makeAccessToken, TEST_IDS } from '@/test/tokens';

import { authApi } from './auth-api';
import {
  bootstrapSession,
  exitViewAs,
  getAccessToken,
  initSession,
  logout,
  receiveBroadcastForTests,
  refreshAccessToken,
  sessionStore,
  setProfile,
  startViewAs,
  switchOrganization,
} from './session';

initSession();

/** A super admin signed in with their own token (org_admin of orgA, like the demo account). */
async function signInSuperAdmin() {
  authMock.refreshValid = true;
  authMock.roles = ['org_admin', 'super_admin'];
  authMock.orgId = TEST_IDS.orgA;
  await bootstrapSession();
  expect(sessionStore.getState().claims?.roles).toEqual(['org_admin', 'super_admin']);
}

const VIEW: ViewAsDto = {
  role: 'fleet_manager',
  orgId: TEST_IDS.orgB,
  orgName: 'KSOP Batam',
  orgSlug: 'ksop-batam',
  orgKind: 'authority',
  realRoles: ['org_admin', 'super_admin'],
  returnOrgId: TEST_IDS.orgA,
  startedAt: '2026-12-01T08:00:00.000Z',
};

describe('view-as (super admin)', () => {
  it('adopts the view token: only the viewed role, in the viewed organization', async () => {
    await signInSuperAdmin();
    const answer = await startViewAs({ orgId: TEST_IDS.orgB, role: 'fleet_manager' });
    const state = sessionStore.getState();
    expect(state.accessToken).toBe(answer.accessToken);
    expect(state.claims).toMatchObject({
      sub: TEST_IDS.user,
      org: TEST_IDS.orgB,
      roles: ['fleet_manager'],
      actor: TEST_IDS.user,
    });
    expect(state.viewAs).toMatchObject({
      role: 'fleet_manager',
      orgId: TEST_IDS.orgB,
      orgName: 'KSOP Batam',
      realRoles: ['org_admin', 'super_admin'],
      returnOrgId: TEST_IDS.orgA,
    });
  });

  it('keeps the view across refreshes and leaves it on exit', async () => {
    await signInSuperAdmin();
    await startViewAs({ orgId: TEST_IDS.orgB, role: 'viewer' });
    const viewToken = getAccessToken();

    await refreshAccessToken(viewToken);
    expect(getAccessToken()).not.toBe(viewToken);
    expect(sessionStore.getState().claims?.roles).toEqual(['viewer']);
    expect(sessionStore.getState().viewAs?.role).toBe('viewer');

    const exited = await exitViewAs();
    expect(exited.viewAs).toBeNull();
    expect(sessionStore.getState()).toMatchObject({
      viewAs: null,
      claims: { org: TEST_IDS.orgA, roles: ['org_admin', 'super_admin'], actor: null },
    });
  });

  it('rejects with the problem of the auth service and keeps the token', async () => {
    await signInSuperAdmin();
    const before = getAccessToken();
    await expect(startViewAs({ orgId: TEST_IDS.orgA, role: 'authority' })).rejects.toMatchObject({
      status: 422,
      code: 'ROLE_NOT_GRANTABLE',
    });
    await expect(exitViewAs()).rejects.toMatchObject({ status: 409, code: 'VIEW_AS_NOT_ACTIVE' });
    expect(getAccessToken()).toBe(before);
    expect(sessionStore.getState().viewAs).toBeNull();
  });

  it('refreshes once and repeats the call when the token was rejected (no refresh in the lock)', async () => {
    await signInSuperAdmin();
    const stale = getAccessToken();
    let rejected = 0;
    server.use(
      mswHttp.post('*/api/v2/auth/view-as', ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${stale}`) {
          rejected += 1;
          return problemResponse(401, 'UNAUTHORIZED', 'Unauthorized');
        }
        return undefined; // the default handler answers
      }),
    );
    await startViewAs({ orgId: TEST_IDS.orgB, role: 'org_admin' });
    expect(rejected).toBe(1);
    expect(authMock.refreshCalls).toBe(2); // bootstrap + the refresh after the 401
    expect(sessionStore.getState().claims?.roles).toEqual(['org_admin']);
  });

  it('never lets a refresh answer sent before the start replace the view token', async () => {
    await signInSuperAdmin();
    authMock.refreshDelayMs = 60;
    const order: string[] = [];
    server.use(
      mswHttp.post('*/api/v2/auth/refresh', async () => {
        order.push('refresh:sent');
        await delay(60);
        authMock.refreshCalls += 1;
        order.push('refresh:answered');
        return HttpResponse.json({
          accessToken: makeAccessToken({ roles: ['org_admin', 'super_admin'] }),
          expiresIn: 900,
        });
      }),
      mswHttp.post('*/api/v2/auth/view-as', () => {
        order.push('view-as:sent');
        return undefined; // the default handler answers
      }),
    );
    const refresh = refreshAccessToken(getAccessToken());
    const start = startViewAs({ orgId: TEST_IDS.orgB, role: 'viewer' }).then(() =>
      order.push('view-as:adopted'),
    );
    await Promise.all([refresh, start]);
    // The start waited for the refresh (one lock): its token is the one that stays.
    expect(order).toEqual(['refresh:sent', 'refresh:answered', 'view-as:sent', 'view-as:adopted']);
    expect(authMock.viewAsCalls).toEqual(['start']);
    expect(sessionStore.getState().claims?.roles).toEqual(['viewer']);
    expect(sessionStore.getState().viewAs?.orgId).toBe(TEST_IDS.orgB);
  });

  it('answers 409 VIEW_AS_ACTIVE to an organization switch during a view', async () => {
    await signInSuperAdmin();
    await startViewAs({ orgId: TEST_IDS.orgB, role: 'viewer' });
    await expect(switchOrganization(TEST_IDS.orgA)).rejects.toMatchObject({
      status: 409,
      code: 'VIEW_AS_ACTIVE',
    });
    expect(sessionStore.getState().claims?.org).toBe(TEST_IDS.orgB);
  });

  it('drops the view state on sign-out', async () => {
    await signInSuperAdmin();
    await startViewAs({ orgId: TEST_IDS.orgB, role: 'viewer' });
    await logout();
    expect(sessionStore.getState()).toMatchObject({ status: 'unauthenticated', viewAs: null });
  });
});

describe('view-as across tabs and reloads', () => {
  it('follows a view started in another tab, and its end', async () => {
    await signInSuperAdmin();
    const viewToken = makeAccessToken({
      roles: ['fleet_manager'],
      org: TEST_IDS.orgB,
      actor: TEST_IDS.user,
    });
    receiveBroadcastForTests({
      type: 'token',
      source: 'view-as',
      accessToken: viewToken,
      expiresAt: Date.now() + 900_000,
      expiresIn: 900,
      viewAs: VIEW,
    });
    expect(sessionStore.getState()).toMatchObject({ accessToken: viewToken, viewAs: VIEW });

    // A refresh in that tab: no view in the message, the token is still the view's own.
    receiveBroadcastForTests({
      type: 'token',
      source: 'refresh',
      accessToken: makeAccessToken({
        roles: ['fleet_manager'],
        org: TEST_IDS.orgB,
        actor: TEST_IDS.user,
      }),
      expiresAt: Date.now() + 900_000,
      expiresIn: 900,
      viewAs: null,
    });
    expect(sessionStore.getState().viewAs).toEqual(VIEW);

    receiveBroadcastForTests({
      type: 'token',
      source: 'view-as',
      accessToken: makeAccessToken({ roles: ['org_admin', 'super_admin'] }),
      expiresAt: Date.now() + 900_000,
      expiresIn: 900,
      viewAs: null,
    });
    expect(sessionStore.getState().viewAs).toBeNull();
  });

  it('ignores a view that does not match the token it came with', async () => {
    await signInSuperAdmin();
    receiveBroadcastForTests({
      type: 'token',
      source: 'view-as',
      accessToken: makeAccessToken({ roles: ['org_admin', 'super_admin'] }),
      expiresAt: Date.now() + 900_000,
      expiresIn: 900,
      viewAs: VIEW,
    });
    expect(sessionStore.getState().viewAs).toBeNull();
  });

  it('restores the view after a reload from GET /me (the token tells first)', async () => {
    authMock.refreshValid = true;
    authMock.roles = ['org_admin', 'super_admin'];
    authMock.view = VIEW;
    await bootstrapSession();
    // The token is a view's (act claim): the UI knows before /me answers.
    expect(sessionStore.getState().claims).toMatchObject({
      roles: ['fleet_manager'],
      actor: TEST_IDS.user,
    });
    expect(sessionStore.getState().viewAs).toBeNull();

    const me = await authApi.me();
    setProfile(me, me.memberships, me);
    expect(sessionStore.getState().viewAs).toMatchObject({
      role: 'fleet_manager',
      orgName: 'KSOP Batam',
    });
  });

  it('ignores a GET /me answered for the token before the view started', async () => {
    await signInSuperAdmin();
    const before = await authApi.me(); // roles of the super admin's own token, no view
    await startViewAs({ orgId: TEST_IDS.orgB, role: 'viewer' });
    setProfile(before, before.memberships, before);
    expect(sessionStore.getState().viewAs?.role).toBe('viewer');

    const during = await authApi.me();
    await exitViewAs();
    setProfile(during, during.memberships, during);
    expect(sessionStore.getState().viewAs).toBeNull();
  });
});
