import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import type { RegistryEntryDto, UpdateRegistryEntryDto } from '@/shared/api/generated/fleet/model';
import { server } from '@/test/msw/server';
import { renderApp } from '@/test/render';

/** The app shell and the lazy page can take a while on a busy machine. */
const APP = { timeout: 10_000 };

const LAWIT: RegistryEntryDto = {
  id: '0192f0c8-7d3a-7c2e-9a25-000000000007',
  imo: '8814275',
  mmsi: null,
  name: 'KM LAWIT',
  built: 1986,
  flag: 'ID',
  flagName: 'Indonesia',
  type: 'PRR',
  typeName: 'Ro-Ro Passenger Ship',
  gt: 5684,
  dwt: null,
  loaM: 99.8,
  beamM: 18,
  draughtM: null,
  class: null,
  classCode: null,
  updatedAt: '2026-11-01T00:00:00.000Z',
  missingFields: ['mmsi', 'dwt'],
  photoUrl: null,
  editedFields: [],
  editedAt: null,
  fleetVesselMmsi: null,
};

const BAHARI: RegistryEntryDto = {
  ...LAWIT,
  id: '0192f0c8-7d3a-7c2e-9a25-000000000006',
  imo: '9037941',
  mmsi: 525005223,
  name: 'BAHARI NUSANTARA',
  typeName: 'Oil Tanker',
  type: 'TNK',
  dwt: 3500,
  missingFields: [],
  fleetVesselMmsi: 525005223,
};

function mockRegistry() {
  const listParams: URLSearchParams[] = [];
  const patches: UpdateRegistryEntryDto[] = [];
  server.use(
    http.get('*/api/v2/registry', ({ request }) => {
      listParams.push(new URL(request.url).searchParams);
      return HttpResponse.json({
        data: [BAHARI, LAWIT],
        meta: { page: 1, pageSize: 20, total: 2 },
      });
    }),
    http.get('*/api/v2/registry/facets', () =>
      HttpResponse.json({
        types: [{ name: 'Oil Tanker', count: 1 }],
        flags: [{ name: 'Indonesia', count: 2 }],
      }),
    ),
    http.get('*/api/v2/registry/entries/:id', ({ params }) =>
      HttpResponse.json(params.id === LAWIT.id ? LAWIT : BAHARI),
    ),
    http.patch('*/api/v2/registry/entries/:id', async ({ request }) => {
      const body = (await request.json()) as UpdateRegistryEntryDto;
      patches.push(body);
      if (body.mmsi === 525005223) {
        return HttpResponse.json(
          {
            type: 'urn:ais-its:problem:mmsi_already_exists',
            status: 409,
            code: 'MMSI_ALREADY_EXISTS',
            title: 'Conflict',
            detail: `MMSI 525005223 belongs to registry entry ${BAHARI.id}`,
            entryId: BAHARI.id,
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        );
      }
      return HttpResponse.json({
        ...LAWIT,
        mmsi: body.mmsi ?? null,
        missingFields: ['dwt'],
        editedFields: ['mmsi'],
        editedAt: '2026-12-01T00:00:00.000Z',
      } satisfies RegistryEntryDto);
    }),
  );
  return { listParams, patches };
}

describe('registry tab', { timeout: 30_000 }, () => {
  it('lists the registry with completeness, fleet links and URL filters', async () => {
    const mock = mockRegistry();
    const user = userEvent.setup();
    const { router } = renderApp({ route: '/vessels/registry' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Registri kapal' }, APP),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Daftar registri kapal' });
    const lawit = (await within(table).findByText('KM LAWIT')).closest('tr')!;
    expect(within(lawit).getByText('Kurang 2 data')).toBeInTheDocument();
    const bahari = within(table).getByText('BAHARI NUSANTARA').closest('tr')!;
    expect(within(bahari).getByRole('link', { name: 'Di armada' })).toHaveAttribute(
      'href',
      '/vessels/525005223',
    );
    expect(screen.getByRole('link', { name: 'Registri' })).toHaveAttribute('aria-current', 'page');

    await user.click(screen.getByRole('switch', { name: 'Data belum lengkap' }));
    await waitFor(() => expect(router.state.location.search).toBe('?incomplete=1'));
    await waitFor(() => expect(mock.listParams.at(-1)?.get('incomplete')).toBe('true'));
    await user.type(
      screen.getByLabelText('Cari di registri berdasarkan nama, IMO atau MMSI'),
      'lawit',
    );
    await waitFor(() => expect(mock.listParams.at(-1)?.get('q')).toBe('lawit'));

    await user.click(within(table).getByText('KM LAWIT'));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/vessels/registry/${LAWIT.id}`),
    );
  });

  it('lets a super_admin complete an entry and names the entry of a conflict', async () => {
    const mock = mockRegistry();
    const user = userEvent.setup();
    renderApp({ route: `/vessels/registry/${LAWIT.id}`, session: { roles: ['super_admin'] } });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'KM LAWIT' }, APP),
    ).toBeInTheDocument();
    expect(screen.getByTestId('registry-missing')).toHaveTextContent('MMSI, Bobot mati (DWT)');
    expect(screen.getByRole('link', { name: 'Jadikan armada' })).toHaveAttribute(
      'href',
      `/vessels/new?registry=${LAWIT.id}`,
    );

    await user.click(screen.getByRole('button', { name: 'Lengkapi data' }));
    const form = screen.getByRole('form', { name: 'Lengkapi data KM LAWIT' });
    const mmsi = within(form).getByRole('spinbutton', { name: 'MMSI' });
    await user.type(mmsi, '525005223');
    await user.click(within(form).getByRole('button', { name: 'Simpan perubahan' }));
    expect(await screen.findByTestId('registry-conflict')).toHaveTextContent(
      'MMSI sudah dipakai entri registri lain',
    );
    expect(screen.getByRole('link', { name: 'Buka entri yang memakainya' })).toHaveAttribute(
      'href',
      `/vessels/registry/${BAHARI.id}`,
    );

    await user.clear(mmsi);
    await user.type(mmsi, '525099001');
    await user.click(within(form).getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(mock.patches.at(-1)).toEqual({ mmsi: 525099001 }));
    expect(await screen.findByText('Data KM LAWIT tersimpan')).toBeInTheDocument();
  });

  it('shows a viewer the entry without editing or fleet actions', async () => {
    mockRegistry();
    renderApp({ route: `/vessels/registry/${LAWIT.id}`, session: { roles: ['viewer'] } });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'KM LAWIT' }, APP),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pengelola registri dapat melengkapinya/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lengkapi data' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Jadikan armada' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('photo-dropzone')).not.toBeInTheDocument();
  });
});
