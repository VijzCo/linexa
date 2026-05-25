'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  initializeApp,
  getApp,
  deleteApp,
  getApps,
} from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { ROLE_PERMISSIONS, ROLE_LABELS } from '@/lib/utils/rbac';
import type { AppUser, UserRole } from '@/types';

/**
 * Subscribe to all users in the current tenant.
 */
export function useTenantUsers() {
  const tenant = useAuthStore((s) => s.tenant);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), 'users'),
      where('tenantId', '==', tenant.id),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AppUser)));
        setLoading(false);
      },
      (err) => {
        console.error('[useTenantUsers] read failed', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  return { users, loading };
}

/**
 * Create a user in Firebase Auth + create their Firestore user doc.
 *
 * To avoid signing out the currently-logged-in admin, we initialize a
 * *secondary* Firebase Auth instance, create the user there, sign out
 * of that instance, then delete it. The primary admin session is untouched.
 *
 * This is the only safe way to create users client-side without Cloud Functions.
 */
export interface CreateUserInput {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
  factoryId?: string | null;
}

export async function createTenantUser(
  tenantId: string,
  input: CreateUserInput
): Promise<{ uid: string }> {
  // Build a secondary app instance with a unique name so it doesn't
  // collide with the singleton primary app.
  const secondaryName = `secondary-auth-${Date.now()}`;
  const primaryApp = getApp();
  const secondaryApp = initializeApp(primaryApp.options, secondaryName);

  try {
    const secondaryAuth = getAuth(secondaryApp);
    // Create user in Auth on the secondary instance — primary admin session
    // stays intact.
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      input.email,
      input.password
    );

    // Set display name
    if (input.displayName) {
      await updateProfile(cred.user, { displayName: input.displayName });
    }

    // Now create the Firestore user doc using the PRIMARY firestore connection
    // (which is authenticated as the admin). The doc ID must equal the new user's UID.
    const permissions = ROLE_PERMISSIONS[input.role] ?? [];

    await setDoc(doc(firestore(), 'users', cred.user.uid), {
      tenantId,
      email: input.email,
      displayName: input.displayName,
      role: input.role,
      permissions,
      factoryAccess: input.factoryId ? [input.factoryId] : [],
      status: 'active',
      language: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Sign out of secondary so the new user isn't left signed in there
    await signOut(secondaryAuth);

    return { uid: cred.user.uid };
  } finally {
    // Always clean up the secondary app
    if (getApps().some((a) => a.name === secondaryName)) {
      await deleteApp(secondaryApp);
    }
  }
}

/**
 * Change a user's role. Updates both `role` and `permissions` to keep them in sync.
 *
 * NOTE: Firestore rules currently allow `users` writes only from Cloud Functions
 * (`allow write: if false`). To enable client-side role changes, we either need
 * to relax the rule or accept that this won't work until you upgrade to Blaze.
 *
 * For now, this function exists but will throw a permission error unless rules
 * are relaxed. See `firestore.rules` — change the users `allow write` to allow
 * admins with `users.manage` permission to update other users in the same tenant.
 */
export async function updateUserRole(
  userId: string,
  newRole: UserRole
): Promise<void> {
  const permissions = ROLE_PERMISSIONS[newRole] ?? [];
  await updateDoc(doc(firestore(), 'users', userId), {
    role: newRole,
    permissions,
    updatedAt: serverTimestamp(),
  });
}

export async function setUserStatus(
  userId: string,
  status: 'active' | 'suspended'
): Promise<void> {
  await updateDoc(doc(firestore(), 'users', userId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export { ROLE_LABELS };
