'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { fmtNumber, cn } from '@/lib/utils';
import {
  Lock,
  Play,
  Square,
  Plus,
  Trash2,
  Flag,
  RotateCcw,
  CheckCircle2,
  Timer,
} from 'lucide-react';
import {
  summarizeObservations,
  autoFlagOutliers,
} from '@/lib/ie-engine/time-study';
import type {
  Style,
  OperationBulletin,
  ProductionObservation,
} from '@/types';

interface ObOperation {
  id: string;
  sequence: number;
  description: string;
  smv: number;
}

export default function TimeStudyPage() {
  const { tenant, user, hasPermission } = useAuthStore();
  const canRead = hasPermission('reports.read');
  const canWrite = hasPermission('smv.write') || hasPermission('reports.export');

  const [styles, setStyles] = useState<Style[]>([]);
  const [styleId, setStyleId] = useState('');
  const [obs, setObs] = useState<OperationBulletin[]>([]);
  const [selectedObId, setSelectedObId] = useState('');
  const [operations, setOperations] = useState<ObOperation[]>([]);
  const [operationId, setOperationId] = useState('');
  const [mode, setMode] = useState<'manual' | 'stopwatch'>('manual');

  // Active session
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [observations, setObservationsState] = useState<ProductionObservation[]>([]);

  // Manual entry form
  const [operatorEpf, setOperatorEpf] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [cycleSeconds, setCycleSeconds] = useState('');

  // Stopwatch state
  const [stopwatchRunning, setStopwatchRunning] = useState(false);
  const [stopwatchStart, setStopwatchStart] = useState<number | null>(null);
  const [stopwatchDisplay, setStopwatchDisplay] = useState(0);
  const stopwatchRef = useRef<number | null>(null);

  // Subscribe to styles
  useEffect(() => {
    if (!tenant) return;
    const unsub = onSnapshot(
      query(collection(firestore(), COLLECTIONS.styles(tenant.id)), orderBy('styleNumber')),
      (snap) => {
        setStyles(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Style))
            .filter((s) => !s.deletedAt)
        );
      }
    );
    return () => unsub();
  }, [tenant]);

  // Load OBs for selected style
  useEffect(() => {
    if (!tenant || !styleId) {
      setObs([]);
      setSelectedObId('');
      return;
    }
    (async () => {
      const snap = await getDocs(
        query(
          collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
          orderBy('version', 'desc')
        )
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as OperationBulletin))
        .filter((o) => (o as unknown as { styleId?: string }).styleId === styleId);
      setObs(list);
      const approved = list.find((o) => o.status === 'approved');
      setSelectedObId(approved?.id ?? list[0]?.id ?? '');
    })();
  }, [tenant, styleId]);

  // Load operations for selected OB
  useEffect(() => {
    if (!tenant || !selectedObId) {
      setOperations([]);
      setOperationId('');
      return;
    }
    (async () => {
      const snap = await getDocs(
        query(
          collection(
            firestore(),
            `${COLLECTIONS.operationBulletins(tenant.id)}/${selectedObId}/operations`
          ),
          orderBy('sequence', 'asc')
        )
      );
      const ops = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ObOperation));
      setOperations(ops);
      setOperationId('');
    })();
  }, [tenant, selectedObId]);

  // When session changes, subscribe to its observations
  useEffect(() => {
    if (!tenant || !sessionId) {
      setObservationsState([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(firestore(), COLLECTIONS.productionObservations(tenant.id, sessionId)),
        orderBy('recordedAt', 'asc')
      ),
      (snap) => {
        setObservationsState(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductionObservation))
        );
      }
    );
    return () => unsub();
  }, [tenant, sessionId]);

  // Stopwatch tick
  useEffect(() => {
    if (!stopwatchRunning || stopwatchStart == null) return;
    const tick = () => {
      setStopwatchDisplay((Date.now() - stopwatchStart) / 1000);
      stopwatchRef.current = requestAnimationFrame(tick);
    };
    stopwatchRef.current = requestAnimationFrame(tick);
    return () => {
      if (stopwatchRef.current != null) cancelAnimationFrame(stopwatchRef.current);
    };
  }, [stopwatchRunning, stopwatchStart]);

  // Selected operation details
  const selectedOp = useMemo(
    () => operations.find((o) => o.id === operationId) ?? null,
    [operations, operationId]
  );

  // Live summary
  const summary = useMemo(() => {
    if (!selectedOp) return null;
    return summarizeObservations(observations, selectedOp.smv);
  }, [observations, selectedOp]);

  const ensureSession = async (): Promise<string | null> => {
    if (sessionId) return sessionId;
    if (!tenant || !user || !selectedOp || !styleId || !selectedObId) {
      toast.error('Select style, OB, and operation first');
      return null;
    }
    const style = styles.find((s) => s.id === styleId);
    try {
      const payload = {
        tenantId: tenant.id,
        styleId,
        styleNumber: style?.styleNumber ?? '',
        obId: selectedObId,
        operationId: selectedOp.id,
        operationDescription: selectedOp.description,
        targetSmv: selectedOp.smv,
        supervisorId: user.id,
        supervisorName: user.displayName ?? user.email,
        mode,
        status: 'in_progress',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(
        collection(firestore(), COLLECTIONS.productionSessions(tenant.id)),
        payload
      );
      setSessionId(ref.id);
      toast.success('Time study session started');
      return ref.id;
    } catch (err) {
      console.error('[time study] create session failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to start session');
      return null;
    }
  };

  const recordObservation = async (seconds: number) => {
    if (!tenant) return;
    if (!operatorEpf.trim()) {
      toast.error('Enter operator EPF first');
      return;
    }
    if (seconds <= 0 || Number.isNaN(seconds)) {
      toast.error('Invalid cycle time');
      return;
    }
    const sid = await ensureSession();
    if (!sid) return;
    try {
      await addDoc(collection(firestore(), COLLECTIONS.productionObservations(tenant.id, sid)), {
        operatorEpf: operatorEpf.trim(),
        operatorName: operatorName.trim() || null,
        cycleTimeSeconds: seconds,
        excluded: false,
        recordedAt: serverTimestamp(),
      });
      setCycleSeconds('');
      toast.success(`Recorded ${seconds.toFixed(2)}s`);
    } catch (err) {
      console.error('[time study] record failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to record');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void recordObservation(parseFloat(cycleSeconds));
  };

  const handleStopwatchStart = () => {
    setStopwatchStart(Date.now());
    setStopwatchDisplay(0);
    setStopwatchRunning(true);
  };

  const handleStopwatchLap = () => {
    if (!stopwatchStart) return;
    const elapsed = (Date.now() - stopwatchStart) / 1000;
    void recordObservation(elapsed);
    // Reset for next cycle
    setStopwatchStart(Date.now());
    setStopwatchDisplay(0);
  };

  const handleStopwatchStop = () => {
    setStopwatchRunning(false);
    setStopwatchStart(null);
    setStopwatchDisplay(0);
  };

  const toggleExclude = async (obs: ProductionObservation) => {
    if (!tenant || !sessionId) return;
    try {
      await updateDoc(
        doc(firestore(), COLLECTIONS.productionObservations(tenant.id, sessionId), obs.id),
        {
          excluded: !obs.excluded,
          excludeReason: !obs.excluded ? 'Manually excluded' : null,
        }
      );
    } catch (err) {
      console.error('[exclude] failed', err);
      toast.error('Failed to update');
    }
  };

  const autoFlagAll = () => {
    const flagged = autoFlagOutliers(observations);
    if (!tenant || !sessionId || flagged.size === 0) {
      toast.info(flagged.size === 0 ? 'No outliers detected' : 'Session not started');
      return;
    }
    (async () => {
      for (const obs of observations) {
        if (flagged.has(obs.id) && !obs.excluded) {
          await updateDoc(
            doc(firestore(), COLLECTIONS.productionObservations(tenant.id, sessionId), obs.id),
            { excluded: true, excludeReason: 'Auto-flagged (>2σ)' }
          );
        }
      }
      toast.success(`Flagged ${flagged.size} outlier(s)`);
    })();
  };

  const completeSession = async () => {
    if (!tenant || !sessionId || !summary) return;
    try {
      await updateDoc(
        doc(firestore(), COLLECTIONS.productionSessions(tenant.id), sessionId),
        {
          status: 'completed',
          summary,
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      );
      toast.success('Session completed');
      // Reset for next session
      setSessionId(null);
      setOperatorEpf('');
      setOperatorName('');
      setCycleSeconds('');
    } catch (err) {
      console.error('[complete] failed', err);
      toast.error('Failed to complete');
    }
  };

  if (!canRead) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No access</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight flex items-center gap-2">
          <Timer className="h-7 w-7 text-accent" /> Time Study
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record cycle observations against an approved Operation Bulletin. Observed times do not
          overwrite the OB's planned SMV.
        </p>
      </div>

      {/* Selection */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Style</Label>
              <Select value={styleId} onChange={(e) => setStyleId(e.target.value)} disabled={!!sessionId}>
                <option value="">— Select —</option>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.styleNumber}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">OB version</Label>
              <Select
                value={selectedObId}
                onChange={(e) => setSelectedObId(e.target.value)}
                disabled={!!sessionId || obs.length === 0}
              >
                <option value="">— Select —</option>
                {obs.map((o) => {
                  const data = o as unknown as { version?: number; status?: string };
                  return (
                    <option key={o.id} value={o.id}>
                      v{data.version ?? 1} — {data.status ?? 'draft'}
                    </option>
                  );
                })}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Operation</Label>
              <Select
                value={operationId}
                onChange={(e) => setOperationId(e.target.value)}
                disabled={!!sessionId || operations.length === 0}
              >
                <option value="">— Select —</option>
                {operations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.sequence}. {o.description}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Mode</Label>
              <div className="inline-flex rounded-md border bg-background p-0.5 w-full">
                <button
                  type="button"
                  onClick={() => setMode('manual')}
                  disabled={!!sessionId}
                  className={cn(
                    'flex-1 rounded px-2 py-1.5 text-xs font-medium',
                    mode === 'manual'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground'
                  )}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setMode('stopwatch')}
                  disabled={!!sessionId}
                  className={cn(
                    'flex-1 rounded px-2 py-1.5 text-xs font-medium',
                    mode === 'stopwatch'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground'
                  )}
                >
                  Stopwatch
                </button>
              </div>
            </div>
          </div>

          {selectedOp && (
            <div className="mt-3 rounded-md bg-muted/30 p-3 text-xs">
              <span className="text-muted-foreground">Target SMV:</span>{' '}
              <span className="font-mono font-medium">{fmtNumber(selectedOp.smv, 4)} min</span>{' '}
              <span className="text-muted-foreground">
                ({fmtNumber(selectedOp.smv * 60, 2)} sec)
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedOp && canWrite && (
        <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
          {/* Entry panel */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {mode === 'manual' ? 'Record observation' : 'Stopwatch'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="epf" className="text-xs">EPF Number *</Label>
                  <Input
                    id="epf"
                    value={operatorEpf}
                    onChange={(e) => setOperatorEpf(e.target.value)}
                    placeholder="e.g. 12345"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="opname" className="text-xs">Operator name</Label>
                  <Input
                    id="opname"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
              </div>

              {mode === 'manual' ? (
                <form onSubmit={handleManualSubmit} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="seconds" className="text-xs">Cycle time (seconds)</Label>
                    <div className="flex gap-2">
                      <Input
                        id="seconds"
                        type="number"
                        step="0.01"
                        min="0"
                        value={cycleSeconds}
                        onChange={(e) => setCycleSeconds(e.target.value)}
                        className="tabular-nums"
                        placeholder="e.g. 5.4"
                      />
                      <Button type="submit">
                        <Plus className="h-4 w-4" /> Record
                      </Button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-md border bg-muted/30 p-6 text-center">
                    <div className="font-display text-5xl font-bold tabular-nums">
                      {stopwatchDisplay.toFixed(2)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">seconds</div>
                  </div>
                  <div className="flex gap-2">
                    {!stopwatchRunning ? (
                      <Button onClick={handleStopwatchStart} className="flex-1">
                        <Play className="h-4 w-4" /> Start
                      </Button>
                    ) : (
                      <>
                        <Button onClick={handleStopwatchLap} className="flex-1" variant="outline">
                          <Flag className="h-4 w-4" /> Lap & record
                        </Button>
                        <Button onClick={handleStopwatchStop} variant="ghost">
                          <Square className="h-4 w-4" /> Stop
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {sessionId && (
                <div className="flex gap-2 border-t pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={autoFlagAll}
                    disabled={observations.length < 5}
                  >
                    <Flag className="h-3.5 w-3.5" /> Auto-flag outliers
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={completeSession}
                    disabled={!summary || summary.validObservationCount === 0}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Complete session
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Observations + stats */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Observations</CardTitle>
              {summary && (
                <div className="text-xs text-muted-foreground">
                  {summary.validObservationCount} valid / {summary.observationCount} total
                </div>
              )}
            </CardHeader>
            <CardContent className="p-0">
              {observations.length === 0 ? (
                <div className="grid place-items-center gap-2 p-8 text-center">
                  <p className="text-sm font-medium">No observations yet</p>
                  <p className="text-xs text-muted-foreground">
                    Record the first cycle to start a session.
                  </p>
                </div>
              ) : (
                <div className="overflow-y-auto max-h-96">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 uppercase tracking-wider text-muted-foreground sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left">#</th>
                        <th className="px-3 py-2 text-left">EPF</th>
                        <th className="px-3 py-2 text-right">Cycle (s)</th>
                        <th className="px-3 py-2 text-right">vs target</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {observations.map((obs, i) => {
                        const targetSec = (selectedOp?.smv ?? 0) * 60;
                        const variance =
                          targetSec > 0
                            ? ((obs.cycleTimeSeconds - targetSec) / targetSec) * 100
                            : 0;
                        return (
                          <tr
                            key={obs.id}
                            className={cn(
                              'border-t hover:bg-muted/20',
                              obs.excluded && 'opacity-50'
                            )}
                          >
                            <td className="px-3 py-1.5 font-mono">{i + 1}</td>
                            <td className="px-3 py-1.5">
                              <div>{obs.operatorEpf}</div>
                              {obs.operatorName && (
                                <div className="text-[10px] text-muted-foreground">
                                  {obs.operatorName}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums font-medium">
                              {obs.cycleTimeSeconds.toFixed(2)}
                              {obs.excluded && (
                                <span className="ml-1 text-[10px] uppercase">excluded</span>
                              )}
                            </td>
                            <td
                              className={cn(
                                'px-3 py-1.5 text-right tabular-nums text-xs',
                                variance > 10 && 'text-destructive',
                                variance < -10 && 'text-green-600 dark:text-green-400'
                              )}
                            >
                              {variance > 0 ? '+' : ''}
                              {variance.toFixed(1)}%
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => toggleExclude(obs)}
                              >
                                {obs.excluded ? (
                                  <RotateCcw className="h-3 w-3" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Summary */}
      {summary && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Statistics</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-5">
              <Stat label="Mean cycle" value={`${summary.meanSeconds.toFixed(2)} s`} />
              <Stat label="Std deviation" value={`${summary.stdDevSeconds.toFixed(2)} s`} />
              <Stat
                label="CV %"
                value={`${(summary.coefficientOfVariation * 100).toFixed(1)}%`}
                tone={summary.coefficientOfVariation > 0.1 ? 'warning' : 'default'}
              />
              <Stat
                label="Observed SMV"
                value={`${summary.observedSmvMinutes.toFixed(4)} min`}
              />
              <Stat
                label="Efficiency"
                value={`${(summary.efficiency * 100).toFixed(1)}%`}
                tone={summary.efficiency >= 1 ? 'good' : 'warning'}
              />
            </div>
            {summary.coefficientOfVariation > 0.1 && (
              <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
                High variance detected (CV {(summary.coefficientOfVariation * 100).toFixed(1)}%).
                IE best practice: take more observations or investigate method consistency.
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: 'default' | 'good' | 'warning';
}) {
  return (
    <div className="rounded-md border bg-muted/30 p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-1 font-display text-xl font-bold tabular-nums',
          tone === 'good' && 'text-green-600 dark:text-green-400',
          tone === 'warning' && 'text-amber-600 dark:text-amber-400'
        )}
      >
        {value}
      </div>
    </div>
  );
}
