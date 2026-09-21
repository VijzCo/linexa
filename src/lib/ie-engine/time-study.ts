/**
 * Production Time Study — statistical functions over cycle observations.
 *
 * Used to compute:
 *   - Mean cycle time
 *   - Standard deviation, coefficient of variation
 *   - Observed SMV (raw, no rating/allowance applied)
 *   - Efficiency vs target SMV
 *   - Auto outlier detection (>2σ from mean)
 *
 * Designed to gracefully handle empty observation lists and degenerate
 * single-observation cases.
 */

import type {
  ProductionObservation,
  ProductionSessionSummary,
} from '@/types/production';

/**
 * Compute statistics over a list of observations.
 * Returns null if there are no valid (non-excluded) observations.
 */
export function summarizeObservations(
  observations: ProductionObservation[],
  targetSmvMinutes: number
): ProductionSessionSummary | null {
  const valid = observations.filter((o) => !o.excluded);
  if (valid.length === 0) return null;

  const times = valid.map((o) => o.cycleTimeSeconds);
  const meanSeconds = mean(times);
  const variance = valid.length > 1 ? populationVariance(times, meanSeconds) : 0;
  const stdDevSeconds = Math.sqrt(variance);
  const cv = meanSeconds > 0 ? stdDevSeconds / meanSeconds : 0;
  const observedSmvMinutes = meanSeconds / 60;
  const efficiency =
    observedSmvMinutes > 0 ? targetSmvMinutes / observedSmvMinutes : 0;
  const variancePct =
    targetSmvMinutes > 0
      ? ((observedSmvMinutes - targetSmvMinutes) / targetSmvMinutes) * 100
      : 0;

  return {
    observationCount: observations.length,
    validObservationCount: valid.length,
    meanSeconds: round(meanSeconds, 3),
    stdDevSeconds: round(stdDevSeconds, 3),
    coefficientOfVariation: round(cv, 4),
    observedSmvMinutes: round(observedSmvMinutes, 4),
    efficiency: round(efficiency, 4),
    variancePct: round(variancePct, 2),
  };
}

/**
 * Auto-flag observations that are more than `threshold` standard deviations
 * from the mean. Returns a Set of observation IDs that should be excluded.
 *
 * Default threshold = 2σ (covers ~95% of normal distribution).
 * Only flags if there are 5+ observations to have a meaningful baseline.
 */
export function autoFlagOutliers(
  observations: ProductionObservation[],
  threshold = 2
): Set<string> {
  const flagged = new Set<string>();
  if (observations.length < 5) return flagged;

  const times = observations.map((o) => o.cycleTimeSeconds);
  const m = mean(times);
  const sd = Math.sqrt(populationVariance(times, m));
  if (sd === 0) return flagged;

  for (const obs of observations) {
    const z = Math.abs(obs.cycleTimeSeconds - m) / sd;
    if (z > threshold) flagged.add(obs.id);
  }
  return flagged;
}

/**
 * Yamazumi-friendly view: group observations by operation and return
 * cycle time per operation. Caller is responsible for matching takt time.
 */
export interface YamazumiBar {
  operationId: string;
  operationDescription: string;
  /** Mean observed cycle time in seconds (excluding outliers) */
  cycleSeconds: number;
  /** Target SMV from the OB, in seconds for comparison */
  targetSeconds: number;
  /** Number of observations contributing */
  observationCount: number;
  /** Has the session been completed? Otherwise the value is provisional. */
  isComplete: boolean;
}

// ============================================================================
// HELPERS
// ============================================================================

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function populationVariance(values: number[], m: number): number {
  if (values.length === 0) return 0;
  const sumSq = values.reduce((acc, v) => acc + (v - m) ** 2, 0);
  return sumSq / values.length;
}

function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
