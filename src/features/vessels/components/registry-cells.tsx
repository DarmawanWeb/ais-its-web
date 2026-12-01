import { CircleAlert, CircleCheck, Ship } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ShipSwatch } from '@/shared/map/legend';
import { cn } from '@/shared/lib/utils';
import { rgbaToCss, VESSEL_TYPE_COLORS } from '@/shared/theme/tokens';
import { Badge } from '@/shared/ui/badge';

import type { RegistryEntryDto } from '../api/registry';
import { missingFieldsOf, registryTypeGroup } from '../lib/registry-browse';
import { FlagText } from './flag-text';

/** Ship type of a registry entry with the live map's colour of its type group. */
export function RegistryTypeText({
  entry,
  className,
}: {
  entry: Pick<RegistryEntryDto, 'type' | 'typeName'>;
  className?: string;
}) {
  const label = entry.typeName ?? entry.type;
  if (!label) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <ShipSwatch color={rgbaToCss(VESSEL_TYPE_COLORS[registryTypeGroup(entry)])} />
      <span className="truncate">{label}</span>
    </span>
  );
}

/** Flag of a registry entry: the ISO code chip when there is one, else the flag name. */
export function RegistryFlagText({
  entry,
  showName = false,
}: {
  entry: Pick<RegistryEntryDto, 'flag' | 'flagName'>;
  showName?: boolean;
}) {
  const code = entry.flag?.trim().toUpperCase();
  if (code && /^[A-Z]{2}$/.test(code)) return <FlagText code={code} showName={showName} />;
  return entry.flagName ? (
    <span className="truncate">{entry.flagName}</span>
  ) : (
    <span className="text-muted-foreground">—</span>
  );
}

/** "Complete" or "N missing" (the missing particulars in its tooltip). */
export function CompletenessBadge({ entry }: { entry: Pick<RegistryEntryDto, 'missingFields'> }) {
  const { t } = useTranslation('vessels');
  const missing = missingFieldsOf(entry);
  if (missing.length === 0) {
    return (
      <Badge variant="success">
        <CircleCheck aria-hidden /> {t('registryPage.completeness.complete')}
      </Badge>
    );
  }
  const fields = missing.map((field) => t(`registryPage.fields.${field}`)).join(', ');
  return (
    <Badge variant="warning" title={t('registryPage.completeness.missingList', { fields })}>
      <CircleAlert aria-hidden />{' '}
      {t('registryPage.completeness.missing', { count: missing.length })}
      <span className="sr-only">: {fields}</span>
    </Badge>
  );
}

/** Link to the caller's fleet vessel of this ship ("in the fleet"). */
export function InFleetLink({ mmsi }: { mmsi: number }) {
  const { t } = useTranslation('vessels');
  return (
    <Link
      to={`/vessels/${mmsi}`}
      onClick={(event) => event.stopPropagation()}
      className="inline-flex w-fit items-center gap-1 rounded-md border border-primary/30 bg-primary/12 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-primary hover:bg-primary/20 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
    >
      <Ship className="size-3" aria-hidden /> {t('registryPage.inFleet')}
    </Link>
  );
}
