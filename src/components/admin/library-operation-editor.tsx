'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  MACHINE_TYPES,
  type LibraryOperation,
  type MachineType,
  type OperationSection,
  type SeamType,
  type SeamVisibility,
} from '@/types';
import { Loader2, X } from 'lucide-react';

const SECTIONS: OperationSection[] = [
  'cutting',
  'preparation',
  'sewing',
  'assembly',
  'finishing',
  'packing',
];

interface Props {
  operation: LibraryOperation | null; // null = create mode
  onClose: () => void;
}

export function LibraryOperationEditor({ operation, onClose }: Props) {
  const tenant = useAuthStore((s) => s.tenant);
  const user = useAuthStore((s) => s.user);

  const isEdit = !!operation;

  const [name, setName] = useState(operation?.name ?? '');
  const [description, setDescription] = useState(operation?.description ?? '');
  const [section, setSection] = useState<OperationSection>(operation?.section ?? 'sewing');
  const [machineType, setMachineType] = useState<MachineType>(operation?.machineType ?? 'SNLS');
  const [smv, setSmv] = useState(operation?.smv?.toString() ?? '');
  const [isHelper, setIsHelper] = useState(operation?.isHelper ?? false);
  const [seamTypeId, setSeamTypeId] = useState(operation?.seamTypeId ?? '');
  const [seamVisibilityId, setSeamVisibilityId] = useState(operation?.seamVisibilityId ?? '');
  const [threadDetails, setThreadDetails] = useState(operation?.threadDetails ?? '');
  const [qualityCheckpoint, setQualityCheckpoint] = useState(operation?.qualityCheckpoint ?? '');
  const [saving, setSaving] = useState(false);

  const [seamTypes, setSeamTypes] = useState<SeamType[]>([]);
  const [visibilities, setVisibilities] = useState<SeamVisibility[]>([]);

  useEffect(() => {
    if (!tenant) return;
    const unsubSeam = onSnapshot(collection(firestore(), COLLECTIONS.seamTypes(tenant.id)), (snap) => {
      setSeamTypes(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as SeamType))
          .filter((s) => s.active)
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    });
    const unsubVis = onSnapshot(
      collection(firestore(), COLLECTIONS.seamVisibility(tenant.id)),
      (snap) => {
        setVisibilities(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as SeamVisibility))
            .filter((v) => v.active)
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      }
    );
    return () => {
      unsubSeam();
      unsubVis();
    };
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

    const smvNum = parseFloat(smv);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast.error('Name is too short');
      return;
    }
    if (Number.isNaN(smvNum) || smvNum <= 0) {
      toast.error('SMV must be a positive number');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tenantId: tenant.id,
        name: trimmed,
        description: description.trim() || null,
        section,
        machineType,
        smv: smvNum,
        isHelper,
        seamTypeId: seamTypeId || null,
        seamVisibilityId: seamVisibilityId || null,
        threadDetails: threadDetails.trim() || null,
        qualityCheckpoint: qualityCheckpoint.trim() || null,
        searchKey: trimmed.toLowerCase(),
        updatedAt: serverTimestamp(),
      };

      if (isEdit && operation) {
        await updateDoc(
          doc(firestore(), COLLECTIONS.libraryOperations(tenant.id), operation.id),
          payload
        );
        toast.success('Operation updated');
      } else {
        await addDoc(collection(firestore(), COLLECTIONS.libraryOperations(tenant.id)), {
          ...payload,
          smvMethod: 'manual',
          useCount: 0,
          createdBy: user.id,
          createdAt: serverTimestamp(),
        });
        toast.success('Operation created');
      }
      onClose();
    } catch (err) {
      console.error('[library editor] save failed', err);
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
        className="w-full max-w-2xl rounded-lg border bg-card text-card-foreground shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">
            {isEdit ? 'Edit operation' : 'New operation'}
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
                placeholder="e.g. Attach front yoke"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="smv">SMV (min) *</Label>
              <Input
                id="smv"
                type="number"
                step="0.001"
                min="0"
                value={smv}
                onChange={(e) => setSmv(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Method notes (optional)"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="section">Section</Label>
              <Select id="section" value={section} onChange={(e) => setSection(e.target.value as OperationSection)}>
                {SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="machine">Machine</Label>
              <Select id="machine" value={machineType} onChange={(e) => setMachineType(e.target.value as MachineType)}>
                {MACHINE_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="seamType">Seam type</Label>
              <Select id="seamType" value={seamTypeId} onChange={(e) => setSeamTypeId(e.target.value)}>
                <option value="">— Not specified —</option>
                {seamTypes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seamVisibility">Seam visibility</Label>
              <Select
                id="seamVisibility"
                value={seamVisibilityId}
                onChange={(e) => setSeamVisibilityId(e.target.value)}
              >
                <option value="">— Not specified —</option>
                {visibilities.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="threadDetails">Thread / consumables</Label>
              <Input
                id="threadDetails"
                value={threadDetails}
                onChange={(e) => setThreadDetails(e.target.value)}
                placeholder="e.g. 40s polyester, color match"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qc">Quality checkpoint</Label>
              <Input
                id="qc"
                value={qualityCheckpoint}
                onChange={(e) => setQualityCheckpoint(e.target.value)}
                placeholder="e.g. SPI ≥ 10, edge ≤ 1mm"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="isHelper"
              type="checkbox"
              checked={isHelper}
              onChange={(e) => setIsHelper(e.target.checked)}
              className="h-4 w-4 cursor-pointer"
            />
            <Label htmlFor="isHelper" className="cursor-pointer text-sm font-normal">
              Helper operation (no machine)
            </Label>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Save changes' : 'Create operation'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
