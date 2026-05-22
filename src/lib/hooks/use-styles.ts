'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { Style } from '@/types';

/**
 * Subscribe to all non-deleted styles in the tenant.
 * For larger tenants (>1000 styles), add factoryId filtering server-side.
 */
export function useStyles() {
  const tenant = useAuthStore((s) => s.tenant);
  const [styles, setStyles] = useState<Style[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.styles(tenant.id)),
      orderBy('updatedAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        // Filter out soft-deleted client-side (no need for composite index)
        const items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Style))
          .filter((s) => !s.deletedAt);
        setStyles(items);
        setLoading(false);
      },
      (err) => {
        console.error('[useStyles] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  return { styles, loading };
}

/**
 * Load a single style by ID.
 */
export async function loadStyle(tenantId: string, styleId: string): Promise<Style | null> {
  const ref = doc(firestore(), COLLECTIONS.styles(tenantId), styleId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as Style;
}

export interface StylePayload {
  factoryId: string;
  styleNumber: string;
  description: string;
  buyerId?: string | null;
  buyerName?: string | null;
  season?: string | null;
  category: Style['category'];
  orderQty: number;
  targetSmv?: number | null;
  fobPrice?: number | null;
  targetCm?: number | null;
  status: Style['status'];
}

/**
 * Create or update a style. Returns the style ID.
 */
export async function saveStyle(
  tenantId: string,
  userId: string,
  styleId: string | null,
  payload: StylePayload
): Promise<string> {
  const collPath = COLLECTIONS.styles(tenantId);

  if (styleId) {
    await updateDoc(doc(firestore(), collPath, styleId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return styleId;
  } else {
    const ref = await addDoc(collection(firestore(), collPath), {
      ...payload,
      tenantId,
      createdBy: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  }
}

/**
 * Soft delete a style (sets deletedAt).
 * Hard delete is disallowed by rules.
 */
export async function softDeleteStyle(tenantId: string, styleId: string): Promise<void> {
  await updateDoc(doc(firestore(), COLLECTIONS.styles(tenantId), styleId), {
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Subscribe to OBs for a specific style.
 */
export function useObsForStyle(styleId: string | null) {
  const tenant = useAuthStore((s) => s.tenant);
  const [obs, setObs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant || !styleId) {
      setObs([]);
      setLoading(false);
      return;
    }
    const q = query(
      collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
      where('styleId', '==', styleId),
      orderBy('version', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setObs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.error('[useObsForStyle] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant, styleId]);

  return { obs, loading };
}
