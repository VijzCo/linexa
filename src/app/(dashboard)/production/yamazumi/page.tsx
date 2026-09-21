'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { InlineLoader } from '@/components/shared/loaders';
import { fmtNumber, cn } from '@/lib/utils';
import { Lock, BarChart3 } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
  Cell,
  LabelList,
} from 'recharts';
import { summarizeObservations } from '@/lib/ie-engine/time-study';
import type {
  Style,
  OperationBulletin,
  ProductionSession,
  ProductionObservation,
} from '@/types';

interface ObOperation {
  id: string;
  sequence: number;
  description: string;
  smv: number;
}

interface YamazumiRow {
  operationId: string;
  sequence: number;
  description: string;
  short: string;
  targetSeconds: number;
  observedSeconds: number | null;
  observationCount: number;
  efficiency: number | null;
  /** Color encoding based on variance */
  status: 'above_takt' | 'below_takt' | 'no_data';
}

export default function YamazumiPage() {
  const { tenant, hasPermission } = useAuthStore();
  const canRead = hasPermission('reports.read');

  const [styles, setStyles] = useState<Style[]>([]);
  const [styleId, setStyleId] = useState('');
  const [obs, setObs] = useState<OperationBulletin[]>([]);
  const [selectedObId, setSelectedObId] = useState('');
  const [operations, setOperations] = useState<ObOperation[]>([]);
  const [sessions, setSessions] = useState<ProductionSession[]>([]);
  const [observationsBySession, setObservationsBySession] = useState<
    Map<string, ProductionObservation[]>
  >(new Map());
  const [taktSeconds, setTaktSeconds] = useState('15');
  const [loading, setLoading] = useState(false);

  // Styles
  useEffect(() => {
    if (!tenant) return;
    (async () => {
      const snap = await getDocs(
        query(collection(firestore(), COLLECTIONS.styles(tenant.id)), orderBy('styleNumber'))
      );
      setStyles(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Style))
          .filter((s) => !s.deletedAt)
      );
    })();
  }, [tenant]);

  // OBs for style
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

  // Operations + sessions + observations for selected OB
  useEffect(() => {
    if (!tenant || !selectedObId) {
      setOperations([]);
      setSessions([]);
      setObservationsBySession(new Map());
      return;
    }
    setLoading(true);
    (async () => {
      try {
        const opsSnap = await getDocs(
          query(
            collection(
              firestore(),
              `${COLLECTIONS.operationBulletins(tenant.id)}/${selectedObId}/operations`
            ),
            orderBy('sequence', 'asc')
          )
        );
        const ops = opsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ObOperation));
        setOperations(ops);

        // Load sessions for this OB
        const sessionsSnap = await getDocs(
          query(
            collection(firestore(), COLLECTIONS.productionSessions(tenant.id)),
            where('obId', '==', selectedObId)
          )
        );
        const sessionList = sessionsSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as ProductionSession)
        );
        setSessions(sessionList);

        // Load observations for each session in parallel
        const obsMap = new Map<string, ProductionObservation[]>();
        await Promise.all(
          sessionList.map(async (s) => {
            const obsSnap = await getDocs(
              collection(firestore(), COLLECTIONS.productionObservations(tenant.id, s.id))
            );
            obsMap.set(
              s.id,
              obsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductionObservation))
            );
          })
        );
        setObservationsBySession(obsMap);
      } catch (err) {
        console.error('[yamazumi] load failed', err);
        toast.error('Failed to load data');
      } finally {
        setLoading(false);
      }
    })();
  }, [tenant, selectedObId]);

  // Build Yamazumi rows
  const rows: YamazumiRow[] = useMemo(() => {
    const takt = parseFloat(taktSeconds) || 0;
    return operations.map((op) => {
      const targetSec = op.smv * 60;

      // Find sessions for this operation, gather all valid observations
      const relevantSessions = sessions.filter((s) => s.operationId === op.id);
      const allObs: ProductionObservation[] = [];
      for (const s of relevantSessions) {
        allObs.push(...(observationsBySession.get(s.id) ?? []));
      }

      let observedSec: number | null = null;
      let efficiency: number | null = null;
      const stats = allObs.length > 0 ? summarizeObservations(allObs, op.smv) : null;
      if (stats) {
        observedSec = stats.meanSeconds;
        efficiency = stats.efficiency;
      }

      let status: YamazumiRow['status'] = 'no_data';
      if (observedSec != null) {
        if (takt > 0) {
          status = observedSec > takt ? 'above_takt' : 'below_takt';
        } else {
          status = 'below_takt';
        }
      }

      return {
        operationId: op.id,
        sequence: op.sequence,
        description: op.description,
        short: `${op.sequence}`,
        targetSeconds: targetSec,
        observedSeconds: observedSec,
        observationCount: allObs.length,
        efficiency,
        status,
      };
    });
  }, [operations, sessions, observationsBySession, taktSeconds]);

  const takt = parseFloat(taktSeconds) || 0;

  // Aggregate stats
  const stats = useMemo(() => {
    const withData = rows.filter((r) => r.observedSeconds != null);
    const aboveTakt = rows.filter((r) => r.status === 'above_takt');
    const totalObserved = withData.reduce((s, r) => s + (r.observedSeconds ?? 0), 0);
    const totalTarget = rows.reduce((s, r) => s + r.targetSeconds, 0);
    return {
      operationsWithData: withData.length,
      totalOperations: rows.length,
      bottlenecks: aboveTakt.length,
      totalObserved,
      totalTarget,
      balanceLoss:
        rows.length > 0 && takt > 0
          ? Math.max(
              0,
              rows.reduce((s, r) => s + (takt - (r.observedSeconds ?? r.targetSeconds)), 0)
            )
          : 0,
    };
  }, [rows, takt]);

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
          <BarChart3 className="h-7 w-7 text-accent" /> Yamazumi Chart
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cycle time per operation with takt-time line. Bars above the line are bottlenecks.
        </p>
      </div>

      {/* Selectors */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Style</Label>
              <Select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
                <option value="">— Select —</option>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.styleNumber} — {s.description.slice(0, 40)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">OB version</Label>
              <Select
                value={selectedObId}
                onChange={(e) => setSelectedObId(e.target.value)}
                disabled={obs.length === 0}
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
              <Label className="text-xs">Takt time (sec)</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                value={taktSeconds}
                onChange={(e) => setTaktSeconds(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedObId && (
        <>
          {/* KPIs */}
          <div className="grid gap-3 md:grid-cols-4">
            <KpiCard
              label="Operations"
              value={`${stats.operationsWithData} / ${stats.totalOperations}`}
              sub="with observations"
            />
            <KpiCard
              label="Bottlenecks"
              value={String(stats.bottlenecks)}
              sub="above takt"
              tone={stats.bottlenecks > 0 ? 'warning' : 'good'}
            />
            <KpiCard
              label="Sum target"
              value={`${fmtNumber(stats.totalTarget, 1)} s`}
              sub="across operations"
            />
            <KpiCard
              label="Sum observed"
              value={`${fmtNumber(stats.totalObserved, 1)} s`}
              sub={
                stats.totalTarget > 0
                  ? `${(((stats.totalObserved - stats.totalTarget) / stats.totalTarget) * 100).toFixed(1)}% vs target`
                  : '—'
              }
            />
          </div>

          {/* Chart */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Yamazumi — Cycle time per operation</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <InlineLoader message="Loading…" />
              ) : rows.length === 0 ? (
                <div className="grid place-items-center p-8 text-center text-sm text-muted-foreground">
                  No operations in this OB.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={rows} margin={{ top: 20, right: 20, left: 0, bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis
                      dataKey="short"
                      label={{ value: 'Operation #', position: 'insideBottom', offset: -5 }}
                      className="text-xs"
                    />
                    <YAxis
                      label={{ value: 'Seconds', angle: -90, position: 'insideLeft' }}
                      className="text-xs"
                    />
                    <Tooltip content={<YamazumiTooltip />} />
                    {takt > 0 && (
                      <ReferenceLine
                        y={takt}
                        stroke="#ef4444"
                        strokeDasharray="5 5"
                        label={{ value: `Takt ${takt}s`, position: 'right', fill: '#ef4444' }}
                      />
                    )}
                    <Bar
                      dataKey={(d: Record<string, unknown>) => {
                        const r = d as unknown as YamazumiRow;
                        return r.observedSeconds ?? r.targetSeconds;
                      }}
                      radius={[4, 4, 0, 0]}
                    >
                      {rows.map((row) => (
                        <Cell
                          key={row.operationId}
                          fill={
                            row.status === 'above_takt'
                              ? '#ef4444'
                              : row.status === 'no_data'
                                ? '#9ca3af'
                                : '#10b981'
                          }
                        />
                      ))}
                      <LabelList
                        dataKey={(d: Record<string, unknown>) => {
                          const r = d as unknown as YamazumiRow;
                          return r.observedSeconds != null
                            ? r.observedSeconds.toFixed(1)
                            : '—';
                        }}
                        position="top"
                        className="text-[10px] fill-current"
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <Legend color="#10b981" label="Below takt" />
                <Legend color="#ef4444" label="Above takt (bottleneck)" />
                <Legend color="#9ca3af" label="No data — showing target" />
              </div>
            </CardContent>
          </Card>

          {/* Detail table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Operation details</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left">#</th>
                      <th className="px-4 py-2 text-left">Operation</th>
                      <th className="px-4 py-2 text-right">Target</th>
                      <th className="px-4 py-2 text-right">Observed</th>
                      <th className="px-4 py-2 text-right">Variance</th>
                      <th className="px-4 py-2 text-right">Efficiency</th>
                      <th className="px-4 py-2 text-right">Obs count</th>
                      <th className="px-4 py-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const variance =
                        r.observedSeconds != null
                          ? ((r.observedSeconds - r.targetSeconds) / r.targetSeconds) * 100
                          : null;
                      return (
                        <tr key={r.operationId} className="border-t hover:bg-muted/20">
                          <td className="px-4 py-2 font-mono">{r.sequence}</td>
                          <td className="px-4 py-2">{r.description}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {r.targetSeconds.toFixed(2)}s
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums font-medium">
                            {r.observedSeconds != null
                              ? `${r.observedSeconds.toFixed(2)}s`
                              : '—'}
                          </td>
                          <td
                            className={cn(
                              'px-4 py-2 text-right tabular-nums',
                              variance != null && variance > 0 && 'text-destructive',
                              variance != null && variance < 0 && 'text-green-600 dark:text-green-400'
                            )}
                          >
                            {variance != null
                              ? `${variance > 0 ? '+' : ''}${variance.toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {r.efficiency != null
                              ? `${(r.efficiency * 100).toFixed(0)}%`
                              : '—'}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {r.observationCount}
                          </td>
                          <td className="px-4 py-2">
                            <StatusBadge status={r.status} takt={takt} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function YamazumiTooltip(props: { active?: boolean; payload?: Array<{ payload: YamazumiRow }> }) {
  if (!props.active || !props.payload?.length) return null;
  const row = props.payload[0]!.payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="font-medium">
        #{row.sequence}. {row.description}
      </div>
      <div className="mt-1 space-y-0.5 text-muted-foreground">
        <div>
          Target: <span className="font-mono">{row.targetSeconds.toFixed(2)}s</span>
        </div>
        <div>
          Observed:{' '}
          <span className="font-mono">
            {row.observedSeconds != null ? `${row.observedSeconds.toFixed(2)}s` : '—'}
          </span>
        </div>
        {row.efficiency != null && (
          <div>
            Efficiency: <span className="font-mono">{(row.efficiency * 100).toFixed(0)}%</span>
          </div>
        )}
        <div>Observations: {row.observationCount}</div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'good' | 'warning';
}) {
  return (
    <Card>
      <CardContent className="p-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div
          className={cn(
            'mt-1 font-display text-2xl font-bold tabular-nums',
            tone === 'good' && 'text-green-600 dark:text-green-400',
            tone === 'warning' && 'text-amber-600 dark:text-amber-400'
          )}
        >
          {value}
        </div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </div>
  );
}

function StatusBadge({
  status,
  takt,
}: {
  status: YamazumiRow['status'];
  takt: number;
}) {
  if (status === 'no_data') {
    return (
      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        no data
      </span>
    );
  }
  if (status === 'above_takt') {
    return (
      <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-destructive">
        Bottleneck
      </span>
    );
  }
  return (
    <span className="rounded bg-green-500/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-green-700 dark:text-green-400">
      Below takt
    </span>
  );
}
