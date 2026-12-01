// The mock gateway's view-as routes (core, server.mjs) answer like the auth service 0.2.2
// (services/auth README "View-as"): the view's tokens carry exactly the viewed role in the
// viewed organization plus `act`, refreshes keep the view, switch-org and nested views are
// refused, the exit restores the super admin's access, and GET /me reports the view.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

import { http, passthrough } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';

const SERVER = resolve(process.cwd(), 'e2e/mock-server/server.mjs');
const FLEET = '0192f0c8-7d3a-7c2e-9a1b-000000000001'; // shipping company
const KSOP = '0192f0c8-7d3a-7c2e-9a1b-000000000002'; // authority
const PLATFORM = '0192f0c8-7d3a-7c2e-9a1b-000000000003';
const SAMUDERA = '0192f0c8-7d3a-7c2e-9a30-000000000004'; // created by routes/admin.mjs
const ADMIN_ID = '0192f0c8-7d3a-7c2e-9a1b-1f2e3d4c5b6a';

function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
}

const claimsOf = (token) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));

describe('mock gateway: view-as (auth 0.2.2)', () => {
  let child;
  let base;

  beforeAll(async () => {
    const port = await freePort();
    child = spawn(process.execPath, [SERVER], {
      env: { ...process.env, MOCK_PORT: String(port) },
      stdio: 'ignore',
    });
    base = `http://localhost:${port}`;
    // The unit tests' MSW server intercepts every request: let the mock gateway's through.
    server.use(http.all(`${base}/*`, () => passthrough()));
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        if ((await fetch(`${base}/health`)).ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((wait) => setTimeout(wait, 100));
    }
    throw new Error('mock gateway did not start');
  });
  afterAll(() => child?.kill());

  /** A JSON call; `cookie` is the session's refresh cookie (login sets it). */
  async function call(method, path, { token, body, cookie } = {}) {
    server.use(http.all(`${base}/*`, () => passthrough()));
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    const setCookie = response.headers.get('set-cookie');
    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
      cookie: setCookie ? setCookie.split(';')[0] : null,
    };
  }

  async function signIn(email, password) {
    const login = await call('POST', '/api/v2/auth/login', { body: { email, password } });
    expect(login.status).toBe(200);
    return { token: login.body.accessToken, cookie: login.cookie };
  }

  it('starts a view, keeps it across refreshes, reports it in /me and exits', async () => {
    const admin = await signIn('admin@ais-its.local', 'ChangeMe123!');
    expect(claimsOf(admin.token)).toMatchObject({
      org: PLATFORM,
      roles: ['org_admin', 'super_admin'],
    });
    expect((await call('GET', '/api/v2/me', { token: admin.token })).body.viewAs).toBeNull();

    const start = await call('POST', '/api/v2/auth/view-as', {
      token: admin.token,
      body: { orgId: KSOP, role: 'authority' },
    });
    expect(start.status).toBe(200);
    expect(start.cookie).toBeNull(); // the refresh cookie is not touched
    expect(start.body).toMatchObject({
      expiresIn: 900,
      activeOrgId: KSOP,
      viewAs: {
        role: 'authority',
        orgId: KSOP,
        orgName: 'KSOP Batam',
        orgKind: 'authority',
        realRoles: ['org_admin', 'super_admin'],
        returnOrgId: PLATFORM,
      },
    });
    const view = start.body.accessToken;
    expect(claimsOf(view)).toMatchObject({
      sub: ADMIN_ID,
      org: KSOP,
      roles: ['authority'],
      act: { sub: ADMIN_ID },
    });

    const me = await call('GET', '/api/v2/me', { token: view });
    expect(me.body).toMatchObject({
      roles: ['authority'],
      activeOrgId: KSOP,
      isPlatformAdmin: true,
      viewAs: { role: 'authority', orgId: KSOP },
    });
    expect(me.body.permissions).not.toContain('org:manage');

    const refreshed = await call('POST', '/api/v2/auth/refresh', { cookie: admin.cookie });
    expect(claimsOf(refreshed.body.accessToken)).toMatchObject({
      org: KSOP,
      roles: ['authority'],
      act: { sub: ADMIN_ID },
    });

    const exit = await call('POST', '/api/v2/auth/view-as/exit', { token: view });
    expect(exit.status).toBe(200);
    expect(exit.body).toMatchObject({ activeOrgId: PLATFORM, viewAs: null });
    const own = claimsOf(exit.body.accessToken);
    expect(own).toMatchObject({ org: PLATFORM, roles: ['org_admin', 'super_admin'] });
    expect(own.act).toBeUndefined();
    const again = await call('POST', '/api/v2/auth/refresh', { cookie: refreshed.cookie });
    expect(claimsOf(again.body.accessToken).roles).toEqual(['org_admin', 'super_admin']);
  });

  it('refuses what the auth service refuses', async () => {
    const admin = await signIn('admin@ais-its.local', 'ChangeMe123!');
    const start = (token, body) => call('POST', '/api/v2/auth/view-as', { token, body });

    expect((await start(admin.token, { orgId: FLEET, role: 'super_admin' })).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect((await start(admin.token, { orgId: 'nope', role: 'viewer' })).status).toBe(400);
    expect(
      (await start(admin.token, { orgId: '0192f0c8-7d3a-7c2e-9a1b-00000000ffff', role: 'viewer' }))
        .body.code,
    ).toBe('ORGANIZATION_NOT_FOUND');
    const notGrantable = await start(admin.token, { orgId: FLEET, role: 'authority' });
    expect([notGrantable.status, notGrantable.body.code]).toEqual([422, 'ROLE_NOT_GRANTABLE']);

    const manager = await signIn('manager@pelni.test', 'Kapal12345');
    const denied = await start(manager.token, { orgId: FLEET, role: 'viewer' });
    expect([denied.status, denied.body.code]).toEqual([403, 'PLATFORM_ADMIN_REQUIRED']);

    // Organizations of the admin module (created there) can be viewed too.
    const viewed = await start(admin.token, { orgId: SAMUDERA, role: 'viewer' });
    expect(viewed.status).toBe(200);
    const view = viewed.body.accessToken;
    const nested = await start(view, { orgId: FLEET, role: 'viewer' });
    expect([nested.status, nested.body.code]).toEqual([403, 'PLATFORM_ADMIN_REQUIRED']);
    const active = await start(admin.token, { orgId: FLEET, role: 'viewer' });
    expect([active.status, active.body.code]).toEqual([409, 'VIEW_AS_ACTIVE']);
    const switched = await call('POST', '/api/v2/auth/switch-org', {
      token: view,
      body: { orgId: FLEET },
    });
    expect([switched.status, switched.body.code]).toEqual([409, 'VIEW_AS_ACTIVE']);

    expect((await call('POST', '/api/v2/auth/view-as/exit', { token: view })).status).toBe(200);
    const twice = await call('POST', '/api/v2/auth/view-as/exit', { token: view });
    expect([twice.status, twice.body.code]).toEqual([409, 'VIEW_AS_NOT_ACTIVE']);
  });

  it('ends the view with the session (sign-out)', async () => {
    const admin = await signIn('admin@ais-its.local', 'ChangeMe123!');
    const start = await call('POST', '/api/v2/auth/view-as', {
      token: admin.token,
      body: { orgId: FLEET, role: 'fleet_manager' },
    });
    expect(start.status).toBe(200);
    await call('POST', '/api/v2/auth/logout', { cookie: admin.cookie });
    const me = await call('GET', '/api/v2/me', { token: start.body.accessToken });
    expect(me.body.viewAs).toBeNull();
  });
});
