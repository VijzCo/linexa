'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { OperationBulletin } from '@/types';

/**
 * Persistence layer for Operation Bulletins.
 *
 * Path layout:
 *   tenants/{tenantId}/operationBulletins/{obId}                      — the OB doc
 *   tenants/{tenantId}/operationBulletins/{obId}/operations/{opId}    — operations subcollection
 *
 * The OB doc holds metadata + denormalized totals. Operations are in a
 * subcollection so we can read/write them without touching the parent
 * doc's denormalized totals on every operation edit. Totals get
 * recomputed in a batch when the OB is saved.
 */

export interface OBOperation {
  id: string;
  sequence: number;
  description: string;
  section: string;
  machineType: string;
  smv: number;
  isHelper: boolean;
  libraryOperationId?: string | null;
  seamTypeId?: string | null;
  seamVisibilityId?: string | null;
}

export interface OBPayload {
  styleNumber: string;
  styleDescription: string;
  styleId?: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'archived';
  version: number;
  totals: {
    operationCount: number;
    totalSmv: number;
    smvBySection: Record<string, number>;
    smvByMachine: Record<string, number>;
    helperCount: number;
    machinistCount: number;
    uniqueMachineCount: number;
  };
  operations: OBOperation[];
}

// ============================================================================
// LIST HOOK — used by /operation-bulletin landing page
// ============================================================================

export function useObList() {
  const tenant = useAuthStore((s) => s.tenant);
  const [bulletins, setBulletins] = useState<OperationBulletin[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
      orderBy('updatedAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBulletins(snap.docs.map((d) => ({ id: d.id, ...d.data() } as OperationBulletin)));
        setLoading(false);
      },
      (err) => {
        console.error('[useObList] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  return { bulletins, loading };
}

// ============================================================================
// SAVE — write OB + operations atomically, increment library usage counts
// ============================================================================

interface SaveResult {
  obId: string;
}

export async function saveOperationBulletin(
  tenantId: string,
  userId: string,
  obId: string | null, // null = new OB, generate id
  payload: OBPayload
): Promise<SaveResult> {
  const db = firestore();
  const collPath = COLLECTIONS.operationBulletins(tenantId);

  const obRef = obId ? doc(db, collPath, obId) : doc(collection(db, collPath));
  const finalObId = obRef.id;

  const batch = writeBatch(db);

  // Detect new doc — for `createdAt`
  const existing = obId ? (await getDoc(obRef)).exists() : false;

  // Build the OB doc payload — only include createdBy/createdAt on first write
  const obDocData: Record<string, unknown> = {
    tenantId,
    styleNumber: payload.styleNumber,
    styleDescription: payload.styleDescription,
    styleId: payload.styleId ?? null,
    version: payload.version,
    status: payload.status,
    totals: payload.totals,
    updatedAt: serverTimestamp(),
  };
  if (!existing) {
    obDocData.createdBy = userId;
    obDocData.createdAt = serverTimestamp();
  }

  // Write the OB doc
  batch.set(obRef, obDocData, { merge: true });

  // Write each operation as a subcollection doc.
  const opsCollPath = `${collPath}/${finalObId}/operations`;
  for (const op of payload.operations) {
    const opRef = doc(db, opsCollPath, op.id);
    batch.set(opRef, {
      ...op,
      libraryOperationId: op.libraryOperationId ?? null,
      seamTypeId: op.seamTypeId ?? null,
      seamVisibilityId: op.seamVisibilityId ?? null,
      updatedAt: serverTimestamp(),
    });
  }

  // Prune orphaned operations: any op doc in the subcollection that isn't
  // in the new payload should be deleted (user removed it).
  if (existing) {
    const { getDocs, collection: coll } = await import('firebase/firestore');
    const existingOps = await getDocs(coll(db, opsCollPath));
    const newIds = new Set(payload.operations.map((o) => o.id));
    for (const docSnap of existingOps.docs) {
      if (!newIds.has(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    }
  }

  // Increment useCount on each library operation referenced
  const libraryHits = new Map<string, number>();
  for (const op of payload.operations) {
    if (op.libraryOperationId) {
      libraryHits.set(op.libraryOperationId, (libraryHits.get(op.libraryOperationId) ?? 0) + 1);
    }
  }
  for (const [libOpId, count] of libraryHits.entries()) {
    const libOpRef = doc(db, COLLECTIONS.libraryOperations(tenantId), libOpId);
    batch.update(libOpRef, {
      useCount: increment(count),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  return { obId: finalObId };
}

// ============================================================================
// LOAD — fetch an OB + its operations
// ============================================================================

export async function loadOperationBulletin(
  tenantId: string,
  obId: string
): Promise<{ ob: OperationBulletin; operations: OBOperation[] } | null> {
  const db = firestore();
  const obRef = doc(db, COLLECTIONS.operationBulletins(tenantId), obId);
  const obSnap = await getDoc(obRef);
  if (!obSnap.exists()) return null;

  const ob = { id: obSnap.id, ...obSnap.data() } as OperationBulletin;

  // Load operations subcollection — small enough to fetch all
  const opsSnap = await onSnapshotOnce(`${COLLECTIONS.operationBulletins(tenantId)}/${obId}/operations`);
  const operations = opsSnap.sort((a, b) => a.sequence - b.sequence);

  return { ob, operations };
}

/** Helper to get a one-time snapshot of a collection without persistence */
async function onSnapshotOnce(path: string): Promise<OBOperation[]> {
  const db = firestore();
  const { getDocs, collection: coll, query: q, orderBy: ord } = await import('firebase/firestore');
  const snap = await getDocs(q(coll(db, path), ord('sequence', 'asc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as OBOperation));
}
