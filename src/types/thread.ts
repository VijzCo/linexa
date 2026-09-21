import type { Timestamp } from 'firebase/firestore';
import type { ThreadPosition } from '@/lib/data/stitch-classes';

/**
 * A thread spool master record — managed in Settings → Thread Spools.
 */
export interface ThreadSpool {
  id: string;
  tenantId: string;
  brand: string;
  size: string;
  color: string;
  coneLengthMeters: number;
  costPerCone: number;
  reference?: string;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Thread allocation for ONE operation within an Operation Bulletin.
 * Stored as a subcollection on the operationBulletins doc:
 *   tenants/{tenantId}/operationBulletins/{obId}/threadSpecs/{operationId}
 *
 * Note: `stitchClassIso` is the INTERNAL ID of the stitch variant (e.g.
 * "504-125" for 504 1/8"), NOT just the ISO code. This lets us distinguish
 * sub-variants of the same ISO code.
 */
export interface OperationThreadSpec {
  /** Matches the operation ID in the OB */
  operationId: string;
  /** Internal stitch class ID (e.g. "301", "504-125") */
  stitchClassIso: string;
  /** Stitches per inch — the canonical input per ANECALC */
  stitchesPerInch: number;
  /** Stitches per cm (kept as legacy field for backward compatibility) */
  stitchesPerCm?: number;
  /**
   * Seam length in cm for continuous stitches.
   * For per-event stitches (bartack, buttonhole, button), this is the
   * EVENT COUNT (number of bartacks / buttonholes / buttons per garment).
   */
  seamLengthCm: number;
  /** Number of needles (or applicable count) */
  needleCount: number;
  /** Thread spool ID assigned per position. Missing positions = unused. */
  threadAssignments: Partial<Record<ThreadPosition, string>>;
  /** Optional per-position share override */
  shareOverrides?: Partial<Record<ThreadPosition, number>>;
  updatedAt: Timestamp;
}

/**
 * Per-operation calculation result (transient, not stored).
 */
export interface ThreadCalcResult {
  operationId: string;
  metersByPosition: Record<ThreadPosition, number>;
  totalMeters: number;
  costByPosition: Record<ThreadPosition, number>;
  totalCost: number;
  warnings: string[];
}

/**
 * Roll-up across all operations in a style.
 */
export interface StyleThreadSummary {
  totalMeters: number;
  totalCost: number;
  metersByPosition: Record<ThreadPosition, number>;
  metersWithWaste: number;
  costWithWaste: number;
  wastePct: number;
}
