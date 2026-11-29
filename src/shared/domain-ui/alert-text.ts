import {
  isNavStatus,
  isZoneKind,
  navStatusLabel,
  zoneKindLabel,
} from '@darmawanweb/ais-its-contracts/domain';
import { useTranslation } from 'react-i18next';

import { useAppLanguage } from '@/shared/i18n';
import { formatDateTime, formatNumber } from '@/shared/lib/format';

/** `t` of the `common` namespace (keys built at run time). */
export type Translate = (key: string, options?: Record<string, string>) => string;

/**
 * Localizable alert texts (contracts 0.4: `messageKey` + `messageParams` of the safety and
 * surveillance detectors, next to the English `title` / `message`). The web translates the keys
 * it knows (`common:alertText.<messageKey>.title|message`) and falls back to the English text for
 * older events (no key), keys of newer detectors and texts whose values are incomplete.
 */
export interface AlertTextSource {
  readonly title: string;
  readonly message: string;
  /** `AlertDto.messageKey` / `RealtimeAlert.messageKey` (contracts ≥ 0.4.2). */
  readonly messageKey?: string | null;
  readonly messageParams?: unknown;
  /** Detector data: carries `messageKey` / `messageParams` in pushes of older producers. */
  readonly data?: Readonly<Record<string, unknown>> | null;
}

export interface AlertText {
  readonly title: string;
  readonly message: string;
  /** `false` when the English text of the detector is shown. */
  readonly translated: boolean;
}

/** What `alertText` needs from i18next and the number/date formatters. */
export interface AlertTextTools {
  readonly t: Translate;
  readonly exists: (key: string) => boolean;
  readonly language: 'id' | 'en';
  readonly formatNumber: (value: number, digits: number) => string;
  readonly formatDateTime: (iso: string) => string;
}

type Param = string | number | boolean;

function flatParams(value: unknown): Record<string, Param> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value).filter(([, item]) =>
    ['string', 'number', 'boolean'].includes(typeof item),
  ) as [string, Param][];
  return Object.fromEntries(entries);
}

/** The key and values of an alert: top-level members first, else `data` (older pushes). */
export function alertMessageKey(
  alert: AlertTextSource,
): { key: string; params: Record<string, Param> } | null {
  const key =
    alert.messageKey ?? (typeof alert.data?.messageKey === 'string' ? alert.data.messageKey : null);
  if (!key) return null;
  const params =
    flatParams(alert.messageKey ? alert.messageParams : undefined) ??
    flatParams(alert.data?.messageParams) ??
    {};
  return { key, params };
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Decimal places of a numeric value by the unit suffix of its name (as the English text). */
function digitsOf(name: string, value: number): number {
  if (name.endsWith('Nm')) return 2;
  if (name === 'tcpaMin') return 1;
  return Number.isInteger(value) ? 0 : 1;
}

/** One value in the UI language: vocabulary, navigational statuses, zone kinds, numbers, dates. */
function localizeParam(
  name: string,
  value: Param,
  params: Record<string, Param>,
  tools: AlertTextTools,
): string {
  if (typeof value === 'number') {
    if (/mmsi|navstatus|^streak$|^positions$/i.test(name)) return String(value);
    return tools.formatNumber(value, digitsOf(name, value));
  }
  if (typeof value === 'boolean') return String(value);
  if (name === 'navstatusLabel' && isNavStatus(params.navstatus))
    return navStatusLabel(params.navstatus, tools.language);
  if (name === 'predictedLabel' && isNavStatus(params.predictedNavstatus))
    return navStatusLabel(params.predictedNavstatus, tools.language);
  if (name === 'zoneKind' && isZoneKind(value)) return zoneKindLabel(value, tools.language);
  if (ISO_INSTANT.test(value)) return tools.formatDateTime(value);
  const vocabulary = `alertText.values.${name}.${value}`;
  return tools.exists(vocabulary) ? tools.t(vocabulary) : value;
}

/**
 * Title and message of an alert in the UI language: the detector's key when the app translates
 * it (every value of the sentence present), else the English `title` / `message`.
 *
 * @example alertText(alert, tools) // { title: 'EWS pipa – bahaya: KM Bahari (MMSI 525005223)', … }
 */
export function alertText(alert: AlertTextSource, tools: AlertTextTools): AlertText {
  const english = { title: alert.title, message: alert.message, translated: false };
  const source = alertMessageKey(alert);
  if (!source) return english;
  const base = `alertText.${source.key}`;
  if (!tools.exists(`${base}.title`) || !tools.exists(`${base}.message`)) return english;
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(source.params))
    values[name] = localizeParam(name, value, source.params, tools);
  const title = tools.t(`${base}.title`, values);
  const message = tools.t(`${base}.message`, values);
  // A value the sentence needs is missing (an older or newer producer): keep the English text.
  if (title.includes('{{') || message.includes('{{')) return english;
  return { title, message, translated: true };
}

/** The i18next / formatter tools of `alertText` for the current language. */
export function useAlertTextTools(): AlertTextTools {
  const { t, i18n } = useTranslation('common');
  const language = useAppLanguage();
  return {
    t: (key, options = {}) => t(key, options),
    exists: (key) => i18n.exists(key, { ns: 'common' }),
    language,
    formatNumber: (value, digits) =>
      formatNumber(value, language, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
    formatDateTime: (iso) => formatDateTime(iso, language),
  };
}

/** `alertText` bound to the UI language, for lists and callbacks (toasts). */
export function useAlertTextOf(): (alert: AlertTextSource) => AlertText {
  const tools = useAlertTextTools();
  return (alert) => alertText(alert, tools);
}
