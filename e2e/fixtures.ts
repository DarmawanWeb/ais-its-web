import AxeBuilder from '@axe-core/playwright';
import type { Permission } from '@darmawanweb/ais-its-contracts';
import type {
  CiiUpdatedV1,
  EventPayloadMap,
  EventType,
} from '@darmawanweb/ais-its-contracts/events';
import type {
  RealtimeAlert,
  RealtimePosition,
  RealtimeSafetyState,
} from '@darmawanweb/ais-its-contracts/realtime';
import { type BrowserContext, expect, type Page } from '@playwright/test';

/** Demo accounts of the mock gateway (e2e/mock-server/server.mjs). */
export const USERS = {
  admin: { email: 'admin@ais-its.local', password: 'ChangeMe123!' },
  manager: { email: 'manager@pelni.test', password: 'Kapal12345' },
  // role walkthrough accounts (e2e/roles.spec.ts; ROLE_USERS of the mock gateway)
  orgAdmin: { email: 'orgadmin@pelni.test', password: 'Kapal12345' },
  authority: { email: 'petugas@ksop-batam.test', password: 'Kapal12345' },
  viewer: { email: 'viewer@pelni.test', password: 'Kapal12345' },
} as const;

/** Signs in through the login form (on the current page when `navigate` is false). */
export async function login(
  page: Page,
  user: { email: string; password: string } = USERS.admin,
  { navigate = true }: { navigate?: boolean } = {},
) {
  if (navigate) await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Masuk ke konsol' })).toBeVisible();
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Kata sandi', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard Armada' })).toBeVisible();
}

/**
 * WCAG 2.1 A/AA violations of axe-core on the current page, one readable line per node
 * (`expect(await axeViolations(page)).toEqual([])`).
 *
 * Same rules and the same violations as a default `AxeBuilder` run, without its overhead: only
 * the violations are serialized with their nodes (`resultTypes`; passed and incomplete rules keep
 * one example node), and `axe.run` runs in the page (legacy mode: the app has no cross-origin
 * frames, the only ones legacy mode skips) instead of `runPartial` plus `finishRun` in an extra
 * blank page. On /methodology (60 000 elements) the default spent about 15 of its 25 s outside
 * the rules, serializing every checked node (22 MB) and moving it to that page.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  await settledAnimations(page);
  const results = await new AxeBuilder({ page })
    // options() replaces the run options: before withTags, which adds runOnly to them.
    .options({ resultTypes: ['violations'] })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .setLegacyMode(true)
    .analyze();
  return results.violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${violation.id}: ${node.target.join(' ')} ${node.html.slice(0, 160)} — ${node.failureSummary ?? ''}`,
    ),
  );
}

/**
 * Waits until the finite CSS animations and transitions of the page have finished (dialog and
 * sheet open animations): axe measures colours, and a half-faded element has a lower contrast
 * than the settled one. Endless animations (spinners, pulses) are not waited for.
 */
export async function settledAnimations(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

/** Paths of every sidebar entry the signed-in user can see. */
export async function navigationPaths(page: Page): Promise<string[]> {
  return page
    .getByRole('navigation', { name: 'Navigasi utama' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
    );
}

/**
 * Signs `context` in without the form: `POST /api/v2/auth/login` through the app's origin puts
 * the HttpOnly refresh cookie into the context's cookie jar, and the next page load restores the
 * session as a reload after the form login does. Each call starts its own session (the refresh
 * cookie rotates on every use, so one stored state cannot serve several tests). For tests about
 * a page, not about signing in (`login` covers the form).
 */
export async function signIn(
  context: BrowserContext,
  user: { email: string; password: string } = USERS.admin,
): Promise<void> {
  const response = await context.request.post('/api/v2/auth/login', {
    data: { email: user.email, password: user.password },
  });
  expect(response.status(), `sign-in of ${user.email}`).toBe(200);
}

/**
 * The start of a page sweep test: the mock gateway's initial data (`resetMockGateway`), whatever
 * ran before in the same run or CI shard, and a signed-in context (`signIn`).
 */
export async function resetAndSignIn(
  context: BrowserContext,
  user: { email: string; password: string } = USERS.admin,
): Promise<void> {
  await resetMockGateway();
  await signIn(context, user);
}

/**
 * Opens `path` in a signed-in context and waits for its single h1. Fails when the session was
 * not restored: the login page has an h1 too.
 */
export async function openPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
  expect(new URL(page.url()).pathname, `${path} opened signed in`).toBe(
    new URL(path, page.url()).pathname,
  );
}

// --- page sweeps ----------------------------------------------------------------------------

/**
 * Sidebar entries and the permission of each (`nav` of the features' routes.tsx), in sidebar
 * order. `e2e/roles.spec.ts` checks every role's sidebar against it, and the page sweeps
 * (`a11y`, `layout`, `csp`) run one test per entry; add a row with a new entry.
 */
export const NAV: readonly { path: string; permission?: Permission }[] = [
  { path: '/map', permission: 'ais:read' },
  { path: '/alerts', permission: 'alert:read' },
  { path: '/safety/ews', permission: 'safety:read' },
  { path: '/safety/collision', permission: 'safety:read' },
  { path: '/surveillance', permission: 'surveillance:read' },
  { path: '/surveillance/transhipment', permission: 'surveillance:read' },
  { path: '/surveillance/fishing', permission: 'surveillance:read' },
  { path: '/surveillance/dark', permission: 'surveillance:read' },
  { path: '/surveillance/anomaly', permission: 'surveillance:read' },
  { path: '/dashboard', permission: 'vessel:read' },
  { path: '/vessels', permission: 'vessel:read' },
  { path: '/cii', permission: 'cii:read' },
  { path: '/seemp', permission: 'seemp:read' },
  { path: '/telemetry', permission: 'telemetry:read' },
  { path: '/zones', permission: 'zone:read' },
  { path: '/alert-rules', permission: 'alert_rule:write' },
  { path: '/admin/organizations', permission: 'org:manage' },
  { path: '/admin/members', permission: 'user:manage' },
  { path: '/admin/api-keys', permission: 'api_key:manage' },
  { path: '/admin/reference-data', permission: 'vessel:read' },
  { path: '/admin/devices', permission: 'device:manage' },
  { path: '/admin/audit-log', permission: 'audit:read' },
  { path: '/methodology' },
];

/** Every sidebar entry: the platform administrator (`USERS.admin`) sees them all. */
export const SIDEBAR_PATHS: readonly string[] = NAV.map((entry) => entry.path);

/**
 * The sweeps' guard: the sidebar of `USERS.admin` has exactly the entries of `SIDEBAR_PATHS`,
 * so a new entry without a `NAV` row fails instead of going unchecked.
 */
export async function expectSidebarPaths(page: Page): Promise<void> {
  await signIn(page.context());
  await openPage(page, '/dashboard');
  const paths = await navigationPaths(page);
  expect(paths.length).toBeGreaterThan(20);
  expect(paths.toSorted(), 'sidebar entries (NAV of e2e/fixtures.ts)').toEqual(
    SIDEBAR_PATHS.toSorted(),
  );
}

// --- mock gateway (e2e/mock-server) ---------------------------------------------------------

/** The mock gateway of this run (started by playwright.config.ts; test controls only). */
export const MOCK_GATEWAY_URL = `http://localhost:${process.env.E2E_MOCK_PORT ?? 8787}`;

/** A realtime push through the mock socket.io server (validated with the contracts schemas). */
export type MockRealtimeMessage =
  /** `positions` batch per tile room (+ `tile:all`) and `vessel:position` per vessel room. */
  | { kind: 'positions'; items: RealtimePosition[] }
  /** `safety:states` batch per tile room (+ `tile:all`) and `vessel:safety` per vessel room. */
  | { kind: 'safety:states'; items: RealtimeSafetyState[] }
  /** `alert:raised` / `alert:updated` to `authority` and `org:<id>` (default: the demo fleet owner). */
  | { kind: 'alert'; alert: RealtimeAlert; event?: 'raised' | 'updated'; orgIds?: string[] }
  /** `cii:updated` to `org:<update.orgId>`. */
  | { kind: 'cii:updated'; update: CiiUpdatedV1 }
  /** Any event to rooms (default: every connection), not validated. */
  | { kind: 'emit'; event: string; payload: unknown; rooms?: string[] };

export interface MockRealtimeConnection {
  id: string;
  userId: string | null;
  orgId: string | null;
  roles: string[];
  /** `user:<id>`, `org:<id>`, `authority`, `tile:6:<x>:<y>` / `tile:all`, `vessel:<mmsi>`. */
  rooms: string[];
}

async function mockGateway(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${MOCK_GATEWAY_URL}${path}`, init);
  if (!response.ok) {
    throw new Error(
      `mock gateway ${init?.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return response;
}

/**
 * Pushes a realtime event to the app through the mock socket.io server. Wait for the room first
 * (`waitForRealtimeRoom`): events to rooms nobody joined yet are lost, like in production.
 */
export async function pushRealtime(message: MockRealtimeMessage): Promise<void> {
  await mockGateway('/__mock/realtime', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
}

/**
 * Delivers a platform event (contracts payload, validated by the mock) to the mock modules that
 * consume it, as NATS delivers it to a service: `alert.resolved.v1` resolves the inbox alert of
 * its `dedupKey` and pushes `alert:updated` (routes/alerts.mjs). Returns each consumer's result,
 * e.g. `[{ source: 'routes/alerts.mjs', result: { outcome: 'resolved', alertId } }]`.
 */
export async function publishMockEvent<Type extends EventType>(
  type: Type,
  payload: EventPayloadMap[Type],
): Promise<{ source: string; result: unknown }[]> {
  const response = await mockGateway('/__mock/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, payload }),
  });
  return ((await response.json()) as { consumers: { source: string; result: unknown }[] })
    .consumers;
}

/** Realtime connections of the mock gateway and their rooms. */
export async function realtimeConnections(): Promise<MockRealtimeConnection[]> {
  const response = await mockGateway('/__mock/realtime');
  return ((await response.json()) as { connections: MockRealtimeConnection[] }).connections;
}

/**
 * Waits until a realtime connection joined `room`: an exact name (`vessel:525005223`) or a
 * RegExp (`/^tile:/` once a live map sent its viewport).
 */
export async function waitForRealtimeRoom(room: string | RegExp, timeout = 15_000): Promise<void> {
  const matches = (name: string) => (typeof room === 'string' ? name === room : room.test(name));
  await expect
    .poll(async () => (await realtimeConnections()).some((c) => c.rooms.some(matches)), {
      message: `a realtime connection in room ${String(room)}`,
      timeout,
    })
    .toBe(true);
}

/** Waits until the app's realtime socket is connected (top bar indicator). */
export async function expectRealtimeConnected(page: Page): Promise<void> {
  await expect(page.getByTestId('realtime-status')).toHaveAttribute('data-status', 'connected');
}

/**
 * Restores the initial state of every mock module (their `reset()` export). The mock gateway
 * lives for the whole run: call it in `test.beforeEach` of specs that change mock data.
 */
export async function resetMockGateway(): Promise<void> {
  await mockGateway('/__mock/reset', { method: 'POST' });
}
