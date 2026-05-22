'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { Buyer } from '@/types';

/**
 * Live-subscribe to the tenant's buyer list.
 * Returns sorted alphabetically.
 */
export function useBuyers() {
  const tenant = useAuthStore((s) => s.tenant);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.buyers(tenant.id)),
      orderBy('name', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBuyers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Buyer)));
        setLoading(false);
      },
      (err) => {
        console.error('[useBuyers] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  return { buyers, loading };
}

/**
 * Create a new buyer in the tenant's collection.
 * Returns the new buyer ID.
 */
export async function createBuyer(tenantId: string, name: string): Promise<string> {
  const trimmed = name.trim();
  if (trimmed.length < 1) {
    throw new Error('Buyer name is required');
  }
  const ref = await addDoc(collection(firestore(), COLLECTIONS.buyers(tenantId)), {
    tenantId,
    name: trimmed,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}
