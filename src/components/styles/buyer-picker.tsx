'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useBuyers, createBuyer } from '@/lib/hooks/use-buyers';
import { cn } from '@/lib/utils';
import type { Buyer } from '@/types';
import { Plus, Search, Check } from 'lucide-react';

interface BuyerPickerProps {
  value: string;
  onChange: (buyerId: string, buyerName: string) => void;
  disabled?: boolean;
}

export function BuyerPicker({ value, onChange, disabled }: BuyerPickerProps) {
  const tenant = useAuthStore((s) => s.tenant);
  const { buyers } = useBuyers();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => buyers.find((b) => b.id === value), [buyers, value]);

  const displayValue = open ? search : selected?.name ?? '';

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return buyers;
    return buyers.filter((b) => b.name.toLowerCase().includes(term));
  }, [buyers, search]);

  const showCreateOption =
    search.trim().length >= 2 &&
    !buyers.some((b) => b.name.toLowerCase() === search.trim().toLowerCase());

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleCreate = async () => {
    if (!tenant) return;
    const name = search.trim();
    if (name.length < 2) return;
    setCreating(true);
    try {
      const id = await createBuyer(tenant.id, name);
      onChange(id, name);
      toast.success(`Created buyer "${name}"`);
      setOpen(false);
      setSearch('');
    } catch (err) {
      console.error('[buyer create] failed', err);
      toast.error('Failed to create buyer');
    } finally {
      setCreating(false);
    }
  };

  const handlePick = (b: Buyer) => {
    onChange(b.id, b.name);
    setOpen(false);
    setSearch('');
    inputRef.current?.blur();
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={displayValue}
          placeholder="Search or create buyer…"
          disabled={disabled}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          className={cn(
            'h-10 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm',
            'ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            'disabled:cursor-not-allowed disabled:opacity-50'
          )}
        />
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-md border bg-popover shadow-lg">
          {showCreateOption && (
            <button
              type="button"
              disabled={creating}
              onMouseDown={(e) => {
                e.preventDefault();
                void handleCreate();
              }}
              className="flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm hover:bg-accent/10"
            >
              <Plus className="h-3.5 w-3.5 text-accent" />
              <span>
                Create &ldquo;<strong>{search.trim()}</strong>&rdquo;
              </span>
            </button>
          )}

          {matches.length === 0 && !showCreateOption ? (
            <div className="px-3 py-3 text-center text-xs text-muted-foreground">
              {buyers.length === 0
                ? 'No buyers yet. Type to create your first one.'
                : 'No match. Type a new name to create.'}
            </div>
          ) : (
            matches.map((b) => (
              <button
                key={b.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handlePick(b);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent/10"
              >
                <span>{b.name}</span>
                {value === b.id && <Check className="h-3.5 w-3.5 text-accent" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
