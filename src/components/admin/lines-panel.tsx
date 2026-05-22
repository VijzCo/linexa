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
  where,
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
import { Pencil, Trash2, Plus, X, Loader2 } from 'lucide-react';
import type { Factory, Department, ProductionLine } from '@/types';

export function ProductionLinesPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('lines.write');

  const [factories, setFactories] = useState<Factory[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [factoryId, setFactoryId] = useState('');
  const [items, setItems] = useState<ProductionLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ProductionLine | 'new' | null>(null);

  // Factories
  useEffect(() => {
    if (!tenant) return;
    const unsub = onSnapshot(
      query(
        collection(firestore(), COLLECTIONS.factories(tenant.id)),
        where('active', '==', true)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Factory))
          .sort((a, b) => a.name.localeCompare(b.name));
        setFactories(list);
        if (!factoryId && list.length === 1) {
          setFactoryId(list[0]!.id);
        }
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  // Departments for selected factory
  useEffect(() => {
    if (!tenant || !factoryId) {
      setDepartments([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(firestore(), COLLECTIONS.departments(tenant.id)),
        where('factoryId', '==', factoryId)
      ),
      (snap) => {
        setDepartments(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Department))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      }
    );
    return () => unsub();
  }, [tenant, factoryId]);

  // Lines for selected factory
  useEffect(() => {
    if (!tenant || !factoryId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(
        collection(firestore(), COLLECTIONS.productionLines(tenant.id)),
        where('factoryId', '==', factoryId)
      ),
      (snap) => {
        setItems(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as ProductionLine))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant, factoryId]);

  const handleDelete = async (l: ProductionLine) => {
    if (!tenant) return;
    if (!confirm(`Delete line "${l.name}"?`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.productionLines(tenant.id), l.id));
      toast.success('Line deleted');
    } catch (err) {
      console.error('[line delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Production Lines</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Physical sewing/cutting lines within a department. Used for line balancing.
          </p>
        </div>
        {canWrite && factoryId && departments.length > 0 && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New line
          </Button>
        )}
      </div>

      {factories.length === 0 ? (
        <div className="rounded-md border bg-amber-500/5 border-amber-500/30 p-4 text-sm">
          Create a factory first.
        </div>
      ) : (
        <>
          <div className="max-w-xs space-y-1.5">
            <Label className="text-xs">Factory</Label>
            <Select value={factoryId} onChange={(e) => setFactoryId(e.target.value)}>
              <option value="">— Select factory —</option>
              {factories.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>

          {factoryId && departments.length === 0 && (
            <div className="rounded-md border bg-amber-500/5 border-amber-500/30 p-4 text-sm">
              Create at least one department first.
            </div>
          )}

          {factoryId && departments.length > 0 && (
            <div className="rounded-lg border bg-card">
              {loading ? (
                <div className="p-6">
                  <InlineLoader message="Loading…" />
                </div>
              ) : items.length === 0 ? (
                <div className="grid place-items-center gap-2 p-8 text-center">
                  <p className="text-sm font-medium">No production lines yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 text-left">Name</th>
                        <th className="px-4 py-2 text-left">Department</th>
                        <th className="px-4 py-2 text-right">Capacity</th>
                        <th className="px-4 py-2 text-left">Status</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((l) => {
                        const dept = departments.find((d) => d.id === l.departmentId);
                        return (
                          <tr key={l.id} className="border-t hover:bg-muted/20">
                            <td className="px-4 py-2 font-medium">{l.name}</td>
                            <td className="px-4 py-2 text-muted-foreground">{dept?.name ?? '—'}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{l.capacity}</td>
                            <td className="px-4 py-2">
                              <span
                                className={
                                  l.active
                                    ? 'rounded bg-green-500/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-green-700 dark:text-green-400'
                                    : 'rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground'
                                }
                              >
                                {l.active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-2 py-2">
                              <div className="flex justify-end gap-1">
                                {canWrite && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7"
                                      onClick={() => setEditing(l)}
                                      aria-label="Edit"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-destructive"
                                      onClick={() => handleDelete(l)}
                                      aria-label="Delete"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {editing && factoryId && (
        <LineEditor
          line={editing === 'new' ? null : editing}
          factoryId={factoryId}
          departments={departments}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function LineEditor({
  line,
  factoryId,
  departments,
  onClose,
}: {
  line: ProductionLine | null;
  factoryId: string;
  departments: Department[];
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!line;
  const [name, setName] = useState(line?.name ?? '');
  const [departmentId, setDepartmentId] = useState(line?.departmentId ?? departments[0]?.id ?? '');
  const [capacity, setCapacity] = useState(line?.capacity?.toString() ?? '20');
  const [active, setActive] = useState(line?.active ?? true);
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
    if (!name.trim() || !departmentId) {
      toast.error('Name and department are required');
      return;
    }
    const cap = parseInt(capacity, 10);
    if (Number.isNaN(cap) || cap < 1 || cap > 500) {
      toast.error('Capacity must be 1-500');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        factoryId,
        departmentId,
        name: name.trim(),
        capacity: cap,
        active,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && line) {
        await updateDoc(doc(firestore(), COLLECTIONS.productionLines(tenant.id), line.id), payload);
        toast.success('Line updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.productionLines(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Line created');
      }
      onClose();
    } catch (err) {
      console.error('[line save] failed', err);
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
            {isEdit ? 'Edit line' : 'New production line'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Name *</Label>
            <Input
              id="name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Line 3"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dept">Department *</Label>
            <Select id="dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">— Select —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="capacity">Capacity (operators)</Label>
            <Input
              id="capacity"
              type="number"
              min="1"
              max="500"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="tabular-nums"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 cursor-pointer"
            />
            <Label htmlFor="active" className="cursor-pointer text-sm font-normal">
              Active
            </Label>
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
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
