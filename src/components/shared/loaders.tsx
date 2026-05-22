'use client';

import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Full-page centered spinner. Use for route-level loading
 * (dashboard layout while auth resolves, lazy-loaded pages).
 */
export function PageLoader({ message }: { message?: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin" />
        {message && <p className="text-sm">{message}</p>}
      </div>
    </div>
  );
}

/**
 * Small inline spinner. Use inside cards or list rows
 * while a section of data is loading.
 */
export function InlineLoader({ message, className }: { message?: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
      <Loader2 className="h-4 w-4 animate-spin" />
      {message && <span>{message}</span>}
    </div>
  );
}

/**
 * Animated placeholder block that matches the size/shape of incoming content.
 * Far better UX than spinners for grids/tables — users see the layout
 * before the data arrives.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-muted', className)} />;
}

/**
 * Preset: a row of stat cards (use in dashboard KPI grid while data loads)
 */
export function StatCardSkeleton() {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-7 rounded" />
      </div>
      <Skeleton className="mt-3 h-9 w-32" />
      <Skeleton className="mt-2 h-3 w-20" />
    </div>
  );
}

/**
 * Preset: a table row skeleton
 */
export function TableRowSkeleton({ columns = 5 }: { columns?: number }) {
  return (
    <tr className="border-t">
      {Array.from({ length: columns }).map((_, i) => (
        <td key={i} className="p-2">
          <Skeleton className="h-6 w-full" />
        </td>
      ))}
    </tr>
  );
}
