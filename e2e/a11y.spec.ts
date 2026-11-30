import { expect, test } from '@playwright/test';

import {
  axeViolations,
  expectSidebarPaths,
  openPage,
  resetAndSignIn,
  SIDEBAR_PATHS,
} from './fixtures';

/**
 * Pages that hold a lot more DOM than the others (/methodology renders the whole method catalog,
 * about 60 000 elements with KaTeX): axe alone takes about 9 s there on a fast machine, so these
 * get three times the (CI-scaled) default budget.
 */
const HEAVY_PAGES = new Set(['/methodology']);

/**
 * axe-core (WCAG 2.1 A/AA) on the login page and on every page of the sidebar, in both themes.
 * Feature pages are covered as soon as they have a nav entry (`NAV` of e2e/fixtures.ts, checked
 * against the sidebar below); add a spec for pages without one. One test per page: each page has
 * its own time budget and a retry repeats that page only. The tests are independent (each signs
 * in on its own and resets the mock gateway), so the CI shards may split the file anywhere.
 */
test.describe.configure({ mode: 'parallel' });

test('the sweep covers every sidebar entry', async ({ page }) => {
  await expectSidebarPaths(page);
});

for (const colorScheme of ['dark', 'light'] as const) {
  test.describe(`accessibility (${colorScheme} theme)`, () => {
    test.use({ colorScheme });
    test.beforeEach(async ({ page }) => {
      // Theme preference "system": the app follows the emulated colour scheme.
      await page.addInitScript(() =>
        window.localStorage.setItem(
          'ais-ui',
          JSON.stringify({ state: { theme: 'system' }, version: 1 }),
        ),
      );
    });

    test('login page', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Masuk ke konsol' })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      expect(await axeViolations(page)).toEqual([]);
    });

    test.describe('every page of the sidebar', () => {
      test.beforeEach(async ({ context }) => {
        await resetAndSignIn(context);
      });

      for (const path of SIDEBAR_PATHS) {
        test(path, async ({ page }) => {
          test.slow(HEAVY_PAGES.has(path));
          await openPage(page, path);
          await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
          await page.waitForLoadState('networkidle');
          expect(await axeViolations(page), path).toEqual([]);
        });
      }
    });
  });
}

/**
 * The same sweep at phone width (390 px), where tables and code blocks scroll sideways: a
 * scrolling region must be reachable with the keyboard (axe `scrollable-region-focusable`).
 * Also the vessel detail and edit pages (fuel formula code blocks).
 */
test.describe('accessibility at 390 px (dark theme)', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ context }) => {
    await resetAndSignIn(context);
  });

  for (const path of [...SIDEBAR_PATHS, '/vessels/525005223', '/vessels/525005223/edit']) {
    test(path, async ({ page }) => {
      test.slow(HEAVY_PAGES.has(path));
      await openPage(page, path);
      await page.waitForLoadState('networkidle');
      expect(await axeViolations(page), path).toEqual([]);
    });
  }
});
