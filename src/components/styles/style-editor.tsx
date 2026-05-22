'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  doc,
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
import { BuyerPicker } from '@/components/styles/buyer-picker';
import type { Style, GarmentCategory, Factory } from '@/types';
import { Loader2, X } from 'lucide-react';

const CATEGORIES: { value: GarmentCategory; label: string }[] = [
  { value: 'tshirt', label: 'T-shirt' },
  { value: 'polo', label: 'Polo' },
  { value: 'shirt', label: 'Shirt' },
  { value: 'blouse', label: 'Blouse' },
  { value: 'trouser', label: 'Trouser' },
  { value: 'jeans', label: 'Jeans' },
  { value: 'shorts', label: 'Shorts' },
  { value: 'dress', label: 'Dress' },
  { value: 'skirt', label: 'Skirt' },
  { value: 'jacket', label: 'Jacket' },
  { value: 'underwear', label: 'Underwear' },
  { value: 'activewear', label: 'Activewear' },
  { value: 'other', label: 'Other' },
];

interface Props {
  style: Style | null;
  onClose: () => void;
}

export function StyleEditor({ style, onClose }: Props) {
  const tenant = useAuthStore((s) => s.tenant);
  const user = useAuthStore((s) => s.user);
  const isEdit = !!style;

  const [factories, setFactories] = useState<Factory[]>([]);
  const [styleNumber, setStyleNumber] = useState(style?.styleNumber ?? '');
  const [description, setDescription] = useState(style?.description ?? '');
  const [factoryId, setFactoryId] = useState(style?.factoryId ?? '');
  const [buyerId, setBuyerId] = useState(style?.buyerId ?? '');
  const [buyerName, setBuyerName] = useState(style?.buyerName ?? '');
  const [season, setSeason] = useState(style?.season ?? '');
  const [category, setCategory] = useState<GarmentCategory>(style?.category ?? 'tshirt');
  const [orderQty, setOrderQty] = useState(style?.orderQty?.toString() ?? '');
  const [targetSmv, setTargetSmv] = useState(style?.targetSmv?.toString() ?? '');
  const [fobPrice, setFobPrice] = useState(style?.fobPrice?.toString() ?? '');
  const [targetCm, setTargetCm] = useState(style?.targetCm?.toString() ?? '');
  const [status, setStatus] = useState<Style['status']>(style?.status ?? 'draft');
  const [saving, setSaving] = useState(false);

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

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user) return;

    const trimmedNumber = styleNumber.trim();
    const trimmedDesc = description.trim();
    if (trimmedNumber.length < 1) {
      toast.error('Style number is required');
      return;
    }
    if (trimmedDesc.length < 1) {
      toast.error('Description is required');
      return;
    }
    if (!factoryId) {
      toast.error('Select a factory');
      return;
    }

    const orderQtyN = parseInt(orderQty, 10);
    if (Number.isNaN(orderQtyN) || orderQtyN < 0) {
      toast.error('Order quantity must be a non-negative number');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        factoryId,
        styleNumber: trimmedNumber,
        description: trimmedDesc,
        buyerId: buyerId || null,
        buyerName: buyerName || null,
        season: season.trim() || null,
        category,
        orderQty: orderQtyN,
        targetSmv: targetSmv ? parseFloat(targetSmv) : null,
        fobPrice: fobPrice ? parseFloat(fobPrice) : null,
        targetCm: targetCm ? parseFloat(targetCm) : null,
        status,
        updatedAt: serverTimestamp(),
      };

      if (isEdit && style) {
        await updateDoc(doc(firestore(), COLLECTIONS.styles(tenant.id), style.id), payload);
        toast.success('Style updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.styles(tenant.id)), {
          ...payload,
          createdBy: user.id,
          createdAt: serverTimestamp(),
          deletedAt: null,
        });
        toast.success('Style created');
      }
      onClose();
    } catch (err) {
      console.error('[style editor] save failed', err);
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
        className="w-full max-w-2xl rounded-lg border bg-card text-card-foreground shadow-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">
            {isEdit ? 'Edit style' : 'New style'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="styleNumber">Style number *</Label>
              <Input
                id="styleNumber"
                autoFocus
                value={styleNumber}
                onChange={(e) => setStyleNumber(e.target.value)}
                placeholder="e.g. SPR25-001"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="factory">Factory *</Label>
              <Select
                id="factory"
                value={factoryId}
                onChange={(e) => setFactoryId(e.target.value)}
              >
                <option value="">— Select —</option>
                {factories.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
              {factories.length === 0 && (
                <p className="text-xs text-amber-600">
                  No factories yet. Add one in Settings first.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description *</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Men's regular fit polo, short sleeve"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Buyer</Label>
              <BuyerPicker
                value={buyerId}
                onChange={(id, name) => {
                  setBuyerId(id);
                  setBuyerName(name);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="season">Season</Label>
              <Input
                id="season"
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                placeholder="e.g. SS25"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Select
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as GarmentCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="orderQty">Order quantity</Label>
              <Input
                id="orderQty"
                type="number"
                min="0"
                value={orderQty}
                onChange={(e) => setOrderQty(e.target.value)}
                className="tabular-nums"
                placeholder="e.g. 5000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <Select
                id="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as Style['status'])}
              >
                <option value="draft">Draft</option>
                <option value="in_development">In Development</option>
                <option value="approved">Approved</option>
                <option value="in_production">In Production</option>
                <option value="completed">Completed</option>
              </Select>
            </div>
          </div>

          <div className="rounded-md border bg-muted/30 p-3">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Costing targets (optional)
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="targetSmv" className="text-xs">Target SMV (min)</Label>
                <Input
                  id="targetSmv"
                  type="number"
                  step="0.01"
                  min="0"
                  value={targetSmv}
                  onChange={(e) => setTargetSmv(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fobPrice" className="text-xs">FOB price ({tenant?.currency ?? 'USD'})</Label>
                <Input
                  id="fobPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  value={fobPrice}
                  onChange={(e) => setFobPrice(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="targetCm" className="text-xs">Target CM ({tenant?.currency ?? 'USD'})</Label>
                <Input
                  id="targetCm"
                  type="number"
                  step="0.01"
                  min="0"
                  value={targetCm}
                  onChange={(e) => setTargetCm(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save changes' : 'Create style'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
