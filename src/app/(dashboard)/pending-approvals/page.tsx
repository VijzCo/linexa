'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection,
  onSnapshot,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InlineLoader } from '@/components/shared/loaders';
import { fmtNumber } from '@/lib/utils';
import { CheckCircle2, XCircle, FileText, Loader2 } from 'lucide-react';
import { approveObCallable, rejectObCallable } from '@/lib/hooks/use-ob-actions';

export default function PendingApprovalsPage() {
  const router = useRouter();
  const { tenant, hasPermission } = useAuthStore();
  const canApprove = hasPermission('ob.approve');

  const [pending, setPending] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [rejectingOb, setRejectingOb] = useState<any | null>(null);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
      where('status', '==', 'pending_approval'),
      orderBy('updatedAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPending(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.error('[pending] read failed', err);
        toast.error('Failed to load pending approvals');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant]);

  const handleApprove = async (obId: string) => {
    if (!tenant) return;
    setActingOn(obId);
    try {
      await approveObCallable(tenant.id, obId);
      toast.success('Operation Bulletin approved');
    } catch (err: any) {
      console.error('[approve] failed', err);
      toast.error(err?.message ?? 'Approval failed');
    } finally {
      setActingOn(null);
    }
  };

  if (!canApprove) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <p className="font-medium">You don't have approval permission</p>
          <p className="text-sm text-muted-foreground">
            Only IE Managers and Factory Admins can approve Operation Bulletins.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          Pending Approvals
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Operation Bulletins waiting for your review.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8">
              <InlineLoader message="Loading…" />
            </div>
          ) : pending.length === 0 ? (
            <div className="grid place-items-center gap-3 p-12 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-green-500/10 text-green-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <p className="font-medium">No pending approvals</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  All caught up. Bulletins that need your review will appear here.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {pending.map((ob) => {
                const acting = actingOn === ob.id;
                const submitted = ob.updatedAt?.toDate?.();
                return (
                  <div key={ob.id} className="flex items-center gap-4 p-4">
                    <div className="grid h-10 w-10 place-items-center rounded bg-amber-500/10 text-amber-600">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        className="text-left"
                        onClick={() => router.push(`/operation-bulletin?obId=${ob.id}`)}
                      >
                        <div className="font-display font-semibold hover:underline">
                          {ob.styleNumber}{' '}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">
                            v{ob.version ?? 1}
                          </span>
                        </div>
                        <div className="truncate text-sm text-muted-foreground">
                          {ob.styleDescription}
                        </div>
                      </button>
                    </div>
                    <div className="hidden text-right text-xs sm:block">
                      <div className="text-muted-foreground">Operations</div>
                      <div className="mt-0.5 font-mono tabular-nums">
                        {ob.totals?.operationCount ?? 0}
                      </div>
                    </div>
                    <div className="hidden text-right text-xs sm:block">
                      <div className="text-muted-foreground">SMV</div>
                      <div className="mt-0.5 font-mono tabular-nums">
                        {fmtNumber(ob.totals?.totalSmv ?? 0, 3)}
                      </div>
                    </div>
                    <div className="hidden text-right text-xs sm:block">
                      <div className="text-muted-foreground">Submitted</div>
                      <div className="mt-0.5">
                        {submitted ? submitted.toLocaleDateString() : '—'}
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRejectingOb(ob)}
                        disabled={acting}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleApprove(ob.id)}
                        disabled={acting}
                      >
                        {acting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {rejectingOb && (
        <RejectDialog
          ob={rejectingOb}
          onClose={() => setRejectingOb(null)}
          onRejected={() => {
            setRejectingOb(null);
            toast.success('Returned to draft');
          }}
        />
      )}
    </div>
  );
}

function RejectDialog({
  ob,
  onClose,
  onRejected,
}: {
  ob: any;
  onClose: () => void;
  onRejected: () => void;
}) {
  const { tenant } = useAuthStore();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setSubmitting(true);
    try {
      await rejectObCallable(tenant.id, ob.id, reason);
      onRejected();
    } catch (err: any) {
      console.error('[reject] failed', err);
      toast.error(err?.message ?? 'Rejection failed');
    } finally {
      setSubmitting(false);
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
        className="w-full max-w-md rounded-lg border bg-card text-card-foreground shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b p-4">
          <h2 className="font-display text-lg font-semibold">Reject and return to draft</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {ob.styleNumber} — v{ob.version ?? 1}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-4">
          <div className="space-y-1.5">
            <label htmlFor="reason" className="text-sm font-medium">
              Reason (optional)
            </label>
            <textarea
              id="reason"
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              placeholder="What needs to change before this can be approved?"
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="text-xs text-muted-foreground">
              The IE Officer will see this when they reopen the bulletin.
            </p>
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Send back to draft
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
