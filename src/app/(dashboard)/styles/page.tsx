'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  where,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { InlineLoader } from '@/components/shared/loaders';
import { StyleEditor } from '@/components/styles/style-editor';
import { fmtNumber, fmtCurrency, cn } from '@/lib/utils';
import type { Style, Buyer } from '@/types';
import { Plus, Search, Pencil, ChevronRight } from 'lucide-react';

export default function StylesPage() {
  const router = useRouter();
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('styles.write');

  const [styles, setStyles] = useState<Style[]>([]);
  const [buyers, setBuyers] = useState<Record<string, Buyer>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [buyerFilter, setBuyerFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<Style['status'] | ''>('');
  const [editing, setEditing] = useState<Style | 'new' | null>(null);

  useEffect(() => {
    if (!tenant) return;
    setLoading(true);
    const q = query(
      collection(firestore(), COLLECTIONS.styles(tenant.id)),
      orderBy('updatedAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Style))
          .filter((s) => !s.deletedAt); // soft-deleted styles hidden
        setStyles(list);
        setLoading(false);
      },
      (err) => {
        console.error('[styles] read failed', err);
        toast.error('Failed to load styles');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  // Subscribe to buyers for filter dropdown and name resolution
  useEffect(() => {
    if (!tenant) return;
    const unsub = onSnapshot(collection(firestore(), COLLECTIONS.buyers(tenant.id)), (snap) => {
      const map: Record<string, Buyer> = {};
      snap.docs.forEach((d) => {
        map[d.id] = { id: d.id, ...d.data() } as Buyer;
      });
      setBuyers(map);
    });
    return () => unsub();
  }, [tenant]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return styles.filter((s) => {
      if (buyerFilter && s.buyerId !== buyerFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (!term) return true;
      return (
        s.styleNumber.toLowerCase().includes(term) ||
        s.description.toLowerCase().includes(term) ||
        s.buyerName?.toLowerCase().includes(term)
      );
    });
  }, [styles, search, buyerFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Styles</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Garment style master — link buyers, FOB, target SMV/CM, and track status.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" /> New style
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative max-w-sm flex-1">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search by style number, description, or buyer…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              className="max-w-xs"
              value={buyerFilter}
              onChange={(e) => setBuyerFilter(e.target.value)}
            >
              <option value="">All buyers</option>
              {Object.values(buyers)
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </Select>
            <Select
              className="max-w-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as Style['status'] | '')}
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="in_development">In Development</option>
              <option value="approved">Approved</option>
              <option value="in_production">In Production</option>
              <option value="completed">Completed</option>
            </Select>
            <div className="ml-auto text-xs text-muted-foreground">
              {filtered.length} of {styles.length}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8">
              <InlineLoader message="Loading styles…" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="grid place-items-center gap-2 p-12 text-center">
              <p className="font-medium">No styles match</p>
              <p className="text-sm text-muted-foreground">
                {styles.length === 0
                  ? 'Create your first style to get started.'
                  : 'Try clearing your filters.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Style</th>
                    <th className="px-4 py-2 text-left">Buyer</th>
                    <th className="px-4 py-2 text-left">Status</th>
                    <th className="px-4 py-2 text-right">Order qty</th>
                    <th className="px-4 py-2 text-right">Target SMV</th>
                    <th className="px-4 py-2 text-right">FOB</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr key={s.id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => router.push(`/styles/${s.id}`)}
                          className="text-left hover:underline"
                        >
                          <div className="font-medium">{s.styleNumber}</div>
                          <div className="text-xs text-muted-foreground line-clamp-1">
                            {s.description}
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {s.buyerName ?? '—'}
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {fmtNumber(s.orderQty, 0)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {s.targetSmv ? fmtNumber(s.targetSmv, 3) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {s.fobPrice
                          ? fmtCurrency(s.fobPrice, tenant?.currency ?? 'USD', 2)
                          : '—'}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1">
                          {canWrite && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setEditing(s)}
                              aria-label="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => router.push(`/styles/${s.id}`)}
                            aria-label="Open"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <StyleEditor
          style={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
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
    in_development: 'In Dev',
    approved: 'Approved',
    in_production: 'Production',
    completed: 'Completed',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider',
        styles[status]
      )}
    >
      {labels[status]}
    </span>
  );
}
