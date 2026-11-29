import { useTranslation } from 'react-i18next';

import { Badge } from '@/shared/ui/badge';
import { Skeleton } from '@/shared/ui/skeleton';

import type { EncounterState } from '../lib/encounters';

/** Aktif / Selesai badge of a collision encounter (state from the safety service). */
export function EncounterStateBadge({ state }: { state: EncounterState }) {
  const { t } = useTranslation('safety');
  if (state === 'loading') return <Skeleton className="h-5 w-14" />;
  if (state === 'active')
    return (
      <Badge variant="danger" className="gap-1">
        <span className="size-1.5 animate-pulse rounded-full bg-danger" aria-hidden />
        {t('collision.table.active')}
      </Badge>
    );
  if (state === 'ended') return <Badge variant="muted">{t('collision.table.ended')}</Badge>;
  return (
    <Badge variant="outline" title={t('collision.table.unknownHint')}>
      {t('collision.table.unknown')}
    </Badge>
  );
}
