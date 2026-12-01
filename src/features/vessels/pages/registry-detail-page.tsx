import { ArrowLeft, BookOpen, CircleAlert, Pencil, Ship, ShipWheel } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';

import { localizeProblem } from '@/shared/api/problem-copy';
import { Can } from '@/shared/auth/guards';
import { usePermission } from '@/shared/auth/hooks';
import { EmptyState, ErrorState } from '@/shared/domain-ui/feedback';
import { type KeyValueItem, KeyValueList } from '@/shared/domain-ui/key-value-list';
import { PageHeader } from '@/shared/domain-ui/page-header';
import { Section } from '@/shared/domain-ui/section';
import { MmsiText } from '@/shared/domain-ui/values';
import { formatDateTime, formatNumber } from '@/shared/lib/format';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

import {
  type RegistryEntryDto,
  type RegistryMissingField,
  useRegistryEntry,
  useRegistryFacets,
} from '../api/registry';
import {
  CompletenessBadge,
  RegistryFlagText,
  RegistryTypeText,
} from '../components/registry-cells';
import { RegistryEditForm } from '../components/registry-edit-form';
import { RegistryPhotoCard } from '../components/registry-photo-card';
import { fleetProblemCopies } from '../lib/problems';
import { missingFieldsOf } from '../lib/registry-browse';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function BackLink() {
  const { t } = useTranslation('vessels');
  const state: unknown = useLocation().state;
  const back =
    state && typeof state === 'object' && 'back' in state && typeof state.back === 'string'
      ? state.back
      : '/vessels/registry';
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground">
      <Link to={back.startsWith('/vessels/registry') ? back : '/vessels/registry'}>
        <ArrowLeft /> {t('registryPage.back')}
      </Link>
    </Button>
  );
}

/** "Make it a fleet vessel" (`vessel:write`), or the link to the fleet vessel it already is. */
function FleetAction({ entry }: { entry: RegistryEntryDto }) {
  const { t } = useTranslation('vessels');
  if (entry.fleetVesselMmsi !== null) {
    return (
      <Button asChild variant="outline">
        <Link to={`/vessels/${entry.fleetVesselMmsi}`}>
          <Ship /> {t('registryPage.promote.open')}
        </Link>
      </Button>
    );
  }
  return (
    <Can permission="vessel:write">
      <Button asChild>
        <Link to={`/vessels/new?registry=${entry.id}`}>
          <ShipWheel /> {t('registryPage.promote.action')}
        </Link>
      </Button>
    </Can>
  );
}

/** `/vessels/registry/:id` (`vessel:read`): particulars, photo, completing the data. */
export function RegistryDetailPage() {
  const { t, i18n } = useTranslation('vessels');
  const rawId = useParams<{ id: string }>().id ?? '';
  const id = UUID.test(rawId) ? rawId.toLowerCase() : null;
  const query = useRegistryEntry(id);
  const facets = useRegistryFacets();
  const canEdit = usePermission('reference:write');
  const [editing, setEditing] = useState(false);
  const entry = query.data;

  if (id === null || query.error || query.isPending || !entry) {
    let body: ReactNode;
    if (id === null) {
      body = (
        <EmptyState
          icon={BookOpen}
          title={t('registryPage.invalidId')}
          description={t('registryPage.invalidIdHint')}
        />
      );
    } else if (query.error) {
      body = (
        <ErrorState
          error={localizeProblem(query.error, fleetProblemCopies(t))}
          onRetry={() => void query.refetch()}
        />
      );
    } else {
      body = (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-busy>
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-52 rounded-xl" />
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <h1 className="sr-only">{t('registryPage.detailTitle')}</h1>
        {body}
      </div>
    );
  }

  const missing = missingFieldsOf(entry);
  const lacking = new Set<RegistryMissingField>(missing);
  const n = (value: number | null, digits = 0) =>
    formatNumber(value, i18n.language, { maximumFractionDigits: digits });
  const value = (field: RegistryMissingField | null, content: ReactNode): ReactNode =>
    field && lacking.has(field) ? (
      <span className="inline-flex items-center gap-1 font-medium text-warning">
        <CircleAlert className="size-3.5" aria-hidden /> {t('registryPage.missingValue')}
      </span>
    ) : (
      content
    );
  const items: KeyValueItem[] = [
    { key: 'imo', label: t('registryPage.fields.imo'), value: value('imo', entry.imo), mono: true },
    {
      key: 'mmsi',
      label: t('registryPage.fields.mmsi'),
      value: value('mmsi', <MmsiText mmsi={entry.mmsi} copyable />),
    },
    {
      key: 'type',
      label: t('registryPage.fields.typeName'),
      value: value('typeName', <RegistryTypeText entry={entry} />),
    },
    {
      key: 'typeCode',
      label: t('registryPage.fields.type'),
      value: entry.type ?? '—',
      mono: true,
    },
    {
      key: 'flag',
      label: t('registryPage.fields.flagName'),
      value: value('flagName', <RegistryFlagText entry={entry} showName />),
    },
    { key: 'built', label: t('registryPage.fields.built'), value: value('built', entry.built) },
    { key: 'gt', label: t('registryPage.fields.gt'), value: value('gt', n(entry.gt)), mono: true },
    {
      key: 'dwt',
      label: t('registryPage.fields.dwt'),
      value: value('dwt', `${n(entry.dwt)} t`),
      mono: true,
    },
    {
      key: 'loa',
      label: t('registryPage.fields.loa'),
      value: value('loa', `${n(entry.loaM, 1)} m`),
      mono: true,
    },
    {
      key: 'beam',
      label: t('registryPage.fields.beam'),
      value: value('beam', `${n(entry.beamM, 1)} m`),
      mono: true,
    },
    {
      key: 'draught',
      label: t('registryPage.fields.draught'),
      value: entry.draughtM === null ? '—' : `${n(entry.draughtM, 1)} m`,
      mono: true,
    },
    {
      key: 'class',
      label: t('registryPage.fields.class'),
      value:
        [entry.class, entry.classCode ? `(${entry.classCode})` : null].filter(Boolean).join(' ') ||
        '—',
    },
  ];
  const subtitle = [
    entry.imo ? `IMO ${entry.imo.replace(/^IMO\s*/i, '')}` : null,
    entry.mmsi !== null ? `MMSI ${entry.mmsi}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <PageHeader
        eyebrow={t('registryPage.title')}
        title={entry.name}
        description={subtitle || t('registryPage.noIdentifiers')}
        icon={BookOpen}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && !editing && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil /> {t('registryPage.edit.open')}
              </Button>
            )}
            <FleetAction entry={entry} />
          </div>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          {missing.length > 0 && !editing && (
            <Alert variant="warning" data-testid="registry-missing">
              <CircleAlert aria-hidden />
              <AlertTitle>{t('registryPage.missingTitle', { count: missing.length })}</AlertTitle>
              <AlertDescription>
                <p>
                  {missing.map((field) => t(`registryPage.fields.${field}`)).join(', ')}.{' '}
                  {canEdit ? t('registryPage.missingHintEdit') : t('registryPage.missingHint')}
                </p>
              </AlertDescription>
            </Alert>
          )}
          {editing ? (
            <RegistryEditForm
              key={entry.updatedAt}
              entry={entry}
              facets={facets.data}
              onDone={() => setEditing(false)}
            />
          ) : (
            <Section title={t('registryPage.particulars')}>
              <KeyValueList items={items} columns={2} />
            </Section>
          )}
        </div>
        <div className="grid content-start gap-6">
          <Section title={t('photo.title')}>
            <RegistryPhotoCard entry={entry} canEdit={canEdit} />
          </Section>
          <Section title={t('registryPage.status')}>
            <div className="flex flex-col gap-3 text-sm">
              <CompletenessBadge entry={entry} />
              {entry.fleetVesselMmsi !== null ? (
                <p>
                  {t('registryPage.inFleetDescription')}{' '}
                  <Link
                    to={`/vessels/${entry.fleetVesselMmsi}`}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    MMSI {entry.fleetVesselMmsi}
                  </Link>
                </p>
              ) : (
                <p className="text-muted-foreground">{t('registryPage.notInFleet')}</p>
              )}
              {entry.editedAt && (
                <p className="text-muted-foreground">
                  {t('registryPage.editedAt', {
                    at: formatDateTime(entry.editedAt, i18n.language),
                    fields: entry.editedFields
                      .map((field) => t(`registryPage.fields.${field}`, { defaultValue: field }))
                      .join(', '),
                  })}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t('registryPage.updatedAt', {
                  at: formatDateTime(entry.updatedAt, i18n.language),
                })}
              </p>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
