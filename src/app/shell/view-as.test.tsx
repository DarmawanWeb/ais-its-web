import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import type { OrganizationListItemDto, ViewAsDto } from '@/shared/api/generated/auth/model';
import { initSession, sessionStore } from '@/shared/auth/session';
import { useViewAsDialog } from '@/shared/stores/view-as-dialog';
import { authMock } from '@/test/msw/auth-handlers';
import { server } from '@/test/msw/server';
import { renderApp, type TestSession } from '@/test/render';
import { TEST_IDS } from '@/test/tokens';

// The HTTP client presents the session's token (the view-as routes check it).
initSession();

afterEach(() => {
  useViewAsDialog.setState({ open: false, organization: null });
  window.sessionStorage.clear();
});

const APP = { timeout: 10_000 };
const AT = '2026-11-01T00:00:00.000Z';
const SUPER_ADMIN: TestSession = { roles: ['org_admin', 'super_admin'] };

const ORGANIZATIONS: OrganizationListItemDto[] = [
  {
    id: TEST_IDS.orgA,
    name: 'PT Pelayaran Nusantara',
    slug: 'pelayaran-nusantara',
    kind: 'shipping_company',
    createdAt: AT,
    updatedAt: AT,
    memberCount: 3,
    apiKeyCount: 1,
  },
  {
    id: TEST_IDS.orgB,
    name: 'KSOP Batam',
    slug: 'ksop-batam',
    kind: 'authority',
    createdAt: AT,
    updatedAt: AT,
    memberCount: 2,
    apiKeyCount: 0,
  },
];

/** A super admin whose session the MSW auth service knows (GET /organizations for pickers). */
function superAdmin() {
  authMock.refreshValid = true;
  authMock.roles = ['org_admin', 'super_admin'];
  authMock.orgId = TEST_IDS.orgA;
  server.use(
    http.get('*/api/v2/organizations/stats', () =>
      HttpResponse.json({
        total: 2,
        byKind: { shipping_company: 1, authority: 1, platform: 0, research: 0 },
      }),
    ),
    http.get('*/api/v2/organizations', () =>
      HttpResponse.json({
        data: ORGANIZATIONS,
        meta: { page: 1, pageSize: 100, total: ORGANIZATIONS.length },
      }),
    ),
  );
}

const banner = () => screen.queryByRole('region', { name: 'Mode lihat sebagai' });
const sidebarPaths = () =>
  [
    ...screen
      .getByRole('navigation', { name: 'Navigasi utama' })
      .querySelectorAll<HTMLAnchorElement>('a[href]'),
  ].map((link) => link.getAttribute('href'));

describe('view as an organization role', { timeout: 30_000 }, () => {
  it('starts from the user menu, follows the viewed role and exits back', async () => {
    const user = userEvent.setup();
    superAdmin();
    const { router } = renderApp({ route: '/admin/organizations', session: SUPER_ADMIN });
    await screen.findByRole('heading', { level: 1, name: 'Organisasi' }, APP);
    expect(sidebarPaths()).toContain('/admin/organizations');

    await user.click(screen.getByTestId('user-menu'));
    await user.click(await screen.findByRole('menuitem', { name: 'Lihat sebagai…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lihat sebagai peran organisasi' });
    expect(within(dialog).getByRole('button', { name: 'Mulai melihat' })).toBeDisabled();

    await user.click(await within(dialog).findByRole('radio', { name: /^KSOP Batam/ }, APP));
    // An authority offers the Authority role; the least privileged role is chosen first.
    expect(within(dialog).getByRole('radio', { name: /^Otoritas/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /^Pengamat/ })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: /^Manajer armada/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Mulai melihat' }));

    await waitFor(() => expect(banner()).toBeInTheDocument());
    expect(banner()).toHaveTextContent('Melihat sebagai Manajer armada');
    expect(banner()).toHaveTextContent('KSOP Batam');
    expect(sessionStore.getState().claims).toMatchObject({
      org: TEST_IDS.orgB,
      roles: ['fleet_manager'],
    });
    // The organization list needs org:manage: the view goes home, every role may open it.
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'));
    expect(sidebarPaths()).not.toContain('/admin/organizations');
    expect(sidebarPaths()).toContain('/vessels');
    expect(screen.queryByTestId('org-switcher')).not.toBeInTheDocument();
    expect(screen.getByText('Melihat KSOP Batam sebagai Manajer armada')).toBeInTheDocument();

    await user.click(within(banner()!).getByRole('button', { name: 'Keluar dari tampilan' }));
    await waitFor(() => expect(banner()).not.toBeInTheDocument());
    expect(sessionStore.getState().claims).toMatchObject({
      org: TEST_IDS.orgA,
      roles: ['org_admin', 'super_admin'],
    });
    // Back where the view started, with the super admin's navigation.
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/organizations'));
    expect(sidebarPaths()).toContain('/admin/organizations');
    expect(await screen.findByText('Kembali ke akses Anda sendiri')).toBeInTheDocument();
  });

  it('opens from the organization list with the organization chosen (no Authority there)', async () => {
    const user = userEvent.setup();
    superAdmin();
    renderApp({ route: '/admin/organizations', session: SUPER_ADMIN });
    const table = await screen.findByRole('table', { name: 'Organisasi' }, APP);
    await user.click(
      within(table).getByRole('button', { name: 'Aksi untuk PT Pelayaran Nusantara' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Lihat sebagai…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lihat sebagai peran organisasi' });
    expect(
      await within(dialog).findByRole('radio', { name: /^PT Pelayaran Nusantara/ }, APP),
    ).toBeChecked();
    expect(within(dialog).queryByRole('radio', { name: /^Otoritas/ })).not.toBeInTheDocument();
    expect(
      within(dialog).getByText('Peran Otoritas hanya ada di organisasi berjenis otoritas.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /^Admin organisasi/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: /^Admin organisasi/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Mulai melihat' }));
    await waitFor(() => expect(banner()).toHaveTextContent('Melihat sebagai Admin organisasi'));
    expect(banner()).toHaveTextContent('PT Pelayaran Nusantara');
    // An org admin manages members but not organizations.
    expect(sidebarPaths()).toContain('/admin/members');
    expect(sidebarPaths()).not.toContain('/admin/organizations');
  });

  it('offers to leave a view the session already is (409 VIEW_AS_ACTIVE)', async () => {
    const user = userEvent.setup();
    superAdmin();
    // Another tab started a view; this tab still holds the super admin's earlier token.
    authMock.view = {
      role: 'viewer',
      orgId: TEST_IDS.orgA,
      orgName: 'PT Pelayaran Nusantara',
      orgSlug: 'pelayaran-nusantara',
      orgKind: 'shipping_company',
      realRoles: ['org_admin', 'super_admin'],
      returnOrgId: TEST_IDS.orgA,
      startedAt: AT,
    } satisfies ViewAsDto;
    renderApp({ route: '/methodology', session: SUPER_ADMIN });
    await screen.findByRole('heading', { level: 1 }, APP);

    await user.click(screen.getByTestId('user-menu'));
    await user.click(await screen.findByRole('menuitem', { name: 'Lihat sebagai…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lihat sebagai peran organisasi' });
    await user.click(await within(dialog).findByRole('radio', { name: /^KSOP Batam/ }, APP));
    await user.click(within(dialog).getByRole('button', { name: 'Mulai melihat' }));
    const error = await within(dialog).findByTestId('view-as-error');
    expect(error).toHaveTextContent('Sesi ini sudah melihat sebagai suatu peran');

    await user.click(within(error).getByRole('button', { name: 'Keluar dari tampilan saat ini' }));
    await waitFor(() => expect(within(dialog).queryByTestId('view-as-error')).toBeNull());
    expect(authMock.view).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Mulai melihat' }));
    await waitFor(() => expect(banner()).toHaveTextContent('KSOP Batam'));
  });

  it('shows the banner of a view GET /me reports (e.g. after a reload)', async () => {
    authMock.roles = ['org_admin', 'super_admin'];
    authMock.view = {
      role: 'authority',
      orgId: TEST_IDS.orgB,
      orgName: 'KSOP Batam',
      orgSlug: 'ksop-batam',
      orgKind: 'authority',
      realRoles: ['org_admin', 'super_admin'],
      returnOrgId: TEST_IDS.orgA,
      startedAt: AT,
    } satisfies ViewAsDto;
    renderApp({ route: '/methodology', session: { roles: ['authority'], org: TEST_IDS.orgB } });
    await waitFor(() => expect(banner()).toHaveTextContent('Melihat sebagai Otoritas'), APP);
    expect(banner()).toHaveTextContent('KSOP Batam');
  });

  it('is offered to super admins only', async () => {
    const user = userEvent.setup();
    renderApp({ route: '/methodology', session: { roles: ['org_admin'] } });
    await screen.findByRole('heading', { level: 1 }, APP);
    await user.click(screen.getByTestId('user-menu'));
    expect(await screen.findByRole('menuitem', { name: /Profil/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Lihat sebagai…' })).not.toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
  });
});
