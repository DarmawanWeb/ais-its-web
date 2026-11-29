import i18n from 'i18next';
import { describe, expect, it } from 'vitest';

import commonEn from '@/shared/i18n/locales/en/common.json';
import commonId from '@/shared/i18n/locales/id/common.json';
import { formatDateTime, formatNumber } from '@/shared/lib/format';

import { alertMessageKey, alertText, type AlertTextTools } from './alert-text';

function toolsFor(language: 'id' | 'en'): AlertTextTools {
  const instance = i18n.createInstance();
  void instance.init({
    lng: language,
    resources: { id: { common: commonId }, en: { common: commonEn } },
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return {
    t: (key, options = {}) => instance.t(key, options),
    exists: (key) => instance.exists(key),
    language,
    formatNumber: (value, digits) =>
      formatNumber(value, language, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
    formatDateTime: (iso) => formatDateTime(iso, language),
  };
}

const EWS = {
  title: 'Pipeline danger: KM Bahari Satu (MMSI 525005223)',
  message:
    'KM Bahari Satu (MMSI 525005223) is predicted at anchor 300 m from pipeline Pipa Natuna (danger below 500 m)',
  messageKey: 'safety.ews.anchored_near_pipeline',
  messageParams: {
    vessel: 'KM Bahari Satu (MMSI 525005223)',
    mmsi: 525005223,
    status: 'danger',
    distanceM: 300,
    thresholdM: 500,
    zoneCode: 'PIPE-1',
    zoneName: 'Pipa Natuna',
  },
};

/** Every raise key of safety and surveillance with the params of their READMEs. */
const RAISES = [
  EWS,
  {
    title: 'high risk of collision: A and B',
    message: 'CPA 0.20 nm in 6.5 min (range 1.40 nm)',
    messageKey: 'safety.collision.risk',
    messageParams: {
      vesselA: 'KM A (MMSI 525000001)',
      mmsiA: 525000001,
      vesselB: 'KM B (MMSI 525000002)',
      mmsiB: 525000002,
      risk: 'high',
      cpaM: 370,
      rangeM: 2593,
      cpaNm: 0.2,
      tcpaMin: 6.5,
      rangeNm: 1.4,
    },
  },
  {
    title: 'Suspected transhipment between 525000001 and 525000002',
    message: 'Vessels stayed together',
    messageKey: 'surveillance.transhipment.suspected',
    messageParams: {
      mmsi: 525000001,
      relatedMmsi: 525000002,
      vesselName: 'KM A',
      relatedVesselName: 'KM B',
      startTime: '2026-11-20T01:00:00.000Z',
      endTime: '2026-11-20T03:30:00.000Z',
      durationMin: 150,
      accuracy: 87.5,
      averagePriority: 2.3,
    },
  },
  {
    title: 'Navigational status anomaly of 525000001',
    message: 'Vessel reports moored',
    messageKey: 'surveillance.anomaly.navstatus_mismatch',
    messageParams: {
      mmsi: 525000001,
      vesselName: 'KM A',
      navstatus: 5,
      navstatusLabel: 'Moored',
      predictedNavstatus: 0,
      predictedLabel: 'Under way using engine',
      streak: 3,
      sogKn: 9.4,
    },
  },
  {
    title: 'AIS gap of 525000001',
    message: 'Vessel stopped reporting',
    messageKey: 'surveillance.dark.ais_gap',
    messageParams: {
      mmsi: 525000001,
      vesselName: 'KM A',
      lastSeenAt: '2026-11-20T01:00:00.000Z',
      lastSogKn: 8.2,
      gapMin: 45,
    },
  },
  {
    title: 'Entered Natuna MPA',
    message: 'Vessel entered Natuna MPA (mpa)',
    messageKey: 'surveillance.geofence.entered',
    messageParams: {
      mmsi: 525000001,
      vesselName: 'KM A',
      zoneName: 'Natuna MPA',
      zoneKind: 'mpa',
      sogKn: 6,
    },
  },
  {
    title: 'Suspected fishing in Laut Natuna',
    message: 'Vessel loitered',
    messageKey: 'surveillance.fishing.loitering',
    messageParams: {
      mmsi: 525000001,
      vesselName: 'KM A',
      zoneName: 'Laut Natuna',
      zoneKind: 'fishing_ground',
      durationMin: 42,
      meanSogKn: 2.1,
      courseChangeRateDegPerMin: 4.2,
      positions: 9,
    },
  },
];

describe('alertText', () => {
  it('translates the EWS raise into Bahasa Indonesia with localized values', () => {
    const text = alertText(EWS, toolsFor('id'));
    expect(text.translated).toBe(true);
    expect(text.title).toBe('EWS pipa – bahaya: KM Bahari Satu (MMSI 525005223)');
    expect(text.message).toBe(
      'KM Bahari Satu (MMSI 525005223) diprediksi berlabuh jangkar 300 m dari pipa Pipa Natuna (bahaya di bawah 500 m)',
    );
    expect(text.message).not.toMatch(/predicted|danger/);
  });

  it('translates every raise key of safety and surveillance in both languages', () => {
    for (const language of ['id', 'en'] as const) {
      for (const alert of RAISES) {
        const text = alertText(alert, toolsFor(language));
        expect(text.translated, `${alert.messageKey} (${language})`).toBe(true);
        expect(text.title + text.message).not.toContain('{{');
      }
    }
    const anomaly = alertText(RAISES[3]!, toolsFor('id'));
    expect(anomaly.message).toContain('"Tertambat"');
    const collision = alertText(RAISES[1]!, toolsFor('id'));
    expect(collision.title).toBe(
      'Risiko tubrukan tinggi: KM A (MMSI 525000001) dan KM B (MMSI 525000002)',
    );
    expect(collision.message).toBe('CPA 0,20 nm dalam 6,5 menit (jarak saat ini 1,40 nm)');
  });

  it('falls back to the English text without a key, for unknown keys and incomplete values', () => {
    const tools = toolsFor('id');
    expect(alertText({ title: 'T', message: 'M' }, tools)).toEqual({
      title: 'T',
      message: 'M',
      translated: false,
    });
    expect(alertText({ ...EWS, messageKey: 'safety.anchor_drag.detected' }, tools).translated).toBe(
      false,
    );
    const { zoneName: _zoneName, ...incomplete } = EWS.messageParams;
    expect(alertText({ ...EWS, messageParams: incomplete }, tools)).toMatchObject({
      title: EWS.title,
      message: EWS.message,
      translated: false,
    });
  });

  it('reads the key from data when the push of an older producer has no top-level key', () => {
    const fromData = {
      title: EWS.title,
      message: EWS.message,
      data: { messageKey: EWS.messageKey, messageParams: EWS.messageParams },
    };
    expect(alertMessageKey(fromData)?.key).toBe('safety.ews.anchored_near_pipeline');
    expect(alertText(fromData, toolsFor('id')).translated).toBe(true);
    expect(alertMessageKey({ ...fromData, messageKey: null, data: {} })).toBeNull();
  });
});
