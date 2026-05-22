'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { cn } from '@/lib/utils';
import type { LibraryOperation } from '@/types';
import { Plus, Search } from 'lucide-react';

interface OperationPickerProps {
  /** Current text in the field — used as both the search term and the chosen value */
  value: string;
  /** Called when text changes (typing in the box) */
  onChange: (value: string) => void;
  /**
   * Called when a library operation is selected. The parent receives the
   * full library op so it can auto-fill machine type, SMV, and other fields.
   */
  onPickLibraryOperation: (op: LibraryOperation) => void;
  placeholder?: string;
  className?: string;
  /** Disable the picker (read-only mode) */
  disabled?: boolean;
}

/**
 * Combobox that searches the tenant's operations library.
 *
 * UX:
 *   - Type to filter (matches on name, description, machine type)
 *   - Click a result to fill the field and auto-fill the parent's other fields
 *   - "Create new" sits at the top of the dropdown — keeps the typed text
 *     in the field but signals to the parent that this is a free-text entry
 */
export function OperationPicker({
  value,
  onChange,
  onPickLibraryOperation,
  placeholder = 'Search library or type new…',
  className,
  disabled,
}: OperationPickerProps) {
  const tenant = useAuthStore((s) => s.tenant);
  const [operations, setOperations] = useState<LibraryOperation[]>([]);
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Subscribe to library (a small library is fine to keep in memory;
  // for thousands of ops, switch to a server-side prefix query)
  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.libraryOperations(tenant.id)),
      orderBy('useCount', 'desc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setOperations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as LibraryOperation)));
    });
    return () => unsub();
  }, [tenant]);

  // Filter to top 8 best matches
  const matches = useMemo(() => {
    const term = value.trim().toLowerCase();
    if (!term) return operations.slice(0, 8);
    return operations
      .filter((op) => {
        return (
          op.name.toLowerCase().includes(term) ||
          op.description?.toLowerCase().includes(term) ||
          op.machineType.toLowerCase().includes(term)
        );
      })
      .slice(0, 8);
  }, [operations, value]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Reset highlight when matches change
  useEffect(() => {
    setHighlightIdx(0);
  }, [value, matches.length]);

  const handlePick = (op: LibraryOperation) => {
    onChange(op.name);
    onPickLibraryOperation(op);
    setOpen(false);
    // blur to feel like a confirmed selection
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && matches[highlightIdx]) {
      e.preventDefault();
      handlePick(matches[highlightIdx]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className={cn('relative', className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className={cn(
            'h-8 w-full rounded-md border border-input bg-background pl-7 pr-2 text-xs',
            'ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            'disabled:cursor-not-allowed disabled:opacity-50'
          )}
        />
      </div>

      {open && !disabled && (
        <div
          className={cn(
            'absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-lg'
          )}
        >
          {/* Create-new option — only when user has typed something not in library */}
          {value.trim().length >= 2 &&
            !operations.some((o) => o.name.toLowerCase() === value.trim().toLowerCase()) && (
              <button
                type="button"
                className="flex w-full items-center gap-2 border-b px-3 py-2 text-left text-xs hover:bg-accent/10"
                onMouseDown={(e) => {
                  // mousedown not click — blur fires before click and would close us
                  e.preventDefault();
                  setOpen(false);
                  inputRef.current?.blur();
                }}
              >
                <Plus className="h-3.5 w-3.5 text-accent" />
                <span>
                  Create &ldquo;<strong className="font-semibold">{value.trim()}</strong>&rdquo; as new operation
                </span>
              </button>
            )}

          {matches.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-muted-foreground">
              {operations.length === 0
                ? 'Your library is empty. Save operations from the SMV Calculator to build it up.'
                : 'No matches — keep typing to create a new operation.'}
            </div>
          ) : (
            matches.map((op, i) => (
              <button
                type="button"
                key={op.id}
                className={cn(
                  'flex w-full items-center justify-between px-3 py-2 text-left text-xs',
                  i === highlightIdx ? 'bg-accent/10' : 'hover:bg-accent/5'
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handlePick(op);
                }}
                onMouseEnter={() => setHighlightIdx(i)}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{op.name}</div>
                  {op.description && (
                    <div className="truncate text-muted-foreground">{op.description}</div>
                  )}
                </div>
                <div className="ml-3 flex flex-col items-end gap-0.5 whitespace-nowrap">
                  <div className="font-mono text-[10px] text-muted-foreground">{op.machineType}</div>
                  <div className="font-mono text-xs tabular-nums">{op.smv.toFixed(3)}</div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
