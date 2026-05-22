'use client';

import { useEffect, useState } from 'react';
import { collection, addDoc, onSnapshot, query, where, serverTimestamp } from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { MACHINE_TYPES, type MachineType, type OperationSection, type SeamType, type SeamVisibility } from '@/types';
import { Loader2, BookmarkPlus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const SECTIONS: OperationSection[] = [
  'cutting',
  'preparation',
  'sewing',
  'assembly',
  'finishing',
  'packing',
];

interface SaveToLibraryInput {
  /** Pre-fill data from the calculator */
  defaults: {
    smv: number;
    smvMethod: 'manual' | 'stopwatch' | 'motion_analysis' | 'imported';
    machineType?: MachineType;
    section?: OperationSection;
    isHelper?: boolean;
    stitchesPerCm?: number;
  };
  /** Render trigger button */
  triggerLabel?: string;
  /** Use accent style on trigger */
  accentTrigger?: boolean;
}

/**
 * Dialog for saving a calculated SMV into the tenant's Operations Library.
 * Used by Stopwatch, Motion, and Machine calculators.
 */
export function SaveToLibraryButton({
  defaults,
  triggerLabel = 'Save to Library',
  accentTrigger = false,
}: SaveToLibraryInput) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant={accentTrigger ? 'accent' : 'outline'}
        size="sm"
        onClick={() => setOpen(true)}
        disabled={!defaults.smv || defaults.smv <= 0}
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
        {triggerLabel}
      </Button>
      {open && <SaveDialog defaults={defaults} onClose={() => setOpen(false)} />}
    </>
  );
}

function SaveDialog({
  defaults,
  onClose,
}: {
  defaults: SaveToLibraryInput['defaults'];
  onClose: () => void;
}) {
  const tenant = useAuthStore((s) => s.tenant);
  const user = useAuthStore((s) => s.user);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [section, setSection] = useState<OperationSection>(defaults.section ?? 'sewing');
  const [machineType, setMachineType] = useState<MachineType>(defaults.machineType ?? 'SNLS');
  const [isHelper, setIsHelper] = useState(defaults.isHelper ?? false);
  const [seamTypeId, setSeamTypeId] = useState('');
  const [seamVisibilityId, setSeamVisibilityId] = useState('');
  const [saving, setSaving] = useState(false);

  // Subscribe to seam lookup lists
  const [seamTypes, setSeamTypes] = useState<SeamType[]>([]);
  const [visibilities, setVisibilities] = useState<SeamVisibility[]>([]);

  useEffect(() => {
    if (!tenant) return;
    const seamQ = query(
      collection(firestore(), COLLECTIONS.seamTypes(tenant.id)),
      where('active', '==', true)
    );
    const unsubSeam = onSnapshot(seamQ, (snap) => {
      setSeamTypes(
        snap.docs.map((d) => ({ id: d.id, ...d.data() } as SeamType)).sort((a, b) => a.name.localeCompare(b.name))
      );
    });
    const visQ = query(
      collection(firestore(), COLLECTIONS.seamVisibility(tenant.id)),
      where('active', '==', true)
    );
    const unsubVis = onSnapshot(visQ, (snap) => {
      setVisibilities(
        snap.docs.map((d) => ({ id: d.id, ...d.data() } as SeamVisibility)).sort((a, b) => a.name.localeCompare(b.name))
      );
    });
    return () => {
      unsubSeam();
      unsubVis();
    };
  }, [tenant]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user) {
      toast.error('Not signed in');
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast.error('Name is too short');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(firestore(), COLLECTIONS.libraryOperations(tenant.id)), {
        tenantId: tenant.id,
        name: trimmed,
        description: description.trim() || null,
        section,
        machineType,
        smv: defaults.smv,
        smvMethod: defaults.smvMethod,
        isHelper,
        seamTypeId: seamTypeId || null,
        seamVisibilityId: seamVisibilityId || null,
        stitchesPerCm: defaults.stitchesPerCm ?? null,
        useCount: 0,
        searchKey: trimmed.toLowerCase(),
        createdBy: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast.success('Saved to library');
      onClose();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[saveToLibrary] failed', err);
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
        className={cn(
          'w-full max-w-lg rounded-lg border bg-card text-card-foreground shadow-lg'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Save to Operations Library</h2>
            <p className="text-xs text-muted-foreground">
              This operation will be reusable across all your styles.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Operation name *</Label>
            <Input
              id="name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Attach front yoke"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description (optional)</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Method notes, e.g. flat-felled seam, 4-thread overlock"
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
              <Select
                id="seamType"
                value={seamTypeId}
                onChange={(e) => setSeamTypeId(e.target.value)}
              >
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

          <div className="rounded-md border bg-muted/40 p-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">SMV being saved</span>
              <span className="font-display text-lg font-bold tabular-nums">{defaults.smv.toFixed(4)} min</span>
            </div>
            <div className="text-xs text-muted-foreground">
              Method: {defaults.smvMethod.replace('_', ' ')}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save to library
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
