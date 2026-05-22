/**
 * Cloud Functions for SMV Platform
 *
 * Includes:
 *   1. onUserCreate     — sets custom claims when a user doc is created
 *   2. onOperationWrite — recomputes OB totals when operations change
 *   3. stripeWebhook    — handles Stripe subscription lifecycle events
 *
 * Deploy with: `firebase deploy --only functions`
 */

import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import Stripe from 'stripe';

initializeApp();
const db = getFirestore();
const auth = getAuth();

// Run everything in the same region — keep latency low
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

// =============================================================================
// 1. Set custom claims on user create
// =============================================================================

export const onUserCreate = onDocumentCreated('users/{userId}', async (event) => {
  const data = event.data?.data();
  const userId = event.params.userId;
  if (!data) return;

  try {
    await auth.setCustomUserClaims(userId, {
      tenantId: data.tenantId,
      role: data.role,
    });
    console.log(`[onUserCreate] claims set for ${userId} (tenant: ${data.tenantId}, role: ${data.role})`);
  } catch (err) {
    console.error('[onUserCreate] failed to set claims', err);
  }
});

// =============================================================================
// 2. Recompute Operation Bulletin totals when operations change
// =============================================================================

interface OperationDoc {
  styleId: string;
  smv: number;
  section: string;
  machineType: string;
  isHelper: boolean;
}

export const onOperationWrite = onDocumentWritten(
  'tenants/{tenantId}/operations/{operationId}',
  async (event) => {
    const tenantId = event.params.tenantId as string;
    const before = event.data?.before.data() as OperationDoc | undefined;
    const after = event.data?.after.data() as OperationDoc | undefined;

    const styleId = after?.styleId || before?.styleId;
    if (!styleId) return;

    // Re-query all operations for this style
    const snap = await db
      .collection(`tenants/${tenantId}/operations`)
      .where('styleId', '==', styleId)
      .get();

    const ops = snap.docs.map((d) => d.data() as OperationDoc);

    const totals = {
      operationCount: ops.length,
      totalSmv: round(ops.reduce((sum, op) => sum + (op.smv || 0), 0), 4),
      smvBySection: {
        cutting: 0,
        preparation: 0,
        sewing: 0,
        assembly: 0,
        finishing: 0,
        packing: 0,
      } as Record<string, number>,
      smvByMachine: {} as Record<string, number>,
      uniqueMachineCount: 0,
      helperCount: 0,
      machinistCount: 0,
    };

    for (const op of ops) {
      if (op.section in totals.smvBySection) {
        totals.smvBySection[op.section] = round(
          (totals.smvBySection[op.section] || 0) + op.smv,
          4
        );
      }
      totals.smvByMachine[op.machineType] = round(
        (totals.smvByMachine[op.machineType] || 0) + op.smv,
        4
      );
      if (op.isHelper) totals.helperCount += 1;
      else totals.machinistCount += 1;
    }
    totals.uniqueMachineCount = Object.keys(totals.smvByMachine).filter(
      (m) => m !== 'MANUAL' && (totals.smvByMachine[m] || 0) > 0
    ).length;

    // Update the style's calculated SMV
    await db.doc(`tenants/${tenantId}/styles/${styleId}`).update({
      calculatedSmv: totals.totalSmv,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Update/create the operation bulletin
    const obQuery = await db
      .collection(`tenants/${tenantId}/operationBulletins`)
      .where('styleId', '==', styleId)
      .limit(1)
      .get();

    if (obQuery.empty) {
      await db.collection(`tenants/${tenantId}/operationBulletins`).add({
        styleId,
        version: 1,
        status: 'draft',
        totals,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await obQuery.docs[0]!.ref.update({
        totals,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    console.log(`[onOperationWrite] OB recomputed for style ${styleId}`);
  }
);

// =============================================================================
// 3. Stripe webhook handler
// =============================================================================

const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY;
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;

export const stripeWebhook = onRequest({ cors: false }, async (req, res) => {
  if (!STRIPE_SECRET || !STRIPE_WEBHOOK_SECRET) {
    res.status(500).send('Stripe not configured');
    return;
  }
  const stripe = new Stripe(STRIPE_SECRET);

  let event: Stripe.Event;
  try {
    const sig = req.headers['stripe-signature'] as string;
    event = stripe.webhooks.constructEvent(req.rawBody, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('[stripeWebhook] invalid signature', err);
    res.status(400).send('Invalid signature');
    return;
  }

  try {
    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription;
        const tenantId = sub.metadata?.tenantId;
        if (!tenantId) break;
        await db.doc(`tenants/${tenantId}`).update({
          'subscription.status': sub.status,
          'subscription.stripeSubscriptionId': sub.id,
          'subscription.currentPeriodEnd': new Date((sub as any).current_period_end * 1000),
          updatedAt: FieldValue.serverTimestamp(),
        });
        console.log(`[stripeWebhook] updated subscription for tenant ${tenantId}`);
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const tenantId = sub.metadata?.tenantId;
        if (!tenantId) break;
        await db.doc(`tenants/${tenantId}`).update({
          'subscription.status': 'canceled',
          'subscription.plan': 'free',
          updatedAt: FieldValue.serverTimestamp(),
        });
        break;
      }
      default:
        // Other events ignored
        break;
    }
    res.json({ received: true });
  } catch (err) {
    console.error('[stripeWebhook] handler error', err);
    res.status(500).send('Webhook handler error');
  }
});

// =============================================================================
// 4. OB approval workflow — callable functions
// =============================================================================

interface ApproveObInput {
  tenantId: string;
  obId: string;
}

interface RejectObInput {
  tenantId: string;
  obId: string;
  reason?: string;
}

/**
 * Approve an Operation Bulletin. Server-side enforcement of:
 *   - User is in the same tenant as the OB
 *   - User has `ob.approve` permission
 *   - OB is currently `pending_approval` (can't approve a draft directly)
 *
 * On success:
 *   - Sets status to 'approved'
 *   - Records approvedBy + approvedAt
 *   - Writes an activity log entry for the audit trail
 */
export const approveOb = onCall<ApproveObInput>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Must be signed in');

  const { tenantId, obId } = req.data;
  if (!tenantId || !obId) {
    throw new HttpsError('invalid-argument', 'tenantId and obId are required');
  }

  // Load user doc to check permissions (don't trust claims alone — they can be stale)
  const userSnap = await db.doc(`users/${uid}`).get();
  const userData = userSnap.data();
  if (!userData) {
    throw new HttpsError('not-found', 'User profile not found');
  }
  if (userData.tenantId !== tenantId) {
    throw new HttpsError('permission-denied', 'Cross-tenant access forbidden');
  }
  if (userData.status !== 'active') {
    throw new HttpsError('permission-denied', 'Your account is not active');
  }
  const permissions: string[] = userData.permissions ?? [];
  if (!permissions.includes('ob.approve')) {
    throw new HttpsError('permission-denied', 'You do not have ob.approve permission');
  }

  // Load OB
  const obRef = db.doc(`tenants/${tenantId}/operationBulletins/${obId}`);
  const obSnap = await obRef.get();
  if (!obSnap.exists) {
    throw new HttpsError('not-found', 'Operation Bulletin not found');
  }
  const obData = obSnap.data();
  if (obData?.status !== 'pending_approval') {
    throw new HttpsError(
      'failed-precondition',
      `Cannot approve an OB in status "${obData?.status}". It must be pending_approval.`
    );
  }

  // Atomic approval write + audit log
  const batch = db.batch();
  batch.update(obRef, {
    status: 'approved',
    approvedBy: uid,
    approvedAt: FieldValue.serverTimestamp(),
    rejectionReason: FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const logRef = db.collection('activityLogs').doc();
  batch.set(logRef, {
    tenantId,
    type: 'ob.approved',
    actorId: uid,
    actorName: userData.displayName,
    target: { kind: 'operationBulletin', id: obId, styleNumber: obData?.styleNumber },
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
  console.log(`[approveOb] OB ${obId} approved by ${uid}`);
  return { ok: true };
});

/**
 * Reject an OB and return it to draft so the IE Officer can revise it.
 * Optionally records a rejection reason that the editor will display.
 */
export const rejectOb = onCall<RejectObInput>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Must be signed in');

  const { tenantId, obId, reason } = req.data;
  if (!tenantId || !obId) {
    throw new HttpsError('invalid-argument', 'tenantId and obId are required');
  }

  const userSnap = await db.doc(`users/${uid}`).get();
  const userData = userSnap.data();
  if (!userData) throw new HttpsError('not-found', 'User profile not found');
  if (userData.tenantId !== tenantId) {
    throw new HttpsError('permission-denied', 'Cross-tenant access forbidden');
  }
  if (userData.status !== 'active') {
    throw new HttpsError('permission-denied', 'Your account is not active');
  }
  const permissions: string[] = userData.permissions ?? [];
  if (!permissions.includes('ob.approve')) {
    throw new HttpsError('permission-denied', 'You do not have ob.approve permission');
  }

  const obRef = db.doc(`tenants/${tenantId}/operationBulletins/${obId}`);
  const obSnap = await obRef.get();
  if (!obSnap.exists) throw new HttpsError('not-found', 'Operation Bulletin not found');
  const obData = obSnap.data();
  if (obData?.status !== 'pending_approval') {
    throw new HttpsError(
      'failed-precondition',
      `Cannot reject an OB in status "${obData?.status}". It must be pending_approval.`
    );
  }

  const batch = db.batch();
  batch.update(obRef, {
    status: 'draft',
    rejectedBy: uid,
    rejectedAt: FieldValue.serverTimestamp(),
    rejectionReason: reason?.trim() || null,
    updatedAt: FieldValue.serverTimestamp(),
  });

  const logRef = db.collection('activityLogs').doc();
  batch.set(logRef, {
    tenantId,
    type: 'ob.rejected',
    actorId: uid,
    actorName: userData.displayName,
    target: { kind: 'operationBulletin', id: obId, styleNumber: obData?.styleNumber },
    reason: reason?.trim() || null,
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
  console.log(`[rejectOb] OB ${obId} rejected by ${uid}`);
  return { ok: true };
});

/**
 * Create a new version of an approved OB so it can be edited.
 *
 * Copies the approved OB into a new doc with version+1 and status='draft'.
 * The original approved OB stays as the historical record.
 */
interface CreateObVersionInput {
  tenantId: string;
  obId: string;
}

export const createObVersion = onCall<CreateObVersionInput>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Must be signed in');

  const { tenantId, obId } = req.data;
  if (!tenantId || !obId) {
    throw new HttpsError('invalid-argument', 'tenantId and obId are required');
  }

  const userSnap = await db.doc(`users/${uid}`).get();
  const userData = userSnap.data();
  if (!userData || userData.tenantId !== tenantId) {
    throw new HttpsError('permission-denied', 'Cross-tenant access forbidden');
  }
  if (userData.status !== 'active') {
    throw new HttpsError('permission-denied', 'Your account is not active');
  }
  const permissions: string[] = userData.permissions ?? [];
  if (!permissions.includes('ob.write')) {
    throw new HttpsError('permission-denied', 'You do not have ob.write permission');
  }

  const sourceRef = db.doc(`tenants/${tenantId}/operationBulletins/${obId}`);
  const sourceSnap = await sourceRef.get();
  if (!sourceSnap.exists) throw new HttpsError('not-found', 'Source OB not found');
  const sourceData = sourceSnap.data()!;

  if (sourceData.status !== 'approved') {
    throw new HttpsError(
      'failed-precondition',
      'Only approved OBs can be versioned. Edit drafts directly.'
    );
  }

  // Create the new OB doc as a draft
  const newObRef = db.collection(`tenants/${tenantId}/operationBulletins`).doc();
  const newVersion = (sourceData.version ?? 1) + 1;

  const batch = db.batch();
  batch.set(newObRef, {
    tenantId,
    styleNumber: sourceData.styleNumber,
    styleDescription: sourceData.styleDescription,
    styleId: sourceData.styleId ?? null,
    version: newVersion,
    status: 'draft',
    totals: sourceData.totals ?? {},
    previousVersionId: obId,
    createdBy: uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  // Copy operations subcollection
  const opsSnap = await sourceRef.collection('operations').get();
  for (const opDoc of opsSnap.docs) {
    batch.set(newObRef.collection('operations').doc(opDoc.id), {
      ...opDoc.data(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // Audit log
  const logRef = db.collection('activityLogs').doc();
  batch.set(logRef, {
    tenantId,
    type: 'ob.versioned',
    actorId: uid,
    actorName: userData.displayName,
    target: {
      kind: 'operationBulletin',
      id: newObRef.id,
      styleNumber: sourceData.styleNumber,
    },
    sourceId: obId,
    newVersion,
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();
  console.log(`[createObVersion] v${newVersion} created from ${obId} as ${newObRef.id}`);
  return { ok: true, newObId: newObRef.id, newVersion };
});

// =============================================================================
// Utilities
// =============================================================================

function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}
