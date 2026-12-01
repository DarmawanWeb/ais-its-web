import type { OnChangeFn, SortingState, VisibilityState } from '@tanstack/react-table';
import { BookOpen, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { localizeProblem } from '@/shared/api/problem-copy';
import { DataTable } from '@/shared/domain-ui/data-table';
import { EmptyState } from '@/shared/domain-ui/feedback';
import { PageHeader } from '@/shared/domain-ui/page-header';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { formatNumber } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';

import { type RegistryFacetDto, useRegistryFacets, useRegistryList } from '../api/registry';
import { VesselsNav } from '../components/vessels-nav';
import { useRegistryColumns } from '../hooks/use-registry-columns';
import { useRegistryListState } from '../hooks/use-registry-list-state';
import { fleetProblemCopies } from '../lib/problems';
import { type MmsiFilter, registryListParams, type RegistrySortKey } from '../lib/registry-browse';

const ALL = '__all__';
/** Columns hidden below 768 px (the name cell shows the IMO number or MMSI there). */
const MOBILE_HIDDEN: VisibilityState = {
  imo: false,
  mmsi: false,
  flag: false,
  gt: false,
  dwt: false,
};

/** Facet options with the current value kept even when the facets do not list it (URL). */
function facetOptions(facets: readonly RegistryFacetDto[] | undefined, current: string) {
  const options = [...(facets ?? [])];
  if (current && !options.some((facet) => facet.name.toLowerCase() === current.toLowerCase()))
    options.unshift({ name: current, count: 0 });
  return options;
}

/** `/vessels/registry` (`vessel:read`): the global ship registry, server-side paged. */
export function RegistryListPage() {
  const { t, i18n } = useTranslation('vessels');
  const navigate = useNavigate();
  const location = useLocation();
  const wide = useMediaQuery('(min-width: 768px)');
  const { state, update } = useRegistryListState();

  const [searchInput, setSearchInput] = useState(state.search);
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  useEffect(() => {
    if (debouncedSearch !== state.search) update({ search: debouncedSearch });
    // Only the debounced input drives the URL; the URL is the source of truth otherwise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const list = useRegistryList(registryListParams(state));
  const facets = useRegistryFacets();
  const columns = useRegistryColumns();
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const copies = useMemo(() => fleetProblemCopies(t), [t]);

  const sorting = useMemo<SortingState>(
    () => (state.sort ? [{ id: state.sort, desc: state.order === 'desc' }] : []),
    [state.sort, state.order],
  );
  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    const first = next[0];
    update(
      first
        ? { sort: first.id as RegistrySortKey, order: first.desc ? 'desc' : 'asc' }
        : { sort: '', order: 'asc' },
    );
  };

  const filtered = Boolean(
    state.search || state.typeName || state.flagName || state.mmsi || state.incomplete,
  );
  const resetFilters = () => {
    setSearchInput('');
    update({ search: '', typeName: '', flagName: '', mmsi: '', incomplete: false });
  };
  const types = facetOptions(facets.data?.types, state.typeName);
  const flags = facetOptions(facets.data?.flags, state.flagName);
  const total = list.data?.meta.total;
  const facetLabel = (facet: RegistryFacetDto) =>
    facet.count > 0 ? `${facet.name} (${formatNumber(facet.count, i18n.language)})` : facet.name;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t('common:nav.sections.fleet')}
        title={t('registryPage.title')}
        description={t('registryPage.description')}
        icon={BookOpen}
      >
        <VesselsNav />
      </PageHeader>

      <DataTable
        ariaLabel={t('registryPage.tableLabel')}
        columns={columns}
        data={list.data?.data}
        loading={list.isPending}
        error={localizeProblem(list.error, copies)}
        onRetry={() => void list.refetch()}
        getRowId={(entry) => entry.id}
        onRowClick={(entry) =>
          void navigate(`/vessels/registry/${entry.id}`, {
            state: { back: `${location.pathname}${location.search}` },
          })
        }
        rowActionLabel={() => t('registryPage.rowAction')}
        sorting={sorting}
        onSortingChange={onSortingChange}
        manualSorting
        enableColumnVisibility={wide}
        columnVisibility={wide ? visibility : MOBILE_HIDDEN}
        onColumnVisibilityChange={setVisibility}
        emptyState={
          filtered ? (
            <EmptyState
              icon={Search}
              size="sm"
              title={t('registryPage.noMatch')}
              description={t('registryPage.noMatchDescription')}
              action={
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  <X /> {t('list.resetFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={BookOpen}
              size="sm"
              title={t('registryPage.empty')}
              description={t('registryPage.emptyDescription')}
            />
          )
        }
        pagination={{
          mode: 'page',
          page: list.data?.meta.page ?? state.page,
          pageSize: list.data?.meta.pageSize ?? state.pageSize,
          total: total ?? 0,
          onPageChange: (page) => update({ page }),
          onPageSizeChange: (pageSize) => update({ pageSize }),
        }}
        toolbar={
          <>
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={t('registryPage.searchPlaceholder')}
                aria-label={t('registryPage.searchLabel')}
                className="pl-8"
                maxLength={100}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="registry-type-filter" className="sr-only">
                {t('registryPage.filters.type')}
              </Label>
              <Select
                value={state.typeName || ALL}
                onValueChange={(value) => update({ typeName: value === ALL ? '' : value })}
              >
                <SelectTrigger id="registry-type-filter" className="w-48" size="sm">
                  <SelectValue placeholder={t('registryPage.filters.type')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t('registryPage.filters.allTypes')}</SelectItem>
                  {types.map((facet) => (
                    <SelectItem key={facet.name} value={facet.name}>
                      {facetLabel(facet)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Label htmlFor="registry-flag-filter" className="sr-only">
                {t('registryPage.filters.flag')}
              </Label>
              <Select
                value={state.flagName || ALL}
                onValueChange={(value) => update({ flagName: value === ALL ? '' : value })}
              >
                <SelectTrigger id="registry-flag-filter" className="w-44" size="sm">
                  <SelectValue placeholder={t('registryPage.filters.flag')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t('registryPage.filters.allFlags')}</SelectItem>
                  {flags.map((facet) => (
                    <SelectItem key={facet.name} value={facet.name}>
                      {facetLabel(facet)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Label htmlFor="registry-mmsi-filter" className="sr-only">
                {t('registryPage.filters.mmsi')}
              </Label>
              <Select
                value={state.mmsi || ALL}
                onValueChange={(value) =>
                  update({ mmsi: value === ALL ? '' : (value as MmsiFilter) })
                }
              >
                <SelectTrigger id="registry-mmsi-filter" className="w-40" size="sm">
                  <SelectValue placeholder={t('registryPage.filters.mmsi')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t('registryPage.filters.mmsiAny')}</SelectItem>
                  <SelectItem value="with">{t('registryPage.filters.mmsiWith')}</SelectItem>
                  <SelectItem value="without">{t('registryPage.filters.mmsiWithout')}</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2 rounded-md border px-2.5 py-1">
                <Switch
                  id="registry-incomplete-filter"
                  checked={state.incomplete}
                  onCheckedChange={(checked) => update({ incomplete: checked })}
                />
                <Label htmlFor="registry-incomplete-filter" className="text-sm font-normal">
                  {t('registryPage.filters.incomplete')}
                </Label>
              </div>
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X /> {t('list.resetFilters')}
              </Button>
            )}
          </>
        }
      />
      {total !== undefined && (
        <p className="-mt-3 text-xs text-muted-foreground" role="status">
          {t(filtered ? 'registryPage.totalFiltered' : 'registryPage.total', {
            count: total,
            total: formatNumber(total, i18n.language),
          })}
        </p>
      )}
    </div>
  );
}
