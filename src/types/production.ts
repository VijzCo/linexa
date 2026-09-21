import type { Timestamp } from 'firebase/firestore';

/**
 * A time study session — one OB operation being studied with one or more
 * operator observations. Stored at:
 *   tenants/{tenantId}/productionSessions/{sessionId}
 *
 * Individual cycle observations live in a subcollection:
 *   tenants/{tenantId}/productionSessions/{sessionId}/observations/{obsId}
 */
export interface ProductionSession {
  id: string;
  tenantId: string;
  styleId: string;
  styleNumber: string; // denormalized for fast display
  obId: string;
  operationId: string;
  operationDescription: string; // denormalized
  /** Target SMV from the OB at study time (snapshot) */
  targetSmv: number;
  /** Line / department this study was done on (free text for now) */
  lineRef?: string;
  /** IE Officer who recorded the study */
  supervisorId: string;
  supervisorName: string;
  /** Recording mode used */
  mode: 'manual' | 'stopwatch';
  status: 'in_progress' | 'completed';
  /** Computed when the session is finalized */
  summary?: ProductionSessionSummary;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt?: Timestamp;
}

export interface ProductionSessionSummary {
  observationCount: number;
  validObservationCount: number;
  /** Mean cycle time across valid observations (seconds) */
  meanSeconds: number;
  /** Standard deviation (seconds) */
  stdDevSeconds: number;
  /** Coefficient of variation (stdDev / mean) */
  coefficientOfVariation: number;
  /** Observed SMV = meanSeconds/60 (no rating/allowance applied here) */
  observedSmvMinutes: number;
  /** Observed efficiency vs target = targetSmv / observedSmv */
  efficiency: number;
  /** Variance % between target and observed */
  variancePct: number;
}

/**
 * A single cycle observation. The operator is identified by EPF (employee
 * provident fund number) — a Sri Lankan/South Asian worker ID.
 */
export interface ProductionObservation {
  id: string;
  /** Employee identification — manually entered by the supervisor */
  operatorEpf: string;
  /** Operator's display name (optional) */
  operatorName?: string;
  /** Cycle time in seconds */
  cycleTimeSeconds: number;
  /** Outlier flag — set by supervisor or auto-flagged */
  excluded: boolean;
  /** Reason for exclusion if any */
  excludeReason?: string;
  /** Optional notes */
  notes?: string;
  /** Timestamp when this observation was recorded */
  recordedAt: Timestamp;
}
