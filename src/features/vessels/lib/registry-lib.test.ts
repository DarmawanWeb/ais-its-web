import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { ApiProblem } from '@/shared/api/problem';

import type { RegistryEntryDto } from '../api/registry';
import {
  conflictField,
  conflictingEntryId,
  missingFieldsOf,
  registryListParams,
  registryStateFromSearch,
  registryStateToSearch,
  registryTypeGroup,
} from './registry-browse';
import {
  createRegistryFormSchema,
  imoCheckDigitValid,
  registryFormDefaults,
  toRegistryPatch,
} from './registry-form';

const ENTRY: RegistryEntryDto = {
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
  missingFields: ['dwt', 'mmsi'],
  photoUrl: null,
  editedFields: [],
  editedAt: null,
  fleetVesselMmsi: null,
};

const t = ((key: string) => key) as unknown as TFunction;

describe('registry list state', () => {
  it('reads the URL, ignoring bad values', () => {
    const state = registryStateFromSearch(
      new URLSearchParams(
        'q=lawit&type=Tanker&mmsi=without&incomplete=1&sort=gt&order=desc&page=3&size=50',
      ),
    );
    expect(state).toEqual({
      search: 'lawit',
      typeName: 'Tanker',
      flagName: '',
      mmsi: 'without',
      incomplete: true,
      sort: 'gt',
      order: 'desc',
      page: 3,
      pageSize: 50,
    });
    const bad = registryStateFromSearch(new URLSearchParams('mmsi=x&sort=imo&page=-1&size=7'));
    expect(bad).toMatchObject({ mmsi: '', sort: '', page: 1, pageSize: 20 });
  });

  it('writes only what differs from the defaults and keeps other parameters', () => {
    const state = registryStateFromSearch(new URLSearchParams(''));
    expect(registryStateToSearch(state, new URLSearchParams('tab=x')).toString()).toBe('tab=x');
    const next = registryStateToSearch(
      { ...state, search: ' km ', flagName: 'Indonesia', sort: 'built', order: 'desc' },
      new URLSearchParams(),
    );
    expect(next.toString()).toBe('q=km&flag=Indonesia&sort=built&order=desc');
  });

  it('maps the state to the API query (no sort: name order or best match)', () => {
    const state = registryStateFromSearch(new URLSearchParams('q=km&mmsi=with&incomplete=1'));
    expect(registryListParams(state)).toEqual({
      page: 1,
      pageSize: 20,
      q: 'km',
      hasMmsi: 'true',
      incomplete: 'true',
    });
    expect(registryListParams({ ...state, search: '', sort: 'dwt', order: 'asc' })).toMatchObject({
      sort: 'dwt',
      order: 'asc',
    });
  });
});

describe('registry entries', () => {
  it('orders the missing fields like the service and colours the type group', () => {
    expect(missingFieldsOf(ENTRY)).toEqual(['mmsi', 'dwt']);
    expect(registryTypeGroup(ENTRY)).toBe('passenger');
    expect(registryTypeGroup({ type: null, typeName: 'Oil Tanker' })).toBe('tanker');
    expect(registryTypeGroup({ type: null, typeName: null })).toBe('unknown');
  });

  it('finds the other entry and the field of a 409', () => {
    const problem = new ApiProblem({
      kind: 'http',
      status: 409,
      code: 'MMSI_ALREADY_EXISTS',
      title: 'Conflict',
      detail: 'MMSI 525019100 belongs to registry entry 0192F0C8-7D3A-7C2E-9A25-000000000001',
      extensions: { mmsi: 525019100 },
    });
    expect(conflictingEntryId(problem, ENTRY.id)).toBe('0192f0c8-7d3a-7c2e-9a25-000000000001');
    expect(conflictField(problem)).toBe('mmsi');
    const named = new ApiProblem({
      kind: 'http',
      status: 409,
      code: 'IMO_ALREADY_EXISTS',
      title: 'Conflict',
      extensions: { entryId: '0192f0c8-7d3a-7c2e-9a25-000000000002' },
    });
    expect(conflictingEntryId(named, ENTRY.id)).toBe('0192f0c8-7d3a-7c2e-9a25-000000000002');
    expect(conflictField(named)).toBe('imo');
  });
});

describe('registry form', () => {
  it('sends only the changed fields, clearing emptied ones', () => {
    const values = { ...registryFormDefaults(ENTRY) };
    expect(toRegistryPatch(values, ENTRY)).toEqual({});
    expect(
      toRegistryPatch(
        { ...values, mmsi: 525099001, dwt: 4100, flagName: ' ', flag: 'id', imo: 'IMO 9037941' },
        ENTRY,
      ),
    ).toEqual({ mmsi: 525099001, dwt: 4100, flagName: null, imo: '9037941' });
  });

  it('validates changed values only (legacy IMO numbers do not block an edit)', () => {
    const defaults = registryFormDefaults(ENTRY);
    const schema = createRegistryFormSchema(t, defaults);
    // 8814275 has a wrong check digit, but it is the registry's own value.
    expect(schema.safeParse({ ...defaults, dwt: 4100 }).success).toBe(true);
    const wrong = schema.safeParse({ ...defaults, imo: '9123456', mmsi: 12 });
    expect(wrong.success).toBe(false);
    expect(wrong.error?.issues.map((issue) => issue.path[0])).toEqual(['imo', 'mmsi']);
    expect(imoCheckDigitValid('9037941')).toBe(true);
    expect(imoCheckDigitValid('9123456')).toBe(false);
  });
});
