'use client';

import { useState } from 'react';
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
import { useEffect } from 'react';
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
import type { Factory } from '@/types';

export function FactoriesPanel() {
  const { tenant, hasPermission } = useAuthStore();
  const canWrite = hasPermission('factories.write');
  const canDelete = hasPermission('factories.delete');

  const [items, setItems] = useState<Factory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Factory | 'new' | null>(null);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.factories(tenant.id)),
      orderBy('name', 'asc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Factory)));
      setLoading(false);
    });
    return () => unsub();
  }, [tenant]);

  const handleDelete = async (f: Factory) => {
    if (!tenant) return;
    if (
      !confirm(
        `Delete factory "${f.name}"? Styles and OBs tied to it will become orphaned.`
      )
    )
      return;
    try {
      await deleteDoc(doc(firestore(), COLLECTIONS.factories(tenant.id), f.id));
      toast.success('Factory deleted');
    } catch (err) {
      console.error('[factory delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Factories</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Production facilities. Each factory has its own CPM (cost per minute), working hours,
            and target efficiency.
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New factory
          </Button>
        )}
      </div>

      <div className="rounded-lg border bg-card">
        {loading ? (
          <div className="p-6">
            <InlineLoader message="Loading…" />
          </div>
        ) : items.length === 0 ? (
          <div className="grid place-items-center gap-2 p-8 text-center">
            <p className="text-sm font-medium">No factories yet</p>
            <p className="text-xs text-muted-foreground">
              Add a factory before creating styles or OBs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left">Name</th>
                  <th className="px-4 py-2 text-left">Code</th>
                  <th className="px-4 py-2 text-right">CPM</th>
                  <th className="px-4 py-2 text-right">Target eff.</th>
                  <th className="px-4 py-2 text-right">Hours/day</th>
                  <th className="px-4 py-2 text-right">Days/month</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {items.map((f) => (
                  <tr key={f.id} className="border-t hover:bg-muted/20">
                    <td className="px-4 py-2">
                      <div className="font-medium">{f.name}</div>
                      {f.address && (
                        <div className="text-xs text-muted-foreground">{f.address}</div>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">{f.code}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {fmtCurrency(f.cpm, tenant?.currency ?? 'USD', 4)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {(f.targetEfficiency * 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {fmtNumber(f.workingMinutesPerDay / 60, 1)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {f.workingDaysPerMonth}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex justify-end gap-1">
                        {canWrite && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setEditing(f)}
                            aria-label="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive"
                            onClick={() => handleDelete(f)}
                            aria-label="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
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
        <FactoryEditor
          factory={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function FactoryEditor({
  factory,
  onClose,
}: {
  factory: Factory | null;
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const isEdit = !!factory;

  const [name, setName] = useState(factory?.name ?? '');
  const [code, setCode] = useState(factory?.code ?? '');
  const [address, setAddress] = useState(factory?.address ?? '');
  const [country, setCountry] = useState(factory?.country ?? tenant?.country ?? 'LK');
  const [cpm, setCpm] = useState(factory?.cpm?.toString() ?? '0.05');
  const [targetEfficiency, setTargetEfficiency] = useState(
    factory?.targetEfficiency != null ? (factory.targetEfficiency * 100).toString() : '65'
  );
  const [workingMinutesPerDay, setWorkingMinutesPerDay] = useState(
    factory?.workingMinutesPerDay?.toString() ?? '480'
  );
  const [workingDaysPerMonth, setWorkingDaysPerMonth] = useState(
    factory?.workingDaysPerMonth?.toString() ?? '26'
  );
  const [active, setActive] = useState(factory?.active ?? true);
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
    if (!name.trim() || !codeUpper) {
      toast.error('Name and code are required');
      return;
    }
    if (!/^[A-Z0-9_-]+$/.test(codeUpper)) {
      toast.error('Code must be A-Z, 0-9, underscore or dash');
      return;
    }
    const cpmN = parseFloat(cpm);
    const effPct = parseFloat(targetEfficiency);
    const minsDay = parseInt(workingMinutesPerDay, 10);
    const daysMonth = parseInt(workingDaysPerMonth, 10);

    if (Number.isNaN(cpmN) || cpmN < 0) {
      toast.error('CPM must be a non-negative number');
      return;
    }
    if (Number.isNaN(effPct) || effPct < 10 || effPct > 120) {
      toast.error('Target efficiency must be between 10 and 120 percent');
      return;
    }
    if (Number.isNaN(minsDay) || minsDay < 60 || minsDay > 1440) {
      toast.error('Working minutes/day must be between 60 and 1440');
      return;
    }
    if (Number.isNaN(daysMonth) || daysMonth < 1 || daysMonth > 31) {
      toast.error('Working days/month must be between 1 and 31');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        name: name.trim(),
        code: codeUpper,
        address: address.trim() || null,
        country: country.toUpperCase(),
        cpm: cpmN,
        targetEfficiency: effPct / 100,
        workingMinutesPerDay: minsDay,
        workingDaysPerMonth: daysMonth,
        active,
        updatedAt: serverTimestamp(),
      };
      if (isEdit && factory) {
        await updateDoc(doc(firestore(), COLLECTIONS.factories(tenant.id), factory.id), payload);
        toast.success('Factory updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.factories(tenant.id)), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('Factory created');
      }
      onClose();
    } catch (err) {
      console.error('[factory save] failed', err);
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
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-lg border bg-card text-card-foreground shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">
            {isEdit ? 'Edit factory' : 'New factory'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Colombo Apparel Factory 1"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="code">Code *</Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="FAC01"
                className="font-mono uppercase"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="address">Address</Label>
            <Input
              id="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="country">Country (ISO 2-letter)</Label>
            <Input
              id="country"
              maxLength={2}
              value={country}
              onChange={(e) => setCountry(e.target.value.toUpperCase())}
              className="w-24 uppercase font-mono"
            />
          </div>

          <div className="rounded-md border bg-muted/30 p-3">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Capacity & costing
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cpm" className="text-xs">
                  CPM (Cost per minute, {tenant?.currency ?? 'USD'})
                </Label>
                <Input
                  id="cpm"
                  type="number"
                  step="0.0001"
                  min="0"
                  value={cpm}
                  onChange={(e) => setCpm(e.target.value)}
                  className="tabular-nums"
                />
                <p className="text-xs text-muted-foreground">
                  Monthly labor cost ÷ effective minutes
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="targetEff" className="text-xs">Target efficiency (%)</Label>
                <Input
                  id="targetEff"
                  type="number"
                  min="10"
                  max="120"
                  value={targetEfficiency}
                  onChange={(e) => setTargetEfficiency(e.target.value)}
                  className="tabular-nums"
                />
                <p className="text-xs text-muted-foreground">Typical sewing line: 55-75%</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="minsDay" className="text-xs">Working minutes/day</Label>
                <Input
                  id="minsDay"
                  type="number"
                  min="60"
                  max="1440"
                  value={workingMinutesPerDay}
                  onChange={(e) => setWorkingMinutesPerDay(e.target.value)}
                  className="tabular-nums"
                />
                <p className="text-xs text-muted-foreground">8-hour shift = 480</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="daysMonth" className="text-xs">Working days/month</Label>
                <Input
                  id="daysMonth"
                  type="number"
                  min="1"
                  max="31"
                  value={workingDaysPerMonth}
                  onChange={(e) => setWorkingDaysPerMonth(e.target.value)}
                  className="tabular-nums"
                />
              </div>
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
            <Label htmlFor="active" className="cursor-pointer text-sm font-normal">
              Active (appears in pickers)
            </Label>
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save changes' : 'Create factory'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
