import type { TFunction } from 'i18next';
import { z } from 'zod';

import type { RegistryEntryDto, UpdateRegistryEntryDto } from '../api/registry';
import { IMO_PATTERN } from './vessel-form';

/** Values of the "complete the data" form of a registry entry ('' / null = unknown). */
export interface RegistryFormValues {
  name: string;
  imo: string;
  mmsi: number | null;
  built: number | null;
  flag: string;
  flagName: string;
  type: string;
  typeName: string;
  gt: number | null;
  dwt: number | null;
  loa: number | null;
  beam: number | null;
  draught: number | null;
  class: string;
  classCode: string;
}

export type RegistryFormField = keyof RegistryFormValues;

export const REGISTRY_FORM_FIELDS = [
  'name',
  'imo',
  'mmsi',
  'built',
  'flag',
  'flagName',
  'type',
  'typeName',
  'gt',
  'dwt',
  'loa',
  'beam',
  'draught',
  'class',
  'classCode',
] as const satisfies readonly RegistryFormField[];

const TEXT_FIELDS = ['flagName', 'type', 'typeName', 'class', 'classCode'] as const;
const NUMBER_FIELDS = ['mmsi', 'built', 'gt', 'dwt', 'loa', 'beam', 'draught'] as const;

const imoDigits = (value: string | null | undefined) =>
  (value ?? '').trim().replace(/^IMO\s*/i, '');

export function registryFormDefaults(entry: RegistryEntryDto): RegistryFormValues {
  return {
    name: entry.name,
    imo: imoDigits(entry.imo),
    mmsi: entry.mmsi,
    built: entry.built,
    flag: entry.flag ?? '',
    flagName: entry.flagName ?? '',
    type: entry.type ?? '',
    typeName: entry.typeName ?? '',
    gt: entry.gt,
    dwt: entry.dwt,
    loa: entry.loaM,
    beam: entry.beamM,
    draught: entry.draughtM,
    class: entry.class ?? '',
    classCode: entry.classCode ?? '',
  };
}

/** IMO number check digit: the weighted sum (7…2) of the first six digits, last digit. */
export function imoCheckDigitValid(digits: string): boolean {
  if (!/^\d{7}$/.test(digits)) return false;
  let sum = 0;
  for (let index = 0; index < 6; index += 1) sum += Number(digits[index]) * (7 - index);
  return sum % 10 === Number(digits[6]);
}

/**
 * zod schema of the form (the service's limits, messages of the `vessels` namespace). Values
 * left as the registry had them are not re-validated, so legacy data never blocks an edit of
 * another field.
 */
export function createRegistryFormSchema(t: TFunction, original: RegistryFormValues) {
  const text = (max: number) =>
    z
      .string()
      .trim()
      .max(max, { message: t('form.errors.maxLength', { max }) });
  const number = (
    field: (typeof NUMBER_FIELDS)[number],
    { min, max, integer = false }: { min: number; max: number; integer?: boolean },
  ) =>
    z
      .number()
      .nullable()
      .superRefine((value, ctx) => {
        if (value === null || value === original[field]) return;
        const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
        if (!Number.isFinite(value)) issue(t('form.errors.number'));
        else if (integer && !Number.isInteger(value)) issue(t('form.errors.integer'));
        else if (value < min || value > max) issue(t('form.errors.range', { min, max }));
      });
  return z.object({
    name: text(200).min(1, { message: t('form.errors.required') }),
    imo: z
      .string()
      .trim()
      .superRefine((value, ctx) => {
        const digits = imoDigits(value);
        if (digits === '' || digits === original.imo) return;
        if (!IMO_PATTERN.test(digits))
          ctx.addIssue({ code: 'custom', message: t('form.errors.imo') });
        else if (!imoCheckDigitValid(digits))
          ctx.addIssue({ code: 'custom', message: t('registryPage.edit.imoCheck') });
      }),
    mmsi: number('mmsi', { min: 100_000_000, max: 999_999_999, integer: true }),
    built: number('built', { min: 1800, max: 2200, integer: true }),
    flag: text(8),
    flagName: text(120),
    type: text(120),
    typeName: text(120),
    gt: number('gt', { min: 0, max: 1_000_000 }),
    dwt: number('dwt', { min: 0, max: 1_000_000 }),
    loa: number('loa', { min: 0, max: 600 }),
    beam: number('beam', { min: 0, max: 100 }),
    draught: number('draught', { min: 0, max: 50 }),
    class: text(120),
    classCode: text(64),
  });
}

/**
 * The PATCH body of the changed fields only (`null` clears a field; IMO numbers without the
 * "IMO" prefix, flag codes upper case). Empty when nothing changed.
 */
export function toRegistryPatch(
  values: RegistryFormValues,
  entry: RegistryEntryDto,
): UpdateRegistryEntryDto {
  const original = registryFormDefaults(entry);
  const patch: UpdateRegistryEntryDto = {};
  const name = values.name.trim();
  if (name !== original.name.trim()) patch.name = name;
  const imo = imoDigits(values.imo);
  if (imo !== original.imo) patch.imo = imo || null;
  const flag = values.flag.trim().toUpperCase();
  if (flag !== original.flag.trim().toUpperCase()) patch.flag = flag || null;
  for (const field of TEXT_FIELDS) {
    const value = values[field].trim();
    if (value !== original[field].trim()) patch[field] = value || null;
  }
  for (const field of NUMBER_FIELDS) {
    if (values[field] !== original[field]) patch[field] = values[field];
  }
  return patch;
}
