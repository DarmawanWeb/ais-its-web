import { zodResolver } from '@hookform/resolvers/zod';
import { ExternalLink, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { type ApiProblem, toApiProblem } from '@/shared/api/problem';
import { applyFieldErrors, localizeProblem } from '@/shared/api/problem-copy';
import { ErrorState } from '@/shared/domain-ui/feedback';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Form } from '@/shared/ui/form';
import { toast } from '@/shared/ui/sonner';

import {
  type RegistryEntryDto,
  type RegistryFacetsDto,
  useRegistryCache,
  useUpdateRegistryEntry,
} from '../api/registry';
import { fleetProblemCopies } from '../lib/problems';
import { conflictField, conflictingEntryId, missingFieldsOf } from '../lib/registry-browse';
import {
  createRegistryFormSchema,
  REGISTRY_FORM_FIELDS,
  type RegistryFormField,
  type RegistryFormValues,
  registryFormDefaults,
  toRegistryPatch,
} from '../lib/registry-form';
import { NumberField, TextField } from './form-fields';

type TextExtra = Omit<Parameters<typeof TextField<RegistryFormValues>>[0], 'name' | 'label'>;
type NumberExtra = Omit<Parameters<typeof NumberField<RegistryFormValues>>[0], 'name' | 'label'>;

interface Conflict {
  field: 'mmsi' | 'imo' | null;
  otherId: string | null;
}

/**
 * "Complete the data" form of a registry entry (`PATCH /registry/entries/:id`,
 * `reference:write`): only the changed fields are sent, an emptied field is cleared; the
 * fields the entry lacks are highlighted. A 409 (MMSI or IMO number of another entry) names
 * and links that entry.
 */
export function RegistryEditForm({
  entry,
  facets,
  onDone,
}: {
  entry: RegistryEntryDto;
  facets: RegistryFacetsDto | undefined;
  onDone: () => void;
}) {
  const { t } = useTranslation('vessels');
  const copies = useMemo(() => fleetProblemCopies(t), [t]);
  const defaults = useMemo(() => registryFormDefaults(entry), [entry]);
  const schema = useMemo(() => createRegistryFormSchema(t, defaults), [t, defaults]);
  const form = useForm<RegistryFormValues>({
    resolver: zodResolver(schema) as unknown as Resolver<RegistryFormValues>,
    defaultValues: defaults,
    mode: 'onTouched',
  });
  const update = useUpdateRegistryEntry();
  const putInCache = useRegistryCache();
  const [submitError, setSubmitError] = useState<ApiProblem | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const missing = new Set<string>(missingFieldsOf(entry));

  const onSubmit = async (values: RegistryFormValues) => {
    setSubmitError(null);
    setConflict(null);
    const patch = toRegistryPatch(values, entry);
    if (Object.keys(patch).length === 0) {
      toast.info(t('registryPage.edit.unchanged'));
      onDone();
      return;
    }
    try {
      const saved = await update.mutateAsync({ id: entry.id, data: patch });
      putInCache(saved);
      toast.success(t('registryPage.edit.saved', { name: saved.name }));
      onDone();
    } catch (error) {
      const problem = toApiProblem(error);
      if (problem.status === 409) {
        const field =
          conflictField(problem) ??
          (patch.mmsi !== undefined ? 'mmsi' : patch.imo !== undefined ? 'imo' : null);
        if (field) {
          form.setError(field, {
            type: 'server',
            message: t(`registryPage.edit.conflict.${field}`),
          });
          form.setFocus(field);
        }
        setConflict({ field, otherId: conflictingEntryId(problem, entry.id) });
        return;
      }
      applyFieldErrors(t, problem, form.setError, REGISTRY_FORM_FIELDS);
      setSubmitError(localizeProblem(problem, copies) ?? problem);
    }
  };

  /** Highlight and hint of a field the registry lacks. */
  const lack = (field: RegistryFormField) =>
    missing.has(field)
      ? {
          className: 'rounded-lg bg-warning/8 p-2 ring-1 ring-warning/40',
          description: (
            <span className="font-medium text-warning">{t('registryPage.edit.missingHint')}</span>
          ),
        }
      : {};
  const text = (field: RegistryFormField, extra: TextExtra = {}) => (
    <TextField<RegistryFormValues>
      name={field}
      label={t(`registryPage.fields.${field}`)}
      {...lack(field)}
      {...extra}
    />
  );
  const number = (field: RegistryFormField, extra: NumberExtra = {}) => (
    <NumberField<RegistryFormValues>
      name={field}
      label={t(`registryPage.fields.${field}`)}
      {...lack(field)}
      {...extra}
    />
  );

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
        aria-label={t('registryPage.edit.label', { name: entry.name })}
        className="flex flex-col gap-5 rounded-xl border bg-surface p-5 shadow-xs"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold tracking-tight">{t('registryPage.edit.title')}</h2>
          <p className="text-sm text-muted-foreground">
            {missing.size > 0
              ? t('registryPage.edit.descriptionMissing', { count: missing.size })
              : t('registryPage.edit.description')}
          </p>
        </div>

        {conflict && (
          <Alert variant="destructive" data-testid="registry-conflict">
            <AlertTitle>
              {conflict.field === 'imo'
                ? t('registryPage.edit.conflict.imo')
                : t('registryPage.edit.conflict.mmsi')}
            </AlertTitle>
            <AlertDescription>
              <p>{t('registryPage.edit.conflict.detail')}</p>
              {conflict.otherId && (
                <Link
                  to={`/vessels/registry/${conflict.otherId}`}
                  className="mt-1 inline-flex items-center gap-1 font-medium underline underline-offset-4"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  {t('registryPage.edit.conflict.open')}
                </Link>
              )}
            </AlertDescription>
          </Alert>
        )}
        {submitError && (
          <div className="rounded-xl border border-danger/40 bg-danger/5">
            <ErrorState error={submitError} size="sm" />
          </div>
        )}

        <fieldset className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <legend className="mb-3 text-sm font-semibold">
            {t('registryPage.edit.sections.identity')}
          </legend>
          {text('name', { maxLength: 200, className: 'sm:col-span-2 xl:col-span-1' })}
          {text('imo', { mono: true, maxLength: 11 })}
          {number('mmsi', { step: '1' })}
          {number('built', { step: '1' })}
          {text('flag', { mono: true, maxLength: 8, autoCapitalize: 'characters' })}
          {text('flagName', { maxLength: 120, list: 'registry-flag-names' })}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <legend className="mb-3 text-sm font-semibold">
            {t('registryPage.edit.sections.type')}
          </legend>
          {text('typeName', { maxLength: 120, list: 'registry-type-names' })}
          {text('type', { mono: true, maxLength: 120 })}
          {text('class', { maxLength: 120 })}
          {text('classCode', { mono: true, maxLength: 64 })}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5">
          <legend className="mb-3 text-sm font-semibold">
            {t('registryPage.edit.sections.dimensions')}
          </legend>
          {number('gt')}
          {number('dwt', { unit: 't' })}
          {number('loa', { unit: 'm' })}
          {number('beam', { unit: 'm' })}
          {number('draught', { unit: 'm' })}
        </fieldset>

        <datalist id="registry-type-names">
          {(facets?.types ?? []).map((facet) => (
            <option key={facet.name} value={facet.name} />
          ))}
        </datalist>
        <datalist id="registry-flag-names">
          {(facets?.flags ?? []).map((facet) => (
            <option key={facet.name} value={facet.name} />
          ))}
        </datalist>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
          <Button type="button" variant="ghost" onClick={onDone} disabled={update.isPending}>
            <X /> {t('registryPage.edit.cancel')}
          </Button>
          <Button type="submit" disabled={update.isPending} data-testid="registry-save">
            <Save /> {t('registryPage.edit.save')}
          </Button>
        </div>
      </form>
    </Form>
  );
}
