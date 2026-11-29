import type { RealtimeAlert } from '@darmawanweb/ais-its-contracts/realtime';
import { expect, test } from '@playwright/test';

import {
  axeViolations,
  expectRealtimeConnected,
  login,
  publishMockEvent,
  pushRealtime,
  resetMockGateway,
  USERS,
  waitForRealtimeRoom,
} from './fixtures';

/** Organization of the demo fleet (e2e/mock-server/lib.mjs ORGS[0]). */
const FLEET_ORG_ROOM = 'org:0192f0c8-7d3a-7c2e-9a1b-000000000001';

const liveAlert = (): RealtimeAlert => ({
  id: '0192f0c8-7d3a-7c2e-9a1b-00000000beef',
  type: 'collision',
  domain: 'safety',
  severity: 'critical',
  status: 'open',
  mmsi: 525019006,
  relatedMmsi: 525019009,
  title: 'Risiko tubrukan tinggi: KM Rempang ↔ MV Combi Tanjung',
  message: 'CPA 0,12 nm dalam 3,1 menit (pita tinggi).',
  lat: 1.02,
  lon: 103.93,
  zoneId: null,
  methodId: 'collision.cpa_tcpa',
  occurredAt: new Date().toISOString(),
  lastOccurredAt: new Date().toISOString(),
  occurrences: 1,
  data: { risk: 'high', cpaNm: 0.12, tcpaMin: 3.1 },
});

test.describe('alerts inbox (operations)', () => {
  test.beforeEach(() => resetMockGateway());
  test.afterAll(() => resetMockGateway());

  test('filters, detail drawer, acknowledge and resolve with confirmation', async ({ page }) => {
    await login(page, USERS.manager);
    const bell = page.getByTestId('alerts-bell');
    await expect(bell).toHaveAttribute('aria-label', 'Alert, 3 belum dibaca');

    await page.goto('/alerts');
    await expect(page.getByRole('heading', { level: 1, name: 'Alert' })).toBeVisible();
    const table = page.getByRole('table', { name: 'Kotak masuk alert' });
    await expect(table.getByRole('row')).toHaveCount(4);

    await page.getByRole('combobox', { name: 'Tingkat' }).click();
    await page.getByRole('option', { name: 'Kritis' }).click();
    await expect(page).toHaveURL(/severity=critical/);
    await expect(table.getByRole('row')).toHaveCount(2);

    await table.getByRole('row', { name: /Bahaya EWS/ }).click();
    await expect(page).toHaveURL(/alert=/);
    const detail = page.getByTestId('alert-detail');
    await expect(
      detail.getByRole('heading', { name: /Bahaya EWS: KM Bahari Nusantara/ }),
    ).toBeVisible();
    await expect(detail.getByText('Linimasa kejadian')).toBeVisible();
    await expect(detail.getByText('Jarak ke pipa')).toBeVisible();
    await expect(detail.getByTestId('alert-mini-map')).toBeVisible();
    await expect(detail.getByRole('button', { name: /Sumber metode/ }).first()).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await detail.getByRole('button', { name: 'Terima', exact: true }).click();
    await expect(page.getByText('Alert diterima')).toBeVisible();
    await expect(detail.getByText('Diterima').first()).toBeVisible();
    await expect(bell).toHaveAttribute('aria-label', 'Alert, 2 belum dibaca');

    await detail.getByRole('button', { name: 'Selesaikan', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText('Selesaikan alert ini?')).toBeVisible();
    await dialog.getByRole('button', { name: 'Selesaikan', exact: true }).click();
    await expect(page.getByText('Alert diselesaikan')).toBeVisible();
    await expect(detail.getByText('Diselesaikan').first()).toBeVisible();
    await expect(dialog).toBeHidden();

    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/alert=/);
  });

  test('new alerts appear live, critical ones raise a toast', async ({ page }) => {
    await login(page, USERS.manager);
    await page.goto('/alerts');
    await expectRealtimeConnected(page);
    await waitForRealtimeRoom(FLEET_ORG_ROOM);
    const table = page.getByRole('table', { name: 'Kotak masuk alert' });
    await expect(table.getByRole('row')).toHaveCount(4);

    await pushRealtime({ kind: 'alert', alert: liveAlert() });
    const row = table.getByRole('row', { name: /KM Rempang ↔ MV Combi Tanjung/ });
    await expect(row).toBeVisible();
    await expect(row.getByTestId('alert-fresh')).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: /Notifications/i })
        .getByText(/KM Rempang ↔ MV Combi Tanjung/),
    ).toBeVisible();

    // An update of another user (acknowledged elsewhere) patches the row in place.
    await pushRealtime({
      kind: 'alert',
      alert: { ...liveAlert(), status: 'acknowledged' },
      event: 'updated',
    });
    await expect(row.getByText('Diterima')).toBeVisible();
  });

  test('a detector resolution (alert.resolved.v1) shows live in the detail, inbox and bell', async ({
    page,
  }) => {
    const alertId = '0192f0c8-7d3a-7c2e-9a1b-0000000a1e01';
    await login(page, USERS.manager);
    const bell = page.getByTestId('alerts-bell');
    await expect(bell).toHaveAttribute('aria-label', 'Alert, 3 belum dibaca');
    await page.goto(`/alerts?alert=${alertId}`);
    await expectRealtimeConnected(page);
    await waitForRealtimeRoom(FLEET_ORG_ROOM);
    const detail = page.getByTestId('alert-detail');
    await expect(detail.getByRole('heading', { name: /Bahaya EWS/ })).toBeVisible();
    await expect(detail.getByTestId('alert-resolution')).toHaveCount(0);

    // What safety publishes when the vessel is safe again; notification resolves the inbox
    // alert of the dedupKey and pushes alert:updated (routes/alerts.mjs consumes it the same way).
    const resolution = {
      id: '0192f0c8-7d3a-7c2e-9a1b-00000000dead',
      alertId,
      type: 'ews',
      domain: 'safety',
      severity: 'critical',
      mmsi: 525005223,
      relatedMmsi: null,
      zoneId: null,
      dedupKey: 'ews:525005223',
      openedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
      resolvedAt: new Date().toISOString(),
      reason: 'safe: not at anchor within the warning distance',
      methodId: 'ews.pipeline_distance_status',
      data: { messageKey: 'safety.ews.resolved_safe', messageParams: {} },
    } as const;
    expect(await publishMockEvent('alert.resolved.v1', resolution)).toEqual([
      { source: 'routes/alerts.mjs', result: { outcome: 'resolved', alertId } },
    ]);
    await expect(
      detail.getByTestId('alert-resolution').getByText('Selesai otomatis oleh detektor'),
    ).toBeVisible();
    await expect(detail.getByTestId('alert-resolution-reason')).toHaveText(
      'aman: tidak lagi diprediksi berlabuh jangkar dalam jarak peringatan',
    );
    await expect(detail.getByText('Selesai', { exact: true }).first()).toBeVisible();
    await expect(bell).toHaveAttribute('aria-label', 'Alert, 2 belum dibaca');
    expect(await axeViolations(page)).toEqual([]);

    await page.keyboard.press('Escape');
    const row = page
      .getByRole('table', { name: 'Kotak masuk alert' })
      .getByRole('row', { name: /Bahaya EWS/ });
    await expect(row.getByTestId('alert-just-resolved')).toBeVisible();
    await expect(row.getByTestId('alert-resolved-by-detector')).toBeVisible();
    // Redelivery of the same event (idempotent by id) changes nothing.
    expect(await publishMockEvent('alert.resolved.v1', resolution)).toEqual([
      { source: 'routes/alerts.mjs', result: { outcome: 'duplicate' } },
    ]);
  });

  test('bell popover shows the latest alerts and opens one in the inbox', async ({ page }) => {
    await login(page, USERS.manager);
    await page.getByTestId('alerts-bell').click();
    const popover = page.getByRole('dialog');
    await expect(popover.getByText('3 alert terbuka')).toBeVisible();
    const latest = popover.getByRole('list', { name: 'Alert terbaru' });
    // The open alerts only (the badge counts unread open alerts); the mock has three.
    await expect(latest.getByRole('link')).toHaveCount(3);
    // Every unread alert is shown, so they are marked read (POST /alerts/read): badge gone.
    await expect(page.getByTestId('alerts-bell')).toHaveAttribute('aria-label', 'Alert');
    await expect(page.getByTestId('alerts-bell-count')).toHaveCount(0);
    // Raised with surveillance's English text and key: shown in the UI language.
    await expect(latest.getByRole('link', { name: /AIS gap of/ })).toHaveCount(0);
    await latest.getByRole('link', { name: /AIS terputus: Ocean Bulk Star/ }).click();
    await expect(page).toHaveURL(/\/alerts\?alert=.+&status=all/);
    await expect(
      page
        .getByTestId('alert-detail')
        .getByRole('heading', { name: 'AIS terputus: Ocean Bulk Star' }),
    ).toBeVisible();
  });

  test('CSV export downloads the filtered alerts', async ({ page }) => {
    await login(page, USERS.manager);
    await page.goto('/alerts?status=all&domain=safety');
    // 6 safety alerts of the mock (every status) + the header row.
    await expect(
      page.getByRole('table', { name: 'Kotak masuk alert' }).getByRole('row'),
    ).toHaveCount(7);
    const download = page.waitForEvent('download');
    await page.getByTestId('alerts-export').click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^alerts-\d{8}-\d{4}\.csv$/);
    const text = await (await file.createReadStream()).toArray();
    const csv = Buffer.concat(text).toString('utf8');
    expect(csv).toContain('Judul');
    expect(csv.trim().split('\n')).toHaveLength(7);
    expect(csv).not.toContain('Kapal gelap');
  });
});
