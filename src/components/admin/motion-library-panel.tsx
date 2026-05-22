'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { InlineLoader } from '@/components/shared/loaders';
import { fmtNumber } from '@/lib/utils';
import { Pencil, Trash2, Plus, X, Loader2 } from 'lucide-react';
import { MACHINE_TYPES, type MotionElement, type MachineType } from '@/types';

type MotionCategory = MotionElement['category'];
const CATEGORIES: MotionCategory[] = [
  'get',
  'position',
  'sew',
  'align',
  'trim',
  'fold',
  'mark',
  'inspect',
  'aside',
  'machine',
  'other',
];

export function MotionLibraryPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('smv.write');

  const [items, setItems] = useState<MotionElement[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<MotionElement | 'new' | null>(null);
  const [filter, setFilter] = useState<MotionCategory | ''>('');

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.motionLibrary(tenant.id)),
      orderBy('code', 'asc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as MotionElement)));
      setLoading(false);
    });
    return () => unsub();
  }, [tenant]);

  const filtered = filter ? items.filter((m) => m.category === filter) : items;

  const handleDelete = async (m: MotionElement) => {
    if (!tenant) return;
    if (!confirm(`Delete motion "${m.code}"?`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.motionLibrary(tenant.id), m.id));
      toast.success('Motion deleted');
    } catch (err) {
      console.error('[motion delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Motion Library</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            TMU-based motion elements for synthetic SMV calculation. Build this library
            from your own MTM-2 or industrial engineering principles.
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New motion
          </Button>
        )}
      </div>

      <div className="max-w-xs space-y-1.5">
        <Label className="text-xs">Filter by category</Label>
        <Select value={filter} onChange={(e) => setFilter(e.target.value as MotionCategory | '')}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
      </div>

      <div className="rounded-lg border bg-card">
        {loading ? (
          <div className="p-6"><InlineLoader message="Loading…" /></div>
        ) : filtered.length === 0 ? (
          <div className="grid place-items-center gap-2 p-8 text-center">
            <p className="text-sm font-medium">No motions {filter && `in "${filter}"`}</p>
            <p className="text-xs text-muted-foreground">
              {items.length === 0
                ? 'Build your library to enable motion-analysis SMV.'
                : 'Try clearing the filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left">Code</th>
                  <th className="px-4 py-2 text-left">Description</th>
                  <th className="px-4 py-2 text-left">Category</th>
                  <th className="px-4 py-2 text-left">Machine</th>
                  <th className="px-4 py-2 text-right">TMU</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => (
                  <tr key={m.id} className="border-t hover:bg-muted/20">
                    <td className="px-4 py-2 font-mono text-xs">{m.code}</td>
                    <td className="px-4 py-2">{m.description}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground capitalize">{m.category}</td>
                    <td className="px-4 py-2 font-mono text-xs">{m.machineType ?? '—'}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtNumber(m.tmu, 1)}</td>
                    <td className="px-2 py-2">
                      <div className="flex justify-end gap-1">
                        {canWrite && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setEditing(m)}
                              aria-label="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={() => handleDelete(m)}
                              aria-label="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <MotionEditor
          motion={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function MotionEditor({
  motion,
  onClose,
}: {
  motion: MotionElement | null;
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!motion;
  const [code, setCode] = useState(motion?.code ?? '');
  const [description, setDescription] = useState(motion?.description ?? '');
  const [category, setCategory] = useState<MotionCategory>(motion?.category ?? 'get');
  const [tmu, setTmu] = useState(motion?.tmu?.toString() ?? '');
  const [machineType, setMachineType] = useState<MachineType | ''>(motion?.machineType ?? '');
  const [active, setActive] = useState(motion?.active ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    const codeUpper = code.trim().toUpperCase();
    if (!codeUpper || !description.trim()) {
      toast.error('Code and description are required');
      return;
    }
    const tmuN = parseFloat(tmu);
    if (Number.isNaN(tmuN) || tmuN < 0) {
      toast.error('TMU must be a non-negative number');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        code: codeUpper,
        description: description.trim(),
        category,
        tmu: tmuN,
        machineType: machineType || null,
        active,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && motion) {
        await updateDoc(doc(firestore(), COLLECTIONS.motionLibrary(tenant.id), motion.id), payload);
        toast.success('Motion updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.motionLibrary(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Motion created');
      }
      onClose();
    } catch (err) {
      console.error('[motion save] failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-lg border bg-card text-card-foreground shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">
            {isEdit ? 'Edit motion' : 'New motion element'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="code">Code *</Label>
              <Input
                id="code"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="GET_PART_S"
                className="font-mono uppercase"
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="description">Description *</Label>
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Get part (short reach)"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tmu">TMU *</Label>
              <Input
                id="tmu"
                type="number"
                step="0.1"
                min="0"
                value={tmu}
                onChange={(e) => setTmu(e.target.value)}
                className="tabular-nums"
                placeholder="e.g. 12.5"
              />
              <p className="text-xs text-muted-foreground">
                1 TMU = 0.036 sec
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Select id="category" value={category} onChange={(e) => setCategory(e.target.value as MotionCategory)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="machineType">Machine (optional)</Label>
              <Select
                id="machineType"
                value={machineType}
                onChange={(e) => setMachineType(e.target.value as MachineType | '')}
              >
                <option value="">Any</option>
                {MACHINE_TYPES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 cursor-pointer"
            />
            <Label htmlFor="active" className="cursor-pointer text-sm font-normal">Active</Label>
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
