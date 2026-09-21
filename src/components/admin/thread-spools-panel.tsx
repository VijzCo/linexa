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
import { InlineLoader } from '@/components/shared/loaders';
import { fmtCurrency, fmtNumber } from '@/lib/utils';
import { Pencil, Trash2, Plus, X, Loader2 } from 'lucide-react';
import type { ThreadSpool } from '@/types';

export function ThreadSpoolsPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('settings.write');

  const [items, setItems] = useState<ThreadSpool[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ThreadSpool | 'new' | null>(null);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.threadSpools(tenant.id)),
      orderBy('brand', 'asc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ThreadSpool)));
      setLoading(false);
    });
    return () => unsub();
  }, [tenant]);

  const handleDelete = async (s: ThreadSpool) => {
    if (!tenant) return;
    if (!confirm(`Delete spool "${s.brand} ${s.size} ${s.color}"?`)) return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.threadSpools(tenant.id), s.id));
      toast.success('Spool deleted');
    } catch (err) {
      console.error('[thread spool delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Thread Spools</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Thread inventory with cost per cone. Used to compute thread cost per garment.
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New spool
          </Button>
        )}
      </div>

      <div className="rounded-lg border bg-card">
        {loading ? (
          <div className="p-6"><InlineLoader message="Loading…" /></div>
        ) : items.length === 0 ? (
          <div className="grid place-items-center gap-2 p-8 text-center">
            <p className="text-sm font-medium">No spools yet</p>
            <p className="text-xs text-muted-foreground">
              Add thread spools to enable thread cost calculation.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left">Brand</th>
                  <th className="px-4 py-2 text-left">Size (Tex)</th>
                  <th className="px-4 py-2 text-left">Color</th>
                  <th className="px-4 py-2 text-right">Cone length (m)</th>
                  <th className="px-4 py-2 text-right">Cost / cone</th>
                  <th className="px-4 py-2 text-right">Cost / m</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {items.map((s) => {
                  const costPerMeter =
                    s.coneLengthMeters > 0 ? s.costPerCone / s.coneLengthMeters : 0;
                  return (
                    <tr key={s.id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium">{s.brand}</td>
                      <td className="px-4 py-2 font-mono text-xs">{s.size}</td>
                      <td className="px-4 py-2">{s.color}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {fmtNumber(s.coneLengthMeters, 0)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {fmtCurrency(s.costPerCone, tenant?.currency ?? 'USD', 2)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-xs text-muted-foreground">
                        {fmtCurrency(costPerMeter, tenant?.currency ?? 'USD', 5)}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1">
                          {canWrite && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => setEditing(s)}
                                aria-label="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive"
                                onClick={() => handleDelete(s)}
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

      {editing && (
        <ThreadSpoolEditor
          spool={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ThreadSpoolEditor({
  spool,
  onClose,
}: {
  spool: ThreadSpool | null;
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!spool;
  const [brand, setBrand] = useState(spool?.brand ?? '');
  const [size, setSize] = useState(spool?.size ?? '');
  const [color, setColor] = useState(spool?.color ?? '');
  const [coneLengthMeters, setConeLengthMeters] = useState(
    spool?.coneLengthMeters?.toString() ?? '5000'
  );
  const [costPerCone, setCostPerCone] = useState(spool?.costPerCone?.toString() ?? '');
  const [reference, setReference] = useState(spool?.reference ?? '');
  const [active, setActive] = useState(spool?.active ?? true);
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
    if (!brand.trim() || !size.trim() || !color.trim()) {
      toast.error('Brand, size, and color are required');
      return;
    }
    const lengthN = parseFloat(coneLengthMeters);
    const costN = parseFloat(costPerCone);
    if (Number.isNaN(lengthN) || lengthN <= 0) {
      toast.error('Cone length must be positive');
      return;
    }
    if (Number.isNaN(costN) || costN < 0) {
      toast.error('Cost must be a non-negative number');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        brand: brand.trim(),
        size: size.trim(),
        color: color.trim(),
        coneLengthMeters: lengthN,
        costPerCone: costN,
        reference: reference.trim() || null,
        active,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && spool) {
        await updateDoc(doc(firestore(), COLLECTIONS.threadSpools(tenant.id), spool.id), payload);
        toast.success('Spool updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.threadSpools(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Spool created');
      }
      onClose();
    } catch (err) {
      console.error('[thread spool save] failed', err);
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
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border bg-card text-card-foreground shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">
            {isEdit ? 'Edit spool' : 'New thread spool'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="brand">Brand *</Label>
              <Input
                id="brand"
                autoFocus
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Coats"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="size">Size *</Label>
              <Input
                id="size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="120"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="color">Color *</Label>
              <Input
                id="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Black"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="length">Cone length (m) *</Label>
              <Input
                id="length"
                type="number"
                step="100"
                min="0"
                value={coneLengthMeters}
                onChange={(e) => setConeLengthMeters(e.target.value)}
                className="tabular-nums"
              />
              <p className="text-xs text-muted-foreground">Typical: 3000-5000</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cost">Cost per cone *</Label>
              <Input
                id="cost"
                type="number"
                step="0.01"
                min="0"
                value={costPerCone}
                onChange={(e) => setCostPerCone(e.target.value)}
                className="tabular-nums"
                placeholder="e.g. 2.50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reference">Reference / SKU</Label>
            <Input
              id="reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Optional"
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
