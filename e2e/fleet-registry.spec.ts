import { expect, test } from '@playwright/test';

import { login, resetMockGateway, USERS } from './fixtures';

test.describe('fleet: ship registry', () => {
  test.beforeEach(async () => {
    await resetMockGateway();
  });

  test('browse, search and open a registry entry from the Registri tab', async ({ page }) => {
    await login(page, USERS.manager);
    await page.goto('/vessels');
    await page
      .getByRole('navigation', { name: 'Bagian menu kapal' })
      .getByRole('link', { name: 'Registri' })
      .click();
    await expect(page).toHaveURL(/\/vessels\/registry$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Registri kapal' })).toBeVisible();
    const table = page.getByRole('table', { name: 'Daftar registri kapal' });
    await expect(table.getByText('KM SAMUDRA RAYA')).toBeVisible();
    // A ship of the manager's fleet links to its vessel.
    await expect(
      table.getByRole('row', { name: /BAHARI NUSANTARA/ }).getByRole('link', { name: 'Di armada' }),
    ).toBeVisible();

    await page.getByLabel('Cari di registri berdasarkan nama, IMO atau MMSI').fill('segara');
    await expect(page).toHaveURL(/q=segara/);
    await expect(table.getByRole('row')).toHaveCount(3);

    await page.getByRole('switch', { name: 'Data belum lengkap' }).click();
    await expect(page).toHaveURL(/incomplete=1/);
    await expect(table.getByText('Tidak ada kapal yang cocok')).toBeVisible();
    await page.getByRole('button', { name: 'Atur ulang filter' }).first().click();

    await table.getByText('KM SAMUDRA RAYA').click();
    await expect(page).toHaveURL(/\/vessels\/registry\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'KM SAMUDRA RAYA' })).toBeVisible();
    await expect(page.getByText('IMO 9567890 · MMSI 525019103')).toBeVisible();
    await expect(page.getByText('Lengkap', { exact: true })).toBeVisible();
    // fleet_manager: no registry editing, but the fleet action.
    await expect(page.getByRole('button', { name: 'Lengkapi data' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Jadikan armada' })).toBeVisible();
    await page.getByRole('link', { name: 'Kembali ke registri' }).click();
    await expect(page).toHaveURL(/\/vessels\/registry$/);
  });

  test('a super_admin completes an entry, adds a photo and sees MMSI conflicts', async ({
    page,
  }) => {
    await login(page, USERS.admin);
    await page.goto('/vessels/registry?incomplete=1');
    const table = page.getByRole('table', { name: 'Daftar registri kapal' });
    await table.getByText('KM LAWIT').click();
    await expect(page.getByRole('heading', { level: 1, name: 'KM LAWIT' })).toBeVisible();
    await expect(page.getByTestId('registry-missing')).toContainText('MMSI, Bobot mati (DWT)');

    await page.getByRole('button', { name: 'Lengkapi data' }).click();
    const form = page.getByRole('form', { name: 'Lengkapi data KM LAWIT' });
    // The MMSI of another entry: 409 names and links that entry.
    await form.getByRole('spinbutton', { name: 'MMSI' }).fill('525019100');
    await form.getByRole('button', { name: 'Simpan perubahan' }).click();
    await expect(page.getByTestId('registry-conflict')).toContainText(
      'MMSI sudah dipakai entri registri lain',
    );
    await expect(page.getByRole('link', { name: 'Buka entri yang memakainya' })).toBeVisible();

    await form.getByRole('spinbutton', { name: 'MMSI' }).fill('525099001');
    await form.getByRole('spinbutton', { name: 'Bobot mati (DWT)' }).fill('4100');
    await form.getByRole('button', { name: 'Simpan perubahan' }).click();
    await expect(page.getByText('Data KM LAWIT tersimpan')).toBeVisible();
    await expect(page.getByText('IMO 8814275 · MMSI 525099001')).toBeVisible();
    await expect(page.getByTestId('registry-missing')).toHaveCount(0);
    await expect(page.getByText(/Diubah manual/)).toBeVisible();

    await page.getByLabel('Pilih foto kapal').setInputFiles({
      name: 'lawit.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
    await expect(page.getByText('Foto kapal diperbarui')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Foto kapal KM LAWIT' })).toBeVisible();
  });

  test('a viewer reads the registry without edit or fleet actions', async ({ page }) => {
    await login(page, USERS.viewer);
    await page.goto('/vessels/registry?q=lawit');
    const table = page.getByRole('table', { name: 'Daftar registri kapal' });
    await table.getByText('KM LAWIT').click();
    await expect(page.getByRole('heading', { level: 1, name: 'KM LAWIT' })).toBeVisible();
    await expect(
      page.getByText('Pengelola registri dapat melengkapinya.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lengkapi data' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Jadikan armada' })).toHaveCount(0);
    await expect(page.getByTestId('photo-dropzone')).toHaveCount(0);
  });

  test('"Jadikan armada" prefills the vessel form and asks for a missing MMSI', async ({
    page,
  }) => {
    await login(page, USERS.manager);
    await page.goto('/vessels/registry?q=lawit');
    await page.getByRole('table', { name: 'Daftar registri kapal' }).getByText('KM LAWIT').click();
    await page.getByRole('link', { name: 'Jadikan armada' }).click();
    await expect(page).toHaveURL(/\/vessels\/new\?registry=[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tambah Kapal' })).toBeVisible();
    await expect(page.getByTestId('registry-prefill')).toContainText('Entri ini belum punya MMSI');
    await expect(page.getByLabel('Nama kapal', { exact: true })).toHaveValue('KM LAWIT');
    await expect(page.getByLabel('Nomor IMO', { exact: true })).toHaveValue('8814275');
    await expect(page.getByRole('spinbutton', { name: 'MMSI' })).toHaveValue('');
    await page.getByTestId('vessel-save').click();
    await expect(page.getByText('Wajib diisi').first()).toBeVisible();

    // A ship already in the fleet links to its vessel instead.
    await page.goto('/vessels/registry?q=bahari');
    await page
      .getByRole('table', { name: 'Daftar registri kapal' })
      .getByText('BAHARI NUSANTARA')
      .click();
    await page.getByRole('link', { name: 'Lihat di armada' }).click();
    await expect(page).toHaveURL(/\/vessels\/525005223$/);
  });
});
