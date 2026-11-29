import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { axeViolations, login, resetMockGateway, USERS } from './fixtures';

/** Zoom of the newest MapLibre map (window.__AIS_E2E_MAPS__, e2e build). */
async function mapZoom(page: Page): Promise<number> {
  return page.evaluate(() => {
    const maps = (window as unknown as { __AIS_E2E_MAPS__?: { getZoom(): number }[] })
      .__AIS_E2E_MAPS__;
    return maps?.at(-1)?.getZoom() ?? Number.NaN;
  });
}

test.describe('shared overlays, maps and exports', () => {
  test.beforeEach(async () => {
    await resetMockGateway();
  });

  test('overlays return focus to the control that opened them', async ({ page }) => {
    await login(page);

    // A dialog opened through controlled state (no DialogTrigger).
    await page.goto('/zones');
    const importButton = page.getByRole('button', { name: 'Impor GeoJSON' });
    await importButton.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // The close button is named in the UI language.
    await expect(dialog.getByRole('button', { name: 'Tutup', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(importButton).toBeFocused();

    // A drawer opened from a table row: Enter (or Space) on the row, focus back on the row.
    await page.goto('/alerts');
    const row = page.locator('tbody tr[tabindex="0"]').first();
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('alert-detail')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('alert-detail')).toBeHidden();
    await expect(row).toBeFocused();
    await expect(row).toContainText('tekan Enter untuk membuka detail');

    // The command palette, opened from the top bar.
    const trigger = page.getByTestId('command-palette-trigger');
    await trigger.click();
    await expect(page.getByRole('dialog', { name: 'Palet perintah' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });

  test('an embedded map leaves the mouse wheel to the page; map pages keep it', async ({
    page,
  }) => {
    await login(page);
    await page.goto('/dashboard');
    const canvas = page.getByTestId('map-canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    await expect.poll(() => mapZoom(page)).not.toBeNaN();
    const zoomBefore = await mapZoom(page);
    const scrollBefore = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let step = 0; step < 5; step += 1) await page.mouse.wheel(0, 120);
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0))
      .toBeGreaterThan(scrollBefore);
    expect(await mapZoom(page)).toBeCloseTo(zoomBefore, 3);

    // The live map (full-bleed route) zooms with the wheel; its controls speak Indonesian.
    await page.goto('/map');
    await expect.poll(() => mapZoom(page)).not.toBeNaN();
    const liveZoom = await mapZoom(page);
    const live = (await page.getByTestId('map-canvas').boundingBox())!;
    await page.mouse.move(live.x + live.width / 2, live.y + live.height / 2);
    for (let step = 0; step < 5; step += 1) await page.mouse.wheel(0, -120);
    await expect.poll(() => mapZoom(page)).toBeGreaterThan(liveZoom);
    await expect(page.getByRole('button', { name: 'Perbesar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom in' })).toHaveCount(0);
    await expect(page.locator('canvas[aria-label="Peta"]')).toHaveCount(1);
  });

  test('client-built CSV exports neutralise spreadsheet formulas', async ({ page }) => {
    await page.route(/\/api\/v2\/zones\?/, async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { data: { name: string; code: string }[] };
      body.data[0] = {
        ...body.data[0]!,
        name: '=HYPERLINK("http://evil.example","Buka")',
        code: '+SUM(9)',
      };
      await route.fulfill({ response, json: body });
    });
    await login(page, USERS.orgAdmin);
    await page.goto('/zones');
    await expect(page.getByRole('cell', { name: /HYPERLINK/ }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Ekspor' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Ekspor CSV' }).click(),
    ]);
    const csv = readFileSync(await download.path(), 'utf8');
    expect(csv).toContain(`"'+SUM(9)"`);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""Buka"")"`);
    expect(csv).not.toMatch(/,=HYPERLINK|,"=HYPERLINK|,\+SUM/);
  });

  test('full-page states have exactly one h1 (404, the shell 403)', async ({ page }) => {
    await login(page, USERS.viewer);
    await page.goto('/halaman-tidak-ada');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Halaman tidak ditemukan');
    for (const path of ['/admin/organizations', '/zones/new']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText('Akses ditolak');
    }
  });
});

/**
 * axe on states the sidebar sweep never sees: open overlays (drawer, popover, sheet over a
 * selected row) and an error state, in the theme where each was at risk.
 */
test.describe('accessibility of overlays and error states', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() =>
      window.localStorage.setItem(
        'ais-ui',
        JSON.stringify({ state: { theme: 'system' }, version: 1 }),
      ),
    );
  });

  test.describe('light theme', () => {
    test.use({ colorScheme: 'light' });

    test('alert drawer, method popover and error state', async ({ page }) => {
      await login(page);
      await page.goto('/alerts');
      await page.locator('tbody tr[tabindex="0"]').first().click();
      await expect(page.getByTestId('alert-detail')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await axeViolations(page), 'alert drawer').toEqual([]);
      await page.keyboard.press('Escape');

      await page.goto('/cii');
      await page
        .getByRole('button', { name: /^Sumber metode/ })
        .first()
        .click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await axeViolations(page), 'method popover').toEqual([]);

      await page.route(/\/api\/v2\/vessels\?/, (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          json: {
            type: 'about:blank',
            title: 'Internal Server Error',
            status: 500,
            code: 'INTERNAL_ERROR',
            traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
          },
        }),
      );
      await page.goto('/vessels');
      await expect(page.getByText(/INTERNAL_ERROR/)).toBeVisible({ timeout: 20_000 });
      expect(await axeViolations(page), 'error state').toEqual([]);
    });
  });

  test.describe('dark theme', () => {
    test.use({ colorScheme: 'dark' });

    test('event sheet over a selected row', async ({ page }) => {
      await login(page);
      await page.goto('/surveillance/fishing');
      await page.locator('tbody tr[tabindex="0"]').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await axeViolations(page)).toEqual([]);
    });
  });
});
