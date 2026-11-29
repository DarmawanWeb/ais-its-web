/**
 * Cost–benefit figures of the SEEMP responses. The emission service computes the CO2 avoided
 * and the cost per tonne itself (`co2AvoidedTon`, `costPerTonneUsd`, emission 0.2); the helpers
 * below only fill in what older saved scenarios lack. CO2 scales with the attained CII for a
 * fixed distance and capacity, so the CO2 avoided per year is the baseline CO2 times the
 * relative CII reduction.
 */

/** Relative reduction of the attained CII in percent (positive = less CO2). */
export function reductionPercent(before: number, after: number): number | null {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) return null;
  return (1 - after / before) * 100;
}

/** USD per year for each percent of CII reduction. */
export function costPerPercent(costUsdPerYear: number, percent: number | null): number | null {
  if (percent === null || percent <= 0 || !Number.isFinite(costUsdPerYear)) return null;
  return costUsdPerYear / percent;
}

/** Tonnes of CO2 avoided per year for a baseline year's CO2 and a reduction in percent. */
export function co2Avoided(
  baselineCo2Ton: number | null | undefined,
  percent: number | null,
): number | null {
  if (baselineCo2Ton === null || baselineCo2Ton === undefined || percent === null) return null;
  if (!Number.isFinite(baselineCo2Ton) || baselineCo2Ton <= 0) return null;
  return (baselineCo2Ton * percent) / 100;
}

/** Abatement cost: USD per tonne of CO2 avoided. */
export function costPerTonne(costUsdPerYear: number, avoidedTon: number | null): number | null {
  if (avoidedTon === null || avoidedTon <= 0 || !Number.isFinite(costUsdPerYear)) return null;
  return costUsdPerYear / avoidedTon;
}

/** CO2 of a fuel mix: (ME + AE) × C_F, t. */
export function co2OfFuel(meTon: number, aeTon: number, conversionFactor: number): number {
  return (meTon + aeTon) * conversionFactor;
}

/** The cost–benefit fields of a simulation (all set) or a saved scenario's snapshot (0.2: set). */
export interface Co2Inputs {
  reductionPercent: number;
  costUsdPerYear: number;
  baselineCo2Ton?: number | null;
  co2AvoidedTon?: number | null;
  costPerTonneUsd?: number | null;
}

/**
 * CO2 avoided per year (t) and cost per tonne avoided (USD) as the service reported them; for a
 * snapshot without them, derived from its baseline CO2 when it has one, else `null` (unknown).
 * A `costPerTonneUsd` of `null` from the service means nothing is avoided.
 */
export function co2Figures(result: Co2Inputs): {
  avoided: number | null;
  perTonne: number | null;
} {
  const avoided =
    typeof result.co2AvoidedTon === 'number'
      ? result.co2AvoidedTon
      : co2Avoided(result.baselineCo2Ton, result.reductionPercent);
  const perTonne =
    result.costPerTonneUsd !== undefined && typeof result.co2AvoidedTon === 'number'
      ? result.costPerTonneUsd
      : costPerTonne(result.costUsdPerYear, avoided);
  return { avoided, perTonne };
}
