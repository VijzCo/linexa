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
import { fmtCurrency } from '@/lib/utils';
import { Pencil, Trash2, Plus, X, Loader2 } from 'lucide-react';
import type { Factory, Department } from '@/types';

const DEPT_TYPES: Department['type'][] = [
  'cutting',
  'sewing',
  'finishing',
  'washing',
  'packing',
  'other',
];

export function DepartmentsPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('factories.write');

  const [factories, setFactories] = useState<Factory[]>([]);
  const [factoryId, setFactoryId] = useState('');
  const [items, setItems] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Department | 'new' | null>(null);

  // Subscribe to factories
  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.factories(tenant.id)),
      where('active', '==', true)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Factory))
        .sort((a, b) => a.name.localeCompare(b.name));
      setFactories(list);
      if (!factoryId && list.length === 1) {
        setFactoryId(list[0]!.id);
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  // Subscribe to departments for the selected factory
  useEffect(() => {
    if (!tenant || !factoryId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(
      collection(firestore(), COLLECTIONS.departments(tenant.id)),
      where('factoryId', '==', factoryId)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Department))
        .sort((a, b) => a.name.localeCompare(b.name));
      setItems(list);
      setLoading(false);
    });
    return () => unsub();
  }, [tenant, factoryId]);

  const handleDelete = async (d: Department) => {
    if (!tenant) return;
    if (!confirm(`Delete department "${d.name}"?`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.departments(tenant.id), d.id));
      toast.success('Department deleted');
    } catch (err) {
      console.error('[dept delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Departments</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Subdivisions of a factory floor — cutting, sewing, finishing, etc.
          </p>
        </div>
        {canWrite && factoryId && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New department
          </Button>
        )}
      </div>

      {factories.length === 0 ? (
        <div className="rounded-md border bg-amber-500/5 border-amber-500/30 p-4 text-sm">
          You need to create at least one factory first.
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

          {factoryId && (
            <div className="rounded-lg border bg-card">
              {loading ? (
                <div className="p-6">
                  <InlineLoader message="Loading…" />
                </div>
              ) : items.length === 0 ? (
                <div className="grid place-items-center gap-2 p-8 text-center">
                  <p className="text-sm font-medium">No departments yet</p>
                  <p className="text-xs text-muted-foreground">Add one to organise this factory's lines.</p>
                </div>
              ) : (
                <div className="divide-y">
                  {items.map((d) => (
                    <div key={d.id} className="flex items-center gap-3 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{d.name}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground capitalize">
                          {d.type}
                          {d.cpm != null &&
                            ` · CPM ${fmtCurrency(d.cpm, tenant?.currency ?? 'USD', 4)}`}
                        </div>
                      </div>
                      {canWrite && (
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setEditing(d)}
                            aria-label="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive"
                            onClick={() => handleDelete(d)}
                            aria-label="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {editing && factoryId && (
        <DepartmentEditor
          department={editing === 'new' ? null : editing}
          factoryId={factoryId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function DepartmentEditor({
  department,
  factoryId,
  onClose,
}: {
  department: Department | null;
  factoryId: string;
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!department;
  const [name, setName] = useState(department?.name ?? '');
  const [type, setType] = useState<Department['type']>(department?.type ?? 'sewing');
  const [cpm, setCpm] = useState(department?.cpm?.toString() ?? '');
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
    if (!name.trim()) {
      toast.error('Name is required');
      return;
    }
    const cpmN = cpm ? parseFloat(cpm) : null;
    if (cpm && (Number.isNaN(cpmN!) || cpmN! < 0)) {
      toast.error('CPM must be a non-negative number or blank');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        factoryId,
        name: name.trim(),
        type,
        cpm: cpmN,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && department) {
        await updateDoc(doc(firestore(), COLLECTIONS.departments(tenant.id), department.id), payload);
        toast.success('Department updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.departments(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Department created');
      }
      onClose();
    } catch (err) {
      console.error('[dept save] failed', err);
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
            {isEdit ? 'Edit department' : 'New department'}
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
              placeholder="e.g. Sewing Floor A"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="type">Type</Label>
            <Select id="type" value={type} onChange={(e) => setType(e.target.value as Department['type'])}>
              {DEPT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cpm">CPM override (optional)</Label>
            <Input
              id="cpm"
              type="number"
              step="0.0001"
              min="0"
              value={cpm}
              onChange={(e) => setCpm(e.target.value)}
              placeholder="Leave blank to use factory CPM"
              className="tabular-nums"
            />
            <p className="text-xs text-muted-foreground">
              Use this if this department's labor cost differs from the factory default.
            </p>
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
