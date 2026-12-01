import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { problemSummary } from '@/shared/api/problem-copy';
import { ConfirmDialog } from '@/shared/domain-ui/confirm-dialog';
import { toast } from '@/shared/ui/sonner';

import {
  type RegistryEntryDto,
  useRegistryCache,
  useRemoveRegistryPhoto,
  useUploadRegistryPhoto,
} from '../api/registry';
import { photoProblemCopies } from '../lib/problems';
import { PhotoDropzone } from './photo-dropzone';
import { VesselPhoto } from './vessel-photo';

/**
 * Photo of a registry entry: upload, replace and delete with `reference:write`
 * (`POST`/`DELETE /registry/entries/:id/photo`, the vessel photo's limits), else read only.
 */
export function RegistryPhotoCard({
  entry,
  canEdit,
}: {
  entry: RegistryEntryDto;
  canEdit: boolean;
}) {
  const { t } = useTranslation('vessels');
  const copies = useMemo(() => photoProblemCopies(t), [t]);
  const upload = useUploadRegistryPhoto();
  const remove = useRemoveRegistryPhoto();
  const putInCache = useRegistryCache();
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const alt = t('detail.photoAlt', { name: entry.name });

  if (!canEdit) return <VesselPhoto url={entry.photoUrl} name={alt} size="hero" />;

  const onSelect = async (file: File) => {
    try {
      putInCache(await upload.mutateAsync({ id: entry.id, data: { file } }));
      toast.success(t('photo.uploaded'));
    } catch (error) {
      toast.error(t('photo.uploadFailed'), { description: problemSummary(error, copies) });
    }
  };

  return (
    <>
      <PhotoDropzone
        name={alt}
        previewUrl={entry.photoUrl}
        busy={upload.isPending || remove.isPending}
        onSelect={(file) => void onSelect(file)}
        onRemove={() => setConfirmRemoval(true)}
      />
      <ConfirmDialog
        destructive
        open={confirmRemoval}
        onOpenChange={setConfirmRemoval}
        title={t('photo.removeTitle')}
        description={t('photo.removeDescription')}
        confirmLabel={t('photo.remove')}
        onConfirm={async () => {
          try {
            putInCache(await remove.mutateAsync({ id: entry.id }));
            toast.success(t('photo.removed'));
          } catch (error) {
            toast.error(t('photo.removeFailed'), { description: problemSummary(error, copies) });
          }
        }}
      />
    </>
  );
}
