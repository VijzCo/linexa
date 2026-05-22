/**
 * Tenant seeding helpers.
 *
 * Run during tenant creation to populate default lookup lists.
 * Each function is idempotent — calling twice is safe (uses set with merge:false
 * on fresh doc refs, but skips if the collection already has entries).
 *
 * NEVER call from client code — uses Admin SDK and bypasses security rules.
 */

import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

interface SeamTypeSeed {
  name: string;
  description: string;
}

const DEFAULT_SEAM_TYPES: SeamTypeSeed[] = [
  { name: 'Straight', description: 'Standard straight-line seam' },
  { name: 'Curve', description: 'Curved seam (e.g. armhole, collar)' },
  { name: 'Topstitch', description: 'Visible decorative or reinforcing stitch on the face' },
  { name: 'Edge-stitch', description: 'Close-to-edge stitching for crisp finish' },
  { name: 'Felled', description: 'Folded and stitched flat — strong, clean both sides' },
  { name: 'Zigzag', description: 'Z-pattern stitch for stretch or decoration' },
  { name: 'Bartack', description: 'Reinforcement at stress points (pocket corners, belt loops)' },
];

const DEFAULT_SEAM_VISIBILITY: SeamTypeSeed[] = [
  { name: 'Visible', description: 'Seam shows on the outer face of the garment' },
  { name: 'Invisible', description: 'Concealed seam — not visible when worn' },
  { name: 'Inside', description: 'Inside the garment, visible only when inverted' },
];

/**
 * Seed seam types and visibility lookup lists for a tenant.
 * Skips if the collections already have docs (preserves user edits).
 */
export async function seedTenantLookups(
  db: Firestore,
  tenantId: string
): Promise<{ seamTypes: number; seamVisibility: number }> {
  const seamRef = db.collection(`tenants/${tenantId}/seamTypes`);
  const visRef = db.collection(`tenants/${tenantId}/seamVisibility`);

  let seamCreated = 0;
  let visCreated = 0;

  // Only seed if empty — preserves any edits a user has made
  const seamSnap = await seamRef.limit(1).get();
  if (seamSnap.empty) {
    const batch = db.batch();
    for (const s of DEFAULT_SEAM_TYPES) {
      batch.set(seamRef.doc(), {
        tenantId,
        ...s,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      seamCreated += 1;
    }
    await batch.commit();
  }

  const visSnap = await visRef.limit(1).get();
  if (visSnap.empty) {
    const batch = db.batch();
    for (const v of DEFAULT_SEAM_VISIBILITY) {
      batch.set(visRef.doc(), {
        tenantId,
        ...v,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      visCreated += 1;
    }
    await batch.commit();
  }

  return { seamTypes: seamCreated, seamVisibility: visCreated };
}
