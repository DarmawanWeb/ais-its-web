import { expect, test } from '@playwright/test';

import { expectSidebarPaths, openPage, resetAndSignIn, SIDEBAR_PATHS } from './fixtures';

/**
 * Every page of the sidebar fits the viewport: no horizontal page scroll (desktop and 390 px).
 * One test per page and width: each has its own time budget and a retry repeats that case only.
 */
test.describe.configure({ mode: 'parallel' });

test('the sweep covers every sidebar entry', async ({ page }) => {
  await expectSidebarPaths(page);
});

for (const width of [1280, 390]) {
  test.describe(`no horizontal page scroll at ${width} px`, () => {
    test.use({ viewport: { width, height: 844 } });
    test.beforeEach(async ({ context }) => {
      await resetAndSignIn(context);
    });

    for (const path of SIDEBAR_PATHS) {
      test(path, async ({ page }) => {
        await openPage(page, path);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => {
          const root = document.documentElement;
          return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth };
        });
        expect(overflow.scrollWidth, `${path} at ${width}px`).toBeLessThanOrEqual(
          overflow.clientWidth,
        );
      });
    }
  });
}
