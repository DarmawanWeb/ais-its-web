import { type Permission, ROLE_PERMISSIONS, type Role } from '@darmawanweb/ais-its-contracts';
import { expect, type Page, test } from '@playwright/test';

import {
  axeViolations,
  NAV,
  navigationPaths,
  openPage,
  realtimeConnections,
  resetAndSignIn,
  SIDEBAR_PATHS,
  USERS,
} from './fixtures';

/**
 * View-as (auth 0.2.2): a super admin views the platform as an organization role. The mock
 * gateway's core (e2e/mock-server/server.mjs) answers like the auth service: the view's tokens
 * carry exactly the viewed role, so the sidebar, the pages and the realtime rooms follow it.
 */
const FLEET = { id: '0192f0c8-7d3a-7c2e-9a1b-000000000001', name: 'PT Pelayaran Nusantara' };
const KSOP = { id: '0192f0c8-7d3a-7c2e-9a1b-000000000002', name: 'KSOP Batam' };

const VIEWS: readonly { role: Exclude<Role, 'super_admin'>; label: string; org: typeof FLEET }[] = [
  { role: 'org_admin', label: 'Admin organisasi', org: FLEET },
  { role: 'fleet_manager', label: 'Manajer armada', org: FLEET },
  { role: 'viewer', label: 'Pengamat', org: FLEET },
  // Authority exists only in organizations of kind authority.
  { role: 'authority', label: 'Otoritas', org: KSOP },
];

const can = (role: Role, permission?: Permission) =>
  !permission || ROLE_PERMISSIONS[role].includes(permission);

const banner = (page: Page) => page.getByRole('region', { name: 'Mode lihat sebagai' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Lihat sebagai peran organisasi' });

async function sidebar(page: Page): Promise<string[]> {
  return (await navigationPaths(page)).toSorted();
}

test.describe('view as an organization role', () => {
  for (const view of VIEWS) {
    test(`${view.role}: the role's navigation from the organization list, then back`, async ({
      page,
      context,
    }) => {
      await resetAndSignIn(context, USERS.admin);
      await openPage(page, '/admin/organizations');

      await page.getByRole('button', { name: `Aksi untuk ${view.org.name}` }).click();
      await page.getByRole('menuitem', { name: 'Lihat sebagai…' }).click();
      await expect(
        dialog(page).getByRole('radio', { name: new RegExp(`^${view.org.name}`) }),
      ).toBeChecked();
      if (view.org === FLEET) {
        await expect(dialog(page).getByRole('radio', { name: /^Otoritas/ })).toHaveCount(0);
      }
      await dialog(page)
        .getByRole('radio', { name: new RegExp(`^${view.label}`) })
        .click();
      await dialog(page).getByRole('button', { name: 'Mulai melihat' }).click();
      await expect(dialog(page)).toBeHidden();

      await expect(banner(page)).toContainText(`Melihat sebagai ${view.label}`);
      await expect(banner(page)).toContainText(view.org.name);
      // The organization list needs org:manage: the view starts on the dashboard.
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const expected = NAV.filter((entry) => can(view.role, entry.permission)).map(
        (entry) => entry.path,
      );
      await expect.poll(() => sidebar(page)).toEqual(expected.toSorted());
      await expect(page.getByTestId('org-switcher')).toHaveCount(0);
      // The realtime connection re-handshakes with the view's token (rooms of the role).
      await expect
        .poll(async () =>
          (await realtimeConnections()).some(
            (connection) =>
              connection.orgId === view.org.id && connection.roles.join() === view.role,
          ),
        )
        .toBe(true);

      await banner(page).getByRole('button', { name: 'Keluar dari tampilan' }).click();
      await expect(banner(page)).toHaveCount(0);
      await expect(page.getByText('Kembali ke akses Anda sendiri')).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/organizations$/);
      await expect.poll(() => sidebar(page)).toEqual(SIDEBAR_PATHS.toSorted());
    });
  }

  test('from the user menu: stays on a page the role may open, survives a reload', async ({
    page,
    context,
  }) => {
    await resetAndSignIn(context, USERS.admin);
    await openPage(page, '/alerts');
    await page.getByTestId('user-menu').click();
    await page.getByRole('menuitem', { name: 'Lihat sebagai…' }).click();
    await dialog(page).getByRole('searchbox', { name: 'Cari organisasi…' }).fill('ksop');
    await dialog(page)
      .getByRole('radio', { name: /^KSOP Batam/ })
      .click();
    // The least privileged role is preselected: a preview changes real data.
    await expect(dialog(page).getByRole('radio', { name: /^Pengamat/ })).toBeChecked();
    await dialog(page).getByRole('button', { name: 'Mulai melihat' }).click();

    await expect(banner(page)).toContainText('Melihat sebagai Pengamat');
    await expect(page).toHaveURL(/\/alerts$/);
    expect(await axeViolations(page)).toEqual([]);

    // A reload restores the view: the refresh keeps the view's token, GET /me its details.
    await page.reload();
    await expect(banner(page)).toContainText('Melihat sebagai Pengamat');
    await expect(banner(page)).toContainText('KSOP Batam');

    // A page the role may not open stays refused (the API refuses it too).
    await page.goto('/admin/members');
    await expect(page.getByText('Akses ditolak', { exact: true })).toBeVisible();
    await expect(banner(page)).toBeVisible();

    await page.getByTestId('user-menu').click();
    await page.getByTestId('user-menu-exit-view-as').click();
    await expect(banner(page)).toHaveCount(0);
    // Back where the view started.
    await expect(page).toHaveURL(/\/alerts$/);
    await expect.poll(() => sidebar(page)).toEqual(SIDEBAR_PATHS.toSorted());
  });

  test('from the command palette, and out of it', async ({ page, context }) => {
    await resetAndSignIn(context, USERS.admin);
    await openPage(page, '/dashboard');
    const palette = page.getByRole('dialog', { name: 'Palet perintah' });
    await page.keyboard.press('ControlOrMeta+k');
    await palette.getByRole('option', { name: 'Lihat sebagai peran organisasi…' }).click();
    await expect(palette).toBeHidden();
    // Focus stays in the view-as dialog once the palette has closed.
    await expect(dialog(page).getByRole('searchbox', { name: 'Cari organisasi…' })).toBeFocused();
    await dialog(page)
      .getByRole('radio', { name: new RegExp(`^${FLEET.name}`) })
      .click();
    await dialog(page).getByRole('button', { name: 'Mulai melihat' }).click();
    await expect(banner(page)).toContainText('Melihat sebagai Pengamat');

    await page.keyboard.press('ControlOrMeta+k');
    await palette.getByRole('option', { name: 'Keluar dari mode lihat' }).click();
    await expect(banner(page)).toHaveCount(0);
    await expect.poll(() => sidebar(page)).toEqual(SIDEBAR_PATHS.toSorted());
  });

  test('is not offered to other roles', async ({ page, context }) => {
    await resetAndSignIn(context, USERS.orgAdmin);
    await openPage(page, '/dashboard');
    await page.getByTestId('user-menu').click();
    await expect(page.getByRole('menuitem', { name: /Profil/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Lihat sebagai…' })).toHaveCount(0);
    // The API refuses it too (403 PLATFORM_ADMIN_REQUIRED, e2e/mock-server/view-as.test.mjs).
  });
});
