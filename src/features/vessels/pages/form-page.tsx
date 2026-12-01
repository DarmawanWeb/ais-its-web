import { ArrowLeft, BookOpen, Lock, Pencil, PlusCircle, Ship } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { useCanAccessOrg } from '@/shared/auth/hooks';
import { EmptyState, ErrorState } from '@/shared/domain-ui/feedback';
import { PageHeader } from '@/shared/domain-ui/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';

import { useReferenceData } from '../api/reference-data';
import { useRegistryEntry } from '../api/registry';
import { useVesselByMmsi } from '../api/vessels';
import { DeleteVesselButton } from '../components/delete-vessel-button';
import { VesselEditor, VesselEditorSkeleton } from '../components/vessel-editor';
import { localizeProblem } from '@/shared/api/problem-copy';
import { fleetProblemCopies } from '../lib/problems';
import { isDetailView, parseMmsiParam } from '../lib/vessel';

function Back({ to, label }: { to: string; label?: string }) {
  const { t } = useTranslation('vessels');
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground">
      <Link to={to}>
        <ArrowLeft /> {label ?? t('detail.back')}
      </Link>
    </Button>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `/vessels/new` (`vessel:write`): a vessel of the active organization. `?registry=<id>`
 * prefills it from a registry entry ("make it a fleet vessel" of the registry tab).
 */
export function VesselCreatePage() {
  const { t } = useTranslation('vessels');
  const reference = useReferenceData();
  const registryParam = useSearchParams()[0].get('registry') ?? '';
  const registryId = UUID.test(registryParam) ? registryParam.toLowerCase() : null;
  const registry = useRegistryEntry(registryId);
  const entry = registry.data;

  let body;
  if (reference.error) {
    body = (
      <ErrorState
        error={localizeProblem(reference.error, fleetProblemCopies(t))}
        onRetry={reference.refetch}
      />
    );
  } else if (reference.isPending || (registryId !== null && registry.isPending)) {
    body = <VesselEditorSkeleton />;
  } else if (entry && entry.fleetVesselMmsi !== null) {
    body = (
      <EmptyState
        icon={Ship}
        title={t('registryPage.promote.alreadyTitle', { name: entry.name })}
        description={t('registryPage.promote.alreadyDescription')}
        action={
          <Button asChild variant="outline" size="sm">
            <Link to={`/vessels/${entry.fleetVesselMmsi}`}>
              <Ship /> {t('registryPage.promote.open')}
            </Link>
          </Button>
        }
      />
    );
  } else {
    body = (
      <>
        {entry && (
          <Alert variant="info" data-testid="registry-prefill">
            <BookOpen aria-hidden />
            <AlertTitle>{t('registryPage.promote.prefilled', { name: entry.name })}</AlertTitle>
            <AlertDescription>
              {entry.mmsi === null
                ? t('registryPage.promote.needMmsi')
                : t('registryPage.promote.checkValues')}
            </AlertDescription>
          </Alert>
        )}
        {registry.error && (
          <Alert variant="warning">
            <AlertTitle>{t('registryPage.promote.loadFailed')}</AlertTitle>
          </Alert>
        )}
        <VesselEditor key={entry?.id ?? 'new'} reference={reference} registryEntry={entry} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {entry ? (
        <Back to={`/vessels/registry/${entry.id}`} label={t('registryPage.promote.back')} />
      ) : (
        <Back to="/vessels" />
      )}
      <PageHeader
        eyebrow={t('list.title')}
        title={t('form.createTitle')}
        description={t('form.createDescription')}
        icon={PlusCircle}
      />
      {body}
    </div>
  );
}

/** `/vessels/:mmsi/edit` (`vessel:write`, own organization only). */
export function VesselEditPage() {
  const { t } = useTranslation('vessels');
  const navigate = useNavigate();
  const mmsi = parseMmsiParam(useParams<{ mmsi: string }>().mmsi);
  const query = useVesselByMmsi(mmsi);
  const reference = useReferenceData();
  const vessel = query.data;
  const detail = isDetailView(vessel) ? vessel : null;
  const canAccess = useCanAccessOrg(detail ? detail.orgId : undefined);
  const back = mmsi ? `/vessels/${mmsi}` : '/vessels';
  const error = query.error ?? reference.error;

  let body;
  if (mmsi === null) {
    body = <EmptyState title={t('detail.invalidMmsi')} description={t('detail.invalidMmsiHint')} />;
  } else if (error) {
    body = (
      <ErrorState
        error={localizeProblem(error, fleetProblemCopies(t))}
        onRetry={() => {
          void query.refetch();
          reference.refetch();
        }}
      />
    );
  } else if (query.isPending || reference.isPending) {
    body = <VesselEditorSkeleton />;
  } else if (!detail || !canAccess) {
    body = (
      <EmptyState
        icon={Lock}
        title={t('form.notOwnTitle')}
        description={t('form.notOwnDescription')}
      />
    );
  } else {
    body = <VesselEditor key={detail.id} vessel={detail} reference={reference} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <Back to={back} />
      <PageHeader
        eyebrow={vessel?.name ?? t('list.title')}
        title={t('form.editTitle')}
        description={t('form.editDescription')}
        icon={Pencil}
        actions={
          detail && canAccess ? (
            <DeleteVesselButton vessel={detail} onDeleted={() => void navigate('/vessels')} />
          ) : undefined
        }
      />
      {body}
    </div>
  );
}
