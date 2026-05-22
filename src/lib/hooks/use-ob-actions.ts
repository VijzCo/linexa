'use client';

import {
  doc,
  updateDoc,
  getDoc,
  collection,
  getDocs,
  writeBatch,
  serverTimestamp,
  addDoc,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';

/**
 * OB approval workflow — CLIENT-SIDE implementation (no Cloud Functions).
 *
 * SECURITY NOTE: Firestore rules enforce that only users with `ob.approve`
 * can transition status. But because clients can craft any request payload,
 * a determined attacker with `ob.write` could (in theory) read another user's
 * permissions array and confuse the rules engine. For a small trusted team,
 * this is acceptable. Move to Cloud Functions when you have untrusted users
 * or compliance requirements.
 */

interface ApproveContext {
  tenantId: string;
  userId: string;
  userName: string;
}

export async function approveObCallable(tenantId: string, obId: string): Promise<void> {
  await approveObClient({ tenantId, obId });
}

export async function rejectObCallable(
  tenantId: string,
  obId: string,
  reason?: string
): Promise<void> {
  await rejectObClient({ tenantId, obId, reason });
}

export async function createObVersionCallable(
  tenantId: string,
  obId: string
): Promise<{ newObId: string; newVersion: number }> {
  return createObVersionClient({ tenantId, obId });
}

// ============================================================================
// CLIENT IMPLEMENTATIONS
// ============================================================================

interface ApproveInput {
  tenantId: string;
  obId: string;
}

async function approveObClient({ tenantId, obId }: ApproveInput): Promise<void> {
  const db = firestore();
  const obRef = doc(db, COLLECTIONS.operationBulletins(tenantId), obId);
  const obSnap = await getDoc(obRef);
  if (!obSnap.exists()) {
    throw new Error('Operation Bulletin not found');
  }
  const status = (obSnap.data() as { status?: string }).status;
  if (status !== 'pending_approval') {
    throw new Error(
      `Cannot approve an OB in status "${status}". It must be pending_approval.`
    );
  }

  // Get current user info from auth (for the audit log)
  const { firebaseAuth } = await import('@/lib/firebase/client');
  const fbUser = firebaseAuth().currentUser;
  if (!fbUser) throw new Error('Not signed in');

  await updateDoc(obRef, {
    status: 'approved',
    approvedBy: fbUser.uid,
    approvedAt: serverTimestamp(),
    rejectionReason: null,
    updatedAt: serverTimestamp(),
  });

  // Try to write an audit log — non-critical if it fails
  try {
    await addDoc(collection(db, 'activityLogs'), {
      tenantId,
      type: 'ob.approved',
      actorId: fbUser.uid,
      actorName: fbUser.displayName,
      target: {
        kind: 'operationBulletin',
        id: obId,
        styleNumber: (obSnap.data() as { styleNumber?: string }).styleNumber,
      },
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[approveOb] audit log write failed', err);
  }
}

interface RejectInput {
  tenantId: string;
  obId: string;
  reason?: string;
}

async function rejectObClient({ tenantId, obId, reason }: RejectInput): Promise<void> {
  const db = firestore();
  const obRef = doc(db, COLLECTIONS.operationBulletins(tenantId), obId);
  const obSnap = await getDoc(obRef);
  if (!obSnap.exists()) {
    throw new Error('Operation Bulletin not found');
  }
  const status = (obSnap.data() as { status?: string }).status;
  if (status !== 'pending_approval') {
    throw new Error(
      `Cannot reject an OB in status "${status}". It must be pending_approval.`
    );
  }

  const { firebaseAuth } = await import('@/lib/firebase/client');
  const fbUser = firebaseAuth().currentUser;
  if (!fbUser) throw new Error('Not signed in');

  await updateDoc(obRef, {
    status: 'draft',
    rejectedBy: fbUser.uid,
    rejectedAt: serverTimestamp(),
    rejectionReason: reason?.trim() || null,
    updatedAt: serverTimestamp(),
  });

  try {
    await addDoc(collection(db, 'activityLogs'), {
      tenantId,
      type: 'ob.rejected',
      actorId: fbUser.uid,
      actorName: fbUser.displayName,
      target: {
        kind: 'operationBulletin',
        id: obId,
        styleNumber: (obSnap.data() as { styleNumber?: string }).styleNumber,
      },
      reason: reason?.trim() || null,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[rejectOb] audit log write failed', err);
  }
}

interface CreateVersionInput {
  tenantId: string;
  obId: string;
}

async function createObVersionClient({
  tenantId,
  obId,
}: CreateVersionInput): Promise<{ newObId: string; newVersion: number }> {
  const db = firestore();
  const sourceRef = doc(db, COLLECTIONS.operationBulletins(tenantId), obId);
  const sourceSnap = await getDoc(sourceRef);
  if (!sourceSnap.exists()) {
    throw new Error('Source OB not found');
  }
  const sourceData = sourceSnap.data() as {
    status?: string;
    version?: number;
    styleNumber?: string;
    styleDescription?: string;
    styleId?: string;
    totals?: unknown;
  };
  if (sourceData.status !== 'approved') {
    throw new Error('Only approved OBs can be versioned. Edit drafts directly.');
  }

  const { firebaseAuth } = await import('@/lib/firebase/client');
  const fbUser = firebaseAuth().currentUser;
  if (!fbUser) throw new Error('Not signed in');

  const newVersion = (sourceData.version ?? 1) + 1;
  const newObRef = doc(collection(db, COLLECTIONS.operationBulletins(tenantId)));

  // Batched copy: parent doc + all operations
  const batch = writeBatch(db);
  batch.set(newObRef, {
    tenantId,
    styleNumber: sourceData.styleNumber ?? '',
    styleDescription: sourceData.styleDescription ?? '',
    styleId: sourceData.styleId ?? null,
    version: newVersion,
    status: 'draft',
    totals: sourceData.totals ?? {},
    previousVersionId: obId,
    createdBy: fbUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Copy operations subcollection
  const opsCollRef = collection(
    db,
    `${COLLECTIONS.operationBulletins(tenantId)}/${obId}/operations`
  );
  const opsSnap = await getDocs(opsCollRef);
  const newOpsPath = `${COLLECTIONS.operationBulletins(tenantId)}/${newObRef.id}/operations`;
  for (const opDoc of opsSnap.docs) {
    batch.set(doc(db, newOpsPath, opDoc.id), {
      ...opDoc.data(),
      updatedAt: serverTimestamp(),
    });
  }

  // Audit log
  try {
    const logRef = doc(collection(db, 'activityLogs'));
    batch.set(logRef, {
      tenantId,
      type: 'ob.versioned',
      actorId: fbUser.uid,
      actorName: fbUser.displayName,
      target: {
        kind: 'operationBulletin',
        id: newObRef.id,
        styleNumber: sourceData.styleNumber,
      },
      sourceId: obId,
      newVersion,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // continue without log
    console.warn('[createObVersion] audit log queue failed', err);
  }

  await batch.commit();
  return { newObId: newObRef.id, newVersion };
}
