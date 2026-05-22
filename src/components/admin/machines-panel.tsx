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
import { MACHINE_TYPES, type Factory, type Machine, type MachineType } from '@/types';

export function MachinesPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('factories.write');

  const [factories, setFactories] = useState<Factory[]>([]);
  const [factoryId, setFactoryId] = useState('');
  const [items, setItems] = useState<Machine[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Machine | 'new' | null>(null);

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
        if (!factoryId && list.length === 1) setFactoryId(list[0]!.id);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  useEffect(() => {
    if (!tenant || !factoryId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(
        collection(firestore(), COLLECTIONS.machines(tenant.id)),
        where('factoryId', '==', factoryId)
      ),
      (snap) => {
        setItems(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Machine))
            .sort((a, b) => a.code.localeCompare(b.code))
        );
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant, factoryId]);

  const handleDelete = async (m: Machine) => {
    if (!tenant) return;
    if (!confirm(`Delete machine "${m.code}"?`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.machines(tenant.id), m.id));
      toast.success('Machine deleted');
    } catch (err) {
      console.error('[machine delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Machines</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Physical machines on the factory floor. Used as defaults for SMV calculations.
          </p>
        </div>
        {canWrite && factoryId && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New machine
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

          {factoryId && (
            <div className="rounded-lg border bg-card">
              {loading ? (
                <div className="p-6"><InlineLoader message="Loading…" /></div>
              ) : items.length === 0 ? (
                <div className="grid place-items-center gap-2 p-8 text-center">
                  <p className="text-sm font-medium">No machines yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 text-left">Code</th>
                        <th className="px-4 py-2 text-left">Type</th>
                        <th className="px-4 py-2 text-left">Brand / Model</th>
                        <th className="px-4 py-2 text-right">RPM</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((m) => (
                        <tr key={m.id} className="border-t hover:bg-muted/20">
                          <td className="px-4 py-2 font-mono">{m.code}</td>
                          <td className="px-4 py-2 font-mono text-xs">{m.type}</td>
                          <td className="px-4 py-2 text-xs text-muted-foreground">
                            {[m.brand, m.model].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {m.rpm ?? '—'}
                          </td>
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
          )}
        </>
      )}

      {editing && factoryId && (
        <MachineEditor
          machine={editing === 'new' ? null : editing}
          factoryId={factoryId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function MachineEditor({
  machine,
  factoryId,
  onClose,
}: {
  machine: Machine | null;
  factoryId: string;
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!machine;
  const [code, setCode] = useState(machine?.code ?? '');
  const [type, setType] = useState<MachineType>(machine?.type ?? 'SNLS');
  const [brand, setBrand] = useState(machine?.brand ?? '');
  const [model, setModel] = useState(machine?.model ?? '');
  const [rpm, setRpm] = useState(machine?.rpm?.toString() ?? '');
  const [active, setActive] = useState(machine?.active ?? true);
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
    if (!codeUpper) {
      toast.error('Code is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        factoryId,
        code: codeUpper,
        type,
        brand: brand.trim() || null,
        model: model.trim() || null,
        rpm: rpm ? parseInt(rpm, 10) : null,
        active,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && machine) {
        await updateDoc(doc(firestore(), COLLECTIONS.machines(tenant.id), machine.id), payload);
        toast.success('Machine updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.machines(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Machine created');
      }
      onClose();
    } catch (err) {
      console.error('[machine save] failed', err);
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
            {isEdit ? 'Edit machine' : 'New machine'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="code">Code *</Label>
              <Input
                id="code"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="M-SNLS-01"
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="type">Type</Label>
              <Select id="type" value={type} onChange={(e) => setType(e.target.value as MachineType)}>
                {MACHINE_TYPES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="brand">Brand</Label>
              <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Juki, Brother..." />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="model">Model</Label>
              <Input id="model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="DDL-8700..." />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rpm">RPM (stitches per minute)</Label>
            <Input
              id="rpm"
              type="number"
              min="0"
              value={rpm}
              onChange={(e) => setRpm(e.target.value)}
              className="tabular-nums"
              placeholder="e.g. 4500"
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
