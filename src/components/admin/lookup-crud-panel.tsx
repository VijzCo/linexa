'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLookupCollection, type LookupItem } from '@/lib/hooks/use-lookup';
import { useAuthStore } from '@/lib/stores/auth-store';
import { InlineLoader } from '@/components/shared/loaders';
import { Loader2, Pencil, Trash2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LookupCrudPanelProps {
  title: string;
  description: string;
  /** Function that produces the Firestore collection path for the tenant */
  collectionPathFn: (tenantId: string) => string;
  /** Required permission to write (defaults to settings.write) */
  writePermission?: 'settings.write' | 'styles.write' | 'smv.write';
  /** If true, the item supports `active: boolean`. Default true. */
  hasActive?: boolean;
  /** Field label override — e.g. "Buyer name" instead of "Name" */
  nameLabel?: string;
  /** Example placeholder for the name field */
  namePlaceholder?: string;
}

export function LookupCrudPanel({
  title,
  description,
  collectionPathFn,
  writePermission = 'settings.write',
  hasActive = true,
  nameLabel = 'Name',
  namePlaceholder,
}: LookupCrudPanelProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canWrite = hasPermission(writePermission);
  const { items, loading, create, update, remove } = useLookupCollection(collectionPathFn);
  const [editing, setEditing] = useState<LookupItem | 'new' | null>(null);

  const handleDelete = async (item: LookupItem) => {
    if (!confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    try {
      await remove(item.id);
      toast.success('Deleted');
    } catch (err) {
      console.error('[lookup delete] failed', err);
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" /> New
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
            <p className="text-sm font-medium">No entries</p>
            <p className="text-xs text-muted-foreground">
              {canWrite ? 'Click "New" to add the first one.' : 'Nothing here yet.'}
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {items.map((item) => (
              <div key={item.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn('font-medium', !item.active && hasActive && 'text-muted-foreground line-through')}>
                      {item.name}
                    </span>
                    {hasActive && !item.active && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                        inactive
                      </span>
                    )}
                  </div>
                  {item.description && (
                    <div className="mt-0.5 text-xs text-muted-foreground">{item.description}</div>
                  )}
                </div>
                {canWrite && (
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setEditing(item)}
                      aria-label="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() => handleDelete(item)}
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

      {editing && (
        <LookupEditor
          item={editing === 'new' ? null : editing}
          nameLabel={nameLabel}
          namePlaceholder={namePlaceholder}
          hasActive={hasActive}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            try {
              if (editing === 'new') {
                await create(data);
                toast.success('Created');
              } else {
                await update(editing.id, data);
                toast.success('Updated');
              }
              setEditing(null);
            } catch (err) {
              console.error('[lookup save] failed', err);
              toast.error(err instanceof Error ? err.message : 'Failed to save');
            }
          }}
        />
      )}
    </div>
  );
}

interface LookupEditorProps {
  item: LookupItem | null;
  nameLabel: string;
  namePlaceholder?: string;
  hasActive: boolean;
  onClose: () => void;
  onSave: (data: Omit<LookupItem, 'id'>) => Promise<void>;
}

function LookupEditor({
  item,
  nameLabel,
  namePlaceholder,
  hasActive,
  onClose,
  onSave,
}: LookupEditorProps) {
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [active, setActive] = useState(item?.active ?? true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1) {
      toast.error(`${nameLabel} is required`);
      return;
    }
    setSaving(true);
    const data: Omit<LookupItem, 'id'> = {
      name: trimmed,
      description: description.trim() || undefined,
    };
    if (hasActive) data.active = active;
    await onSave(data);
    setSaving(false);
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
            {item ? 'Edit' : 'New entry'}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">{nameLabel} *</Label>
            <Input
              id="name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={namePlaceholder}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional"
            />
          </div>
          {hasActive && (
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
          )}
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
