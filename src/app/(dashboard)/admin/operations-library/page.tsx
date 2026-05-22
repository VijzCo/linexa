'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  deleteDoc,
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
import { fmtMinutes } from '@/lib/utils';
import type { LibraryOperation, OperationSection, SeamType, SeamVisibility } from '@/types';
import { Pencil, Trash2, Search, Sparkles } from 'lucide-react';
import { LibraryOperationEditor } from '@/components/admin/library-operation-editor';

const SECTIONS: OperationSection[] = [
  'cutting',
  'preparation',
  'sewing',
  'assembly',
  'finishing',
  'packing',
];

export default function OperationsLibraryPage() {
  const tenant = useAuthStore((s) => s.tenant);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const [operations, setOperations] = useState<LibraryOperation[]>([]);
  const [seamTypes, setSeamTypes] = useState<Record<string, SeamType>>({});
  const [visibilities, setVisibilities] = useState<Record<string, SeamVisibility>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState<OperationSection | ''>('');
  const [editing, setEditing] = useState<LibraryOperation | 'new' | null>(null);
  const [seeding, setSeeding] = useState(false);

  const canEdit = hasPermission('smv.write');

  // Subscribe to library operations
  useEffect(() => {
    if (!tenant) return;
    setLoading(true);
    const q = query(
      collection(firestore(), COLLECTIONS.libraryOperations(tenant.id)),
      orderBy('searchKey', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOperations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as LibraryOperation)));
        setLoading(false);
      },
      (err) => {
        console.error('[library] read failed', err);
        toast.error('Failed to load library');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  // Subscribe to seam types + visibility (for resolving IDs to names in table)
  useEffect(() => {
    if (!tenant) return;
    const unsubSeam = onSnapshot(collection(firestore(), COLLECTIONS.seamTypes(tenant.id)), (snap) => {
      const map: Record<string, SeamType> = {};
      snap.docs.forEach((d) => {
        map[d.id] = { id: d.id, ...d.data() } as SeamType;
      });
      setSeamTypes(map);
    });
    const unsubVis = onSnapshot(
      collection(firestore(), COLLECTIONS.seamVisibility(tenant.id)),
      (snap) => {
        const map: Record<string, SeamVisibility> = {};
        snap.docs.forEach((d) => {
          map[d.id] = { id: d.id, ...d.data() } as SeamVisibility;
        });
        setVisibilities(map);
      }
    );
    return () => {
      unsubSeam();
      unsubVis();
    };
  }, [tenant]);

  // Client-side filtering — fine until you cross ~1k entries, then move to indexes
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return operations.filter((op) => {
      if (sectionFilter && op.section !== sectionFilter) return false;
      if (!term) return true;
      return (
        op.name.toLowerCase().includes(term) ||
        op.description?.toLowerCase().includes(term) ||
        op.machineType.toLowerCase().includes(term)
      );
    });
  }, [operations, search, sectionFilter]);

  const handleDelete = async (op: LibraryOperation) => {
    if (!tenant) return;
    if (!confirm(`Delete "${op.name}"? This cannot be undone.`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.libraryOperations(tenant.id), op.id));
      toast.success('Operation deleted');
    } catch (err) {
      console.error('[library] delete failed', err);
      toast.error('Failed to delete');
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const { firebaseAuth } = await import('@/lib/firebase/client');
      const token = await firebaseAuth().currentUser?.getIdToken();
      if (!token) throw new Error('Not signed in');
      const res = await fetch('/api/seed/lookups', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { seamTypes?: number; seamVisibility?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Seed failed');
      const total = (data.seamTypes ?? 0) + (data.seamVisibility ?? 0);
      toast.success(total > 0 ? `Seeded ${total} default entries` : 'Lookups already populated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Seed failed');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Operations Library</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reusable operation templates. Pull these into any style's bulletin to avoid re-calculating
            SMVs you already know.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSeed}
            disabled={seeding}
            title="Seeds default seam types and visibility entries if missing"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {seeding ? 'Seeding…' : 'Seed defaults'}
          </Button>
          {canEdit && (
            <Button size="sm" onClick={() => setEditing('new')}>
              + New operation
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative max-w-sm flex-1">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search operations…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              className="max-w-xs"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value as OperationSection | '')}
            >
              <option value="">All sections</option>
              {SECTIONS.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </Select>
            <div className="ml-auto text-xs text-muted-foreground">
              {filtered.length} of {operations.length}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8">
              <InlineLoader message="Loading library…" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="grid place-items-center gap-2 p-12 text-center">
              <p className="font-medium">No operations match</p>
              <p className="text-sm text-muted-foreground">
                {operations.length === 0
                  ? 'Save SMVs from the calculators or click "New operation" to start your library.'
                  : 'Try clearing your filters.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">Name</th>
                    <th className="px-4 py-2 text-left">Section</th>
                    <th className="px-4 py-2 text-left">Machine</th>
                    <th className="px-4 py-2 text-left">Seam</th>
                    <th className="px-4 py-2 text-right">SMV</th>
                    <th className="px-4 py-2 text-right">Used</th>
                    {canEdit && <th className="px-2 py-2" />}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((op) => (
                    <tr key={op.id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2">
                        <div className="font-medium">{op.name}</div>
                        {op.description && (
                          <div className="text-xs text-muted-foreground">{op.description}</div>
                        )}
                      </td>
                      <td className="px-4 py-2 capitalize text-muted-foreground">{op.section}</td>
                      <td className="px-4 py-2 font-mono text-xs">
                        {op.machineType}
                        {op.isHelper && (
                          <span className="ml-1.5 inline-flex rounded bg-muted px-1 py-0.5 text-[10px] uppercase text-muted-foreground">
                            helper
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {op.seamTypeId && seamTypes[op.seamTypeId]?.name}
                        {op.seamTypeId && op.seamVisibilityId && ' · '}
                        {op.seamVisibilityId && visibilities[op.seamVisibilityId]?.name}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {fmtMinutes(op.smv)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {op.useCount ?? 0}
                      </td>
                      {canEdit && (
                        <td className="px-2 py-2">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setEditing(op)}
                              aria-label="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={() => handleDelete(op)}
                              aria-label="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <LibraryOperationEditor
          operation={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
