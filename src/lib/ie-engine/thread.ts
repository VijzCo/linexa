/**
 * Thread Consumption Engine — ANECALC-accurate
 *
 * Formula:
 *   multiplier = stitchClass.multiplier(thickness_inches, SPI)
 *   total_metres = (seam_cm / 100) × multiplier × needle_count
 *   per_position = total × share[position]
 *
 * For per-event stitches (bartack, buttonhole), the multiplier returns
 * metres per event and we use eventCount in place of seam length.
 *
 * Verified against multiple ANECALC spreadsheet rows (Light + Medium fabric).
 */

import {
  type StitchClass,
  type ThreadPosition,
  type FabricWeightPreset,
  getStitchClass,
  mmToInches,
  DEFAULT_FABRIC_THICKNESS_MM,
} from '@/lib/data/stitch-classes';
import type {
  OperationThreadSpec,
  ThreadSpool,
  ThreadCalcResult,
  StyleThreadSummary,
} from '@/types/thread';

const POSITIONS: ThreadPosition[] = ['needle', 'bobbin', 'looper', 'cover'];

/** Default factory waste percentage (10% per ANECALC default) */
export const DEFAULT_WASTE_PCT = 0.1;

// ============================================================================
// PER-OPERATION CALCULATION
// ============================================================================

export interface CalculateOperationThreadInput {
  /** Spec to compute (id of operation, stitch class, SPI, seam, needles, shares, thread assignments) */
  spec: Omit<OperationThreadSpec, 'updatedAt'>;
  /** Fabric thickness in millimetres (defaults to medium 1.9mm) */
  fabricThicknessMm?: number;
  /** Spool lookup for cost (spoolId -> spool) */
  spools: Map<string, ThreadSpool>;
}

export function calculateOperationThread(
  input: CalculateOperationThreadInput
): ThreadCalcResult {
  const { spec, spools, fabricThicknessMm = DEFAULT_FABRIC_THICKNESS_MM } = input;
  const stitchClass = getStitchClass(spec.stitchClassIso);
  const warnings: string[] = [];

  if (!stitchClass) {
    return emptyResult(spec.operationId, [
      `Unknown stitch class "${spec.stitchClassIso}"`,
    ]);
  }

  if (spec.seamLengthCm < 0) {
    return emptyResult(spec.operationId, ['Seam length / event count must be non-negative']);
  }
  if (spec.needleCount < 1) {
    return emptyResult(spec.operationId, ['Needle count must be at least 1']);
  }
  if (spec.stitchesPerInch <= 0 && !stitchClass.isPerEvent) {
    return emptyResult(spec.operationId, ['SPI must be positive']);
  }

  // Compute multiplier
  const t = mmToInches(fabricThicknessMm);
  const multiplier = stitchClass.multiplier(t, spec.stitchesPerInch);

  // Total metres
  // For continuous stitches: (seam_cm / 100) × multiplier × needles
  // For per-event stitches:  multiplier × event_count (seamLengthCm holds the event count)
  let totalMetres: number;
  if (stitchClass.isPerEvent) {
    totalMetres = multiplier * spec.seamLengthCm * spec.needleCount;
  } else {
    totalMetres = (spec.seamLengthCm / 100) * multiplier * spec.needleCount;
  }

  // Split by position using shares
  const metersByPosition: Record<ThreadPosition, number> = {
    needle: 0,
    bobbin: 0,
    looper: 0,
    cover: 0,
  };
  const costByPosition: Record<ThreadPosition, number> = {
    needle: 0,
    bobbin: 0,
    looper: 0,
    cover: 0,
  };

  for (const pos of POSITIONS) {
    if (!stitchClass.positionsUsed.includes(pos)) continue;
    const share = spec.shareOverrides?.[pos] ?? stitchClass.defaultShares[pos];
    if (share <= 0) continue;
    const metres = totalMetres * share;
    metersByPosition[pos] = round(metres, 4);

    // Cost
    const spoolId = spec.threadAssignments[pos];
    if (!spoolId) {
      warnings.push(`No ${pos} thread assigned`);
      continue;
    }
    const spool = spools.get(spoolId);
    if (!spool) {
      warnings.push(`Assigned ${pos} spool not found`);
      continue;
    }
    if (spool.coneLengthMeters <= 0) {
      warnings.push(`${pos} spool has invalid cone length`);
      continue;
    }
    const costPerMeter = spool.costPerCone / spool.coneLengthMeters;
    costByPosition[pos] = round(metres * costPerMeter, 4);
  }

  return {
    operationId: spec.operationId,
    metersByPosition,
    totalMeters: round(totalMetres, 4),
    costByPosition,
    totalCost: round(sum(Object.values(costByPosition)), 4),
    warnings,
  };
}

// ============================================================================
// STYLE-LEVEL AGGREGATION
// ============================================================================

export function aggregateStyleThread(
  operationResults: ThreadCalcResult[],
  wastePct: number = DEFAULT_WASTE_PCT
): StyleThreadSummary {
  const metersByPosition: Record<ThreadPosition, number> = {
    needle: 0,
    bobbin: 0,
    looper: 0,
    cover: 0,
  };
  let totalCost = 0;

  for (const r of operationResults) {
    for (const pos of POSITIONS) {
      metersByPosition[pos] += r.metersByPosition[pos];
    }
    totalCost += r.totalCost;
  }

  const totalMeters = sum(Object.values(metersByPosition));
  const wasteMultiplier = 1 + wastePct;

  return {
    totalMeters: round(totalMeters, 4),
    totalCost: round(totalCost, 4),
    metersByPosition: {
      needle: round(metersByPosition.needle, 4),
      bobbin: round(metersByPosition.bobbin, 4),
      looper: round(metersByPosition.looper, 4),
      cover: round(metersByPosition.cover, 4),
    },
    metersWithWaste: round(totalMeters * wasteMultiplier, 4),
    costWithWaste: round(totalCost * wasteMultiplier, 4),
    wastePct,
  };
}

// ============================================================================
// HELPERS
// ============================================================================

function emptyResult(operationId: string, warnings: string[]): ThreadCalcResult {
  return {
    operationId,
    metersByPosition: { needle: 0, bobbin: 0, looper: 0, cover: 0 },
    totalMeters: 0,
    costByPosition: { needle: 0, bobbin: 0, looper: 0, cover: 0 },
    totalCost: 0,
    warnings,
  };
}

function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0);
}

function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

// ============================================================================
// RE-EXPORTS for convenience
// ============================================================================

export {
  getStitchClass,
  STITCH_CLASSES,
  FABRIC_WEIGHT_PRESETS,
  DEFAULT_FABRIC_THICKNESS_MM,
} from '@/lib/data/stitch-classes';
export type {
  StitchClass,
  ThreadPosition,
  FabricWeightPreset,
} from '@/lib/data/stitch-classes';
