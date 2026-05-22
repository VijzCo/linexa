'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  doc,
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/shared/loaders';
import { StyleEditor } from '@/components/styles/style-editor';
import { fmtNumber, fmtCurrency, cn } from '@/lib/utils';
import type { Style, OperationBulletin } from '@/types';
import {
  Pencil,
  ArrowLeft,
  ClipboardList,
  Plus,
  ChevronRight,
  FileText,
} from 'lucide-react';

export default function StyleDetailPage({
  params,
}: {
  params: Promise<{ styleId: string }>;
}) {
  const { styleId } = use(params);
  const router = useRouter();
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('styles.write');
  const canWriteOb = hasPermission('ob.write');

  const [style, setStyle] = useState<Style | null>(null);
  const [bulletins, setBulletins] = useState<OperationBulletin[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    const unsub = onSnapshot(
      doc(firestore(), COLLECTIONS.styles(tenant.id), styleId),
      (snap) => {
        if (!snap.exists()) {
          toast.error('Style not found');
          router.replace('/styles');
          return;
        }
        setStyle({ id: snap.id, ...snap.data() } as Style);
        setLoading(false);
      },
      (err) => {
        console.error('[style detail] read failed', err);
        toast.error('Failed to load style');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant, styleId, router]);

  // Load OBs linked to this style
  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
      where('styleId', '==', styleId),
      orderBy('version', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBulletins(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as OperationBulletin))
        );
      },
      (err) => {
        // If index missing, fall back silently — the page still works
        console.warn('[style detail] OB query failed', err);
      }
    );
    return () => unsub();
  }, [tenant, styleId]);

  if (loading || !style) {
    return <PageLoader message="Loading style…" />;
  }

  const handleNewOb = () => {
    router.push(`/operation-bulletin?mode=new&styleId=${styleId}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" onClick={() => router.push('/styles')}>
            <ArrowLeft className="h-3.5 w-3.5" /> All styles
          </Button>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="font-display text-3xl font-bold tracking-tight">
              {style.styleNumber}
            </h1>
            <StatusBadge status={style.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{style.description}</p>
        </div>
        {canWrite && (
          <Button onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        )}
      </div>

      {/* Overview */}
      <div className="grid gap-4 md:grid-cols-4">
        <InfoCard label="Buyer" value={style.buyerName ?? '—'} />
        <InfoCard label="Season" value={style.season ?? '—'} />
        <InfoCard label="Category" value={prettyCategory(style.category)} />
        <InfoCard label="Order Qty" value={fmtNumber(style.orderQty, 0)} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <InfoCard
          label="Target SMV"
          value={style.targetSmv ? `${fmtNumber(style.targetSmv, 3)} min` : '—'}
          accent={!!style.targetSmv}
        />
        <InfoCard
          label="FOB price"
          value={style.fobPrice ? fmtCurrency(style.fobPrice, tenant?.currency ?? 'USD') : '—'}
        />
        <InfoCard
          label="Target CM"
          value={style.targetCm ? fmtCurrency(style.targetCm, tenant?.currency ?? 'USD') : '—'}
        />
      </div>

      {/* Calculated SMV vs target */}
      {style.calculatedSmv != null && style.targetSmv != null && (
        <Card>
          <CardContent className="p-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Target SMV
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {fmtNumber(style.targetSmv, 3)}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Calculated SMV
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {fmtNumber(style.calculatedSmv, 3)}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Variance
                </div>
                <div
                  className={cn(
                    'mt-1 font-display text-2xl font-bold tabular-nums',
                    style.calculatedSmv > style.targetSmv
                      ? 'text-destructive'
                      : 'text-green-600'
                  )}
                >
                  {((style.calculatedSmv / style.targetSmv - 1) * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Linked Operation Bulletins */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Operation Bulletins</CardTitle>
          {canWriteOb && (
            <Button size="sm" onClick={handleNewOb}>
              <Plus className="h-3.5 w-3.5" /> New bulletin
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {bulletins.length === 0 ? (
            <div className="grid place-items-center gap-2 p-8 text-center">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-accent/10 text-accent">
                <FileText className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium">No bulletins yet</p>
              <p className="text-xs text-muted-foreground">
                Create the first Operation Bulletin for this style.
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {bulletins.map((ob) => {
                const data = ob as unknown as {
                  id: string;
                  version?: number;
                  status: string;
                  totals?: { operationCount?: number; totalSmv?: number };
                  updatedAt?: { toDate?: () => Date };
                };
                const updated = data.updatedAt?.toDate?.();
                return (
                  <button
                    key={data.id}
                    onClick={() => router.push(`/operation-bulletin?obId=${data.id}`)}
                    className="flex w-full items-center gap-4 p-4 text-left hover:bg-muted/30"
                  >
                    <div className="grid h-9 w-9 place-items-center rounded bg-accent/10 text-accent">
                      <ClipboardList className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        Version {data.version ?? 1}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {data.totals?.operationCount ?? 0} operations ·{' '}
                        {fmtNumber(data.totals?.totalSmv ?? 0, 3)} SMV
                        {updated && ` · updated ${updated.toLocaleDateString()}`}
                      </div>
                    </div>
                    <ObStatusBadge status={data.status} />
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <StyleEditor style={style} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}

function InfoCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-md border bg-card p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-1 font-display text-lg font-semibold tabular-nums',
          accent && 'text-accent'
        )}
      >
        {value}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: Style['status'] }) {
  const styles: Record<Style['status'], string> = {
    draft: 'bg-muted text-muted-foreground',
    in_development: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
    approved: 'bg-green-500/15 text-green-700 dark:text-green-400',
    in_production: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    completed: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  };
  const labels: Record<Style['status'], string> = {
    draft: 'Draft',
    in_development: 'In Development',
    approved: 'Approved',
    in_production: 'In Production',
    completed: 'Completed',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-xs font-medium uppercase tracking-wider',
        styles[status]
      )}
    >
      {labels[status]}
    </span>
  );
}

function ObStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-muted text-muted-foreground',
    pending_approval: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    approved: 'bg-green-500/15 text-green-700 dark:text-green-400',
    archived: 'bg-muted text-muted-foreground',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider',
        styles[status] ?? styles.draft
      )}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

function prettyCategory(cat: string): string {
  const map: Record<string, string> = {
    tshirt: 'T-shirt',
    polo: 'Polo',
    shirt: 'Shirt',
    blouse: 'Blouse',
    trouser: 'Trouser',
    jeans: 'Jeans',
    shorts: 'Shorts',
    dress: 'Dress',
    skirt: 'Skirt',
    jacket: 'Jacket',
    underwear: 'Underwear',
    activewear: 'Activewear',
    other: 'Other',
  };
  return map[cat] ?? cat;
}
