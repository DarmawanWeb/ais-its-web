import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { DataTableColumnHeader } from '@/shared/domain-ui/data-table';
import { MmsiText } from '@/shared/domain-ui/values';
import { formatNumber } from '@/shared/lib/format';

import type { RegistryEntryDto } from '../api/registry';
import {
  CompletenessBadge,
  InFleetLink,
  RegistryFlagText,
  RegistryTypeText,
} from '../components/registry-cells';

/**
 * Columns of the registry browser. Sorting is the server's (`sort`): the column ids of the
 * sortable columns are the API's sort keys (name, built, gt, dwt).
 */
export function useRegistryColumns(): ColumnDef<RegistryEntryDto>[] {
  const { t, i18n } = useTranslation('vessels');
  return useMemo<ColumnDef<RegistryEntryDto>[]>(() => {
    const number = (value: number | null) => (
      <span className="font-mono text-sm whitespace-nowrap tabular-nums">
        {formatNumber(value, i18n.language, { maximumFractionDigits: 0 })}
      </span>
    );
    return [
      {
        id: 'name',
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('registryPage.columns.name')} />
        ),
        cell: ({ row }) => (
          <div className="flex min-w-40 flex-col gap-1">
            <span className="font-medium text-foreground">{row.original.name}</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <CompletenessBadge entry={row.original} />
              {row.original.fleetVesselMmsi !== null && (
                <InFleetLink mmsi={row.original.fleetVesselMmsi} />
              )}
              <span className="font-mono text-xs text-muted-foreground md:hidden">
                {row.original.imo ? `IMO ${row.original.imo}` : (row.original.mmsi ?? '')}
              </span>
            </span>
          </div>
        ),
        sortDescFirst: false,
        meta: { label: t('registryPage.columns.name'), alwaysVisible: true },
      },
      {
        id: 'imo',
        header: t('registryPage.columns.imo'),
        enableSorting: false,
        cell: ({ row }) =>
          row.original.imo ? (
            <span className="font-mono text-sm tabular-nums">{row.original.imo}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        meta: { label: t('registryPage.columns.imo') },
      },
      {
        id: 'mmsi',
        header: t('registryPage.columns.mmsi'),
        enableSorting: false,
        cell: ({ row }) => <MmsiText mmsi={row.original.mmsi} />,
        meta: { label: t('registryPage.columns.mmsi') },
      },
      {
        id: 'type',
        header: t('registryPage.columns.type'),
        enableSorting: false,
        cell: ({ row }) => <RegistryTypeText entry={row.original} className="max-w-56" />,
        meta: { label: t('registryPage.columns.type') },
      },
      {
        id: 'flag',
        header: t('registryPage.columns.flag'),
        enableSorting: false,
        cell: ({ row }) => <RegistryFlagText entry={row.original} />,
        meta: { label: t('registryPage.columns.flag') },
      },
      {
        id: 'built',
        accessorKey: 'built',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('registryPage.columns.built')} />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums">{row.original.built ?? '—'}</span>
        ),
        sortDescFirst: true,
        meta: { label: t('registryPage.columns.built') },
      },
      {
        id: 'gt',
        accessorKey: 'gt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('registryPage.columns.gt')} />
        ),
        cell: ({ row }) => number(row.original.gt),
        sortDescFirst: true,
        meta: { label: t('registryPage.columns.gt'), className: 'text-right' },
      },
      {
        id: 'dwt',
        accessorKey: 'dwt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('registryPage.columns.dwt')} />
        ),
        cell: ({ row }) => number(row.original.dwt),
        sortDescFirst: true,
        meta: { label: t('registryPage.columns.dwt'), className: 'text-right' },
      },
    ];
  }, [t, i18n.language]);
}
