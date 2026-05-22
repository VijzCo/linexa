import { NextResponse } from 'next/server';
import { adminAuth, adminFirestore } from '@/lib/firebase/admin';
import { seedTenantLookups } from '@/lib/firebase/seed';

export const runtime = 'nodejs';

/**
 * POST /api/seed/lookups
 *
 * Seeds default seam type + visibility lists for the authenticated user's
 * tenant. Idempotent — safe to call multiple times.
 *
 * The caller's Firebase ID token must be passed in the Authorization header
 * as `Bearer <token>`. We verify it server-side and read tenantId from the
 * custom claims.
 */
export async function POST(req: Request) {
  try {
    const auth = adminAuth();
    const db = adminFirestore();

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return NextResponse.json({ error: 'Missing auth token' }, { status: 401 });
    }

    const decoded = await auth.verifyIdToken(token);
    const tenantId = decoded.tenantId as string | undefined;
    if (!tenantId) {
      return NextResponse.json(
        { error: 'No tenantId on token. Sign out and back in to refresh.' },
        { status: 400 }
      );
    }

    const result = await seedTenantLookups(db, tenantId);
    return NextResponse.json(result);
  } catch (err) {
    console.error('[seed/lookups] failed', err);
    const msg = err instanceof Error ? err.message : 'Seeding failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
