'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InlineLoader } from '@/components/shared/loaders';
import { OperationBulletinEditor } from '@/components/ob/operation-bulletin-editor';
import { useObList } from '@/lib/hooks/use-operation-bulletins';
import { fmtNumber } from '@/lib/utils';
import { FileText, Plus, ChevronRight } from 'lucide-react';

export default function OperationBulletinPage() {
  return (
    <Suspense fallback={<InlineLoader message="Loading…" />}>
      <ObContent />
    </Suspense>
  );
}

function ObContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const showEditor = searchParams.has('obId') || searchParams.get('mode') === 'new';

  if (showEditor) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/operation-bulletin')}
            >
              ← Back to list
            </Button>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Operation Bulletin
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Build the per-style production sequence. SMVs roll up automatically — this is
              the source of truth for costing and line balancing.
            </p>
          </div>
        </div>
        <OperationBulletinEditor />
      </div>
    );
  }

  return <OperationBulletinList />;
}

function OperationBulletinList() {
  const router = useRouter();
  const { bulletins, loading } = useObList();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Operation Bulletins
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            All saved bulletins across your factories.
          </p>
        </div>
        <Button onClick={() => router.push('/operation-bulletin?mode=new')}>
          <Plus className="h-4 w-4" /> New bulletin
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8">
              <InlineLoader message="Loading bulletins…" />
            </div>
          ) : bulletins.length === 0 ? (
            <div className="grid place-items-center gap-3 p-12 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-accent/10 text-accent">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <p className="font-medium">No bulletins yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Create your first Operation Bulletin to get started.
                </p>
              </div>
              <Button
                size="sm"
                className="mt-2"
                onClick={() => router.push('/operation-bulletin?mode=new')}
              >
                <Plus className="h-4 w-4" /> New bulletin
              </Button>
            </div>
          ) : (
            <div className="divide-y">
              {bulletins.map((ob) => {
                const data = ob as unknown as {
                  id: string;
                  styleNumber?: string;
                  styleDescription?: string;
                  status: string;
                  totals?: { operationCount?: number; totalSmv?: number };
                  updatedAt?: { toDate?: () => Date };
                };
                const updated = data.updatedAt?.toDate?.();
                return (
                  <button
                    key={data.id}
                    onClick={() => router.push(`/operation-bulletin?obId=${data.id}`)}
                    className="flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-muted/30"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-3">
                        <span className="font-display font-semibold">
                          {data.styleNumber || '(no style)'}
                        </span>
                        <StatusBadge status={data.status} />
                      </div>
                      <div className="mt-0.5 truncate text-sm text-muted-foreground">
                        {data.styleDescription || '—'}
                      </div>
                    </div>
                    <div className="flex items-center gap-6 text-right text-xs">
                      <div>
                        <div className="text-muted-foreground">Operations</div>
                        <div className="mt-0.5 font-mono tabular-nums">
                          {data.totals?.operationCount ?? 0}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Total SMV</div>
                        <div className="mt-0.5 font-mono tabular-nums">
                          {fmtNumber(data.totals?.totalSmv ?? 0, 3)}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Updated</div>
                        <div className="mt-0.5">
                          {updated ? updated.toLocaleDateString() : '—'}
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-muted text-muted-foreground',
    pending_approval: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    approved: 'bg-green-500/15 text-green-700 dark:text-green-400',
    archived: 'bg-muted text-muted-foreground',
  };
  const labels: Record<string, string> = {
    draft: 'Draft',
    pending_approval: 'Pending Approval',
    approved: 'Approved',
    archived: 'Archived',
  };
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
        styles[status] ?? styles.draft
      }`}
    >
      {labels[status] ?? status}
    </span>
  );
}
