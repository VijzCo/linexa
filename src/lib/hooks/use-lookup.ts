'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';

export interface LookupItem {
  id: string;
  name: string;
  description?: string;
  active?: boolean;
}

/**
 * Generic CRUD hook for simple lookup collections.
 *
 * Used by: buyers, seamTypes, seamVisibility — anything that's basically
 * `{ id, name, active }` with no other structure.
 *
 * The collection path is a function so it can resolve the tenant ID dynamically.
 */
export function useLookupCollection<T extends LookupItem = LookupItem>(
  collectionPathFn: (tenantId: string) => string
) {
  const tenant = useAuthStore((s) => s.tenant);
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), collectionPathFn(tenant.id)),
      orderBy('name', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as T)));
        setLoading(false);
      },
      (err) => {
        // eslint-disable-next-line no-console
        console.error('[useLookup] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  const create = async (data: Omit<T, 'id'>): Promise<string> => {
    if (!tenant) throw new Error('No tenant');
    const ref = await addDoc(collection(firestore(), collectionPathFn(tenant.id)), {
      tenantId: tenant.id,
      ...data,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  };

  const update = async (id: string, data: Partial<Omit<T, 'id'>>): Promise<void> => {
    if (!tenant) throw new Error('No tenant');
    await updateDoc(doc(firestore(), collectionPathFn(tenant.id), id), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  };

  const remove = async (id: string): Promise<void> => {
    if (!tenant) throw new Error('No tenant');
    await deleteDoc(doc(firestore(), collectionPathFn(tenant.id), id));
  };

  return { items, loading, create, update, remove };
}
