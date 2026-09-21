'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  setDoc,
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
import { InlineLoader } from '@/components/shared/loaders';
import { fmtNumber, fmtCurrency, cn } from '@/lib/utils';
import { Lock, Save, Loader2, Download, Scissors } from 'lucide-react';
import {
  STITCH_CLASSES,
  getStitchClass,
  FABRIC_WEIGHT_PRESETS,
  DEFAULT_FABRIC_THICKNESS_MM,
  type ThreadPosition,
} from '@/lib/data/stitch-classes';
import {
  calculateOperationThread,
  aggregateStyleThread,
  DEFAULT_WASTE_PCT,
} from '@/lib/ie-engine/thread';
import type {
  ThreadSpool,
  OperationThreadSpec,
  Style,
  OperationBulletin,
} from '@/types';
import * as XLSX from 'xlsx';

interface ObOperation {
  id: string;
  sequence: number;
  description: string;
  section: string;
  machineType: string;
  smv: number;
}

interface RowSpec {
  operationId: string;
  description: string;
  /** Internal stitch class ID (may include sub-variant like "504-125") */
  stitchClassId: string;
  stitchesPerInch: string;
  /** For continuous stitches: seam in cm. For per-event: event count. */
  seamOrEventCount: string;
  needleCount: string;
  threadAssignments: Partial<Record<ThreadPosition, string>>;
}

const POSITIONS: ThreadPosition[] = ['needle', 'bobbin', 'looper', 'cover'];

export default function ThreadConsumptionPage() {
  const { tenant, hasPermission } = useAuthStore();
  const canRead = hasPermission('costing.read');

  const [styles, setStyles] = useState<Style[]>([]);
  const [spools, setSpools] = useState<ThreadSpool[]>([]);
  const [styleId, setStyleId] = useState('');
  const [obs, setObs] = useState<OperationBulletin[]>([]);
  const [selectedObId, setSelectedObId] = useState('');
  const [operations, setOperations] = useState<ObOperation[]>([]);
  const [rows, setRows] = useState<RowSpec[]>([]);
  const [wastePct, setWastePct] = useState(String(DEFAULT_WASTE_PCT * 100));
  const [fabricPresetId, setFabricPresetId] = useState<string>('medium');
  const [fabricCustomMm, setFabricCustomMm] = useState(
    String(DEFAULT_FABRIC_THICKNESS_MM)
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Effective fabric thickness in mm
  const fabricThicknessMm = useMemo(() => {
    if (fabricPresetId === 'custom') {
      const n = parseFloat(fabricCustomMm);
      return Number.isFinite(n) && n > 0 ? n : DEFAULT_FABRIC_THICKNESS_MM;
    }
    const preset = FABRIC_WEIGHT_PRESETS.find((p) => p.id === fabricPresetId);
    return preset?.thicknessMm ?? DEFAULT_FABRIC_THICKNESS_MM;
  }, [fabricPresetId, fabricCustomMm]);

  // Subscribe to styles + spools
  useEffect(() => {
    if (!tenant) return;
    const u1 = onSnapshot(
      query(collection(firestore(), COLLECTIONS.styles(tenant.id)), orderBy('styleNumber')),
      (snap) => {
        setStyles(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Style))
            .filter((s) => !s.deletedAt)
        );
      }
    );
    const u2 = onSnapshot(
      query(collection(firestore(), COLLECTIONS.threadSpools(tenant.id)), orderBy('brand')),
      (snap) => {
        setSpools(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as ThreadSpool))
            .filter((s) => s.active !== false)
        );
      }
    );
    return () => {
      u1();
      u2();
    };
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

  // Load operations + existing specs when OB changes
  useEffect(() => {
    if (!tenant || !selectedObId) {
      setOperations([]);
      setRows([]);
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

        const specsSnap = await getDocs(
          collection(firestore(), COLLECTIONS.obThreadSpecs(tenant.id, selectedObId))
        );
        const existingSpecs = new Map<string, OperationThreadSpec>(
          specsSnap.docs.map((d) => [d.id, d.data() as OperationThreadSpec])
        );

        setRows(
          ops.map((op) => {
            const existing = existingSpecs.get(op.id);
            return {
              operationId: op.id,
              description: op.description,
              stitchClassId: existing?.stitchClassIso ?? '301',
              stitchesPerInch: String(existing?.stitchesPerInch ?? 12),
              seamOrEventCount: String(existing?.seamLengthCm ?? 25),
              needleCount: String(existing?.needleCount ?? 1),
              threadAssignments: existing?.threadAssignments ?? {},
            };
          })
        );
      } catch (err) {
        console.error('[thread] load ops failed', err);
        toast.error('Failed to load operations');
      } finally {
        setLoading(false);
      }
    })();
  }, [tenant, selectedObId]);

  const spoolMap = useMemo(() => new Map(spools.map((s) => [s.id, s])), [spools]);

  // Per-row calculations
  const calculations = useMemo(() => {
    return rows.map((row) => {
      const spec = {
        operationId: row.operationId,
        stitchClassIso: row.stitchClassId,
        stitchesPerInch: parseFloat(row.stitchesPerInch) || 0,
        seamLengthCm: parseFloat(row.seamOrEventCount) || 0,
        needleCount: parseInt(row.needleCount, 10) || 1,
        threadAssignments: row.threadAssignments,
      };
      return calculateOperationThread({ spec, spools: spoolMap, fabricThicknessMm });
    });
  }, [rows, spoolMap, fabricThicknessMm]);

  const summary = useMemo(
    () => aggregateStyleThread(calculations, (parseFloat(wastePct) || 0) / 100),
    [calculations, wastePct]
  );

  const updateRow = (i: number, patch: Partial<RowSpec>) => {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  };

  /**
   * When stitch class changes, auto-fill thread assignments for the new
   * positions from any other row using the same stitch class.
   */
  const handleStitchClassChange = (i: number, newId: string) => {
    const newClass = getStitchClass(newId);
    if (!newClass) {
      updateRow(i, { stitchClassId: newId });
      return;
    }
    setRows((prev) => {
      const current = prev[i];
      if (!current) return prev;
      const donor = prev.find((r, idx) => idx !== i && r.stitchClassId === newId);
      const next: Partial<Record<ThreadPosition, string>> = {};
      for (const pos of newClass.positionsUsed) {
        if (current.threadAssignments[pos]) {
          next[pos] = current.threadAssignments[pos];
        } else if (donor?.threadAssignments[pos]) {
          next[pos] = donor.threadAssignments[pos];
        }
      }
      return prev.map((r, idx) =>
        idx === i ? { ...r, stitchClassId: newId, threadAssignments: next } : r
      );
    });
  };

  const updateAssignment = (i: number, pos: ThreadPosition, spoolId: string) => {
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== i) return r;
        const next = { ...r.threadAssignments };
        if (spoolId) next[pos] = spoolId;
        else delete next[pos];
        return { ...r, threadAssignments: next };
      })
    );
  };

  const handleSave = async () => {
    if (!tenant || !selectedObId) return;
    setSaving(true);
    try {
      for (const row of rows) {
        const stitchClass = getStitchClass(row.stitchClassId);
        const spec: Omit<OperationThreadSpec, 'updatedAt'> = {
          operationId: row.operationId,
          stitchClassIso: row.stitchClassId,
          stitchesPerInch: parseFloat(row.stitchesPerInch) || 0,
          stitchesPerCm: stitchClass?.isPerEvent
            ? 0
            : (parseFloat(row.stitchesPerInch) || 0) / 2.54,
          seamLengthCm: parseFloat(row.seamOrEventCount) || 0,
          needleCount: parseInt(row.needleCount, 10) || 1,
          threadAssignments: row.threadAssignments,
        };
        const ref = doc(
          firestore(),
          COLLECTIONS.obThreadSpecs(tenant.id, selectedObId),
          row.operationId
        );
        await setDoc(ref, { ...spec, updatedAt: serverTimestamp() });
      }
      toast.success('Thread specifications saved');
    } catch (err) {
      console.error('[thread save] failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const wb = XLSX.utils.book_new();
    const rowsData = rows.map((row, i) => {
      const calc = calculations[i]!;
      const sc = getStitchClass(row.stitchClassId);
      return {
        'Op #': i + 1,
        Operation: row.description,
        'Stitch class': sc?.name ?? row.stitchClassId,
        SPI: row.stitchesPerInch,
        [sc?.isPerEvent ? 'Events' : 'Seam cm']: row.seamOrEventCount,
        Needles: row.needleCount,
        'Needle m': calc.metersByPosition.needle,
        'Bobbin m': calc.metersByPosition.bobbin,
        'Looper m': calc.metersByPosition.looper,
        'Cover m': calc.metersByPosition.cover,
        'Total m': calc.totalMeters,
        Cost: calc.totalCost,
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsData), 'Operations');

    const summaryData = [
      { Metric: 'Fabric thickness (mm)', Value: fabricThicknessMm },
      { Metric: 'Needle thread (m)', Value: summary.metersByPosition.needle },
      { Metric: 'Bobbin thread (m)', Value: summary.metersByPosition.bobbin },
      { Metric: 'Looper thread (m)', Value: summary.metersByPosition.looper },
      { Metric: 'Cover thread (m)', Value: summary.metersByPosition.cover },
      { Metric: 'Total (m)', Value: summary.totalMeters },
      { Metric: 'Total cost', Value: summary.totalCost },
      { Metric: 'Waste %', Value: summary.wastePct * 100 },
      { Metric: 'Total w/ waste (m)', Value: summary.metersWithWaste },
      { Metric: 'Cost w/ waste', Value: summary.costWithWaste },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryData), 'Summary');

    const filename = `thread-consumption-${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, filename);
    toast.success('Exported');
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
          <Scissors className="h-7 w-7 text-accent" /> Thread Consumption
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          ANECALC-accurate thread metres and cost per garment. Based on ISO 4915 stitch class
          formulas verified against the A&E reference spreadsheet.
        </p>
      </div>

      {/* Selectors */}
      <Card>
        <CardContent className="p-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Style</Label>
              <Select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
                <option value="">— Select style —</option>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.styleNumber} — {s.description.slice(0, 40)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Operation Bulletin</Label>
              <Select
                value={selectedObId}
                onChange={(e) => setSelectedObId(e.target.value)}
                disabled={!styleId || obs.length === 0}
              >
                <option value="">— Select OB —</option>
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
              <Label className="text-xs">Fabric weight</Label>
              <Select
                value={fabricPresetId}
                onChange={(e) => setFabricPresetId(e.target.value)}
              >
                {FABRIC_WEIGHT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom…</option>
              </Select>
              {fabricPresetId === 'custom' && (
                <Input
                  type="number"
                  step="0.1"
                  min="0.3"
                  max="6"
                  value={fabricCustomMm}
                  onChange={(e) => setFabricCustomMm(e.target.value)}
                  className="tabular-nums mt-1"
                  placeholder="mm"
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Waste %</Label>
              <Input
                type="number"
                step="0.5"
                min="0"
                max="50"
                value={wastePct}
                onChange={(e) => setWastePct(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>
          <div className="mt-3 rounded-md bg-muted/30 p-2 text-xs text-muted-foreground">
            Computing with <span className="font-mono">t = {fabricThicknessMm} mm</span> fabric
            thickness. Change the Fabric Weight selector for different fabrics.
          </div>
        </CardContent>
      </Card>

      {selectedObId && (
        <>
          {/* Operations table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Per-operation thread specification</CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleExport} disabled={rows.length === 0}>
                  <Download className="h-3.5 w-3.5" /> Excel
                </Button>
                <Button size="sm" onClick={handleSave} disabled={saving || rows.length === 0}>
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save specs
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-6"><InlineLoader message="Loading…" /></div>
              ) : rows.length === 0 ? (
                <div className="grid place-items-center gap-2 p-8 text-center">
                  <p className="text-sm font-medium">No operations in this OB</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2 text-left w-8">#</th>
                        <th className="px-2 py-2 text-left min-w-[180px]">Operation</th>
                        <th className="px-2 py-2 text-left min-w-[240px]">Stitch class</th>
                        <th className="px-2 py-2 text-right w-16">SPI</th>
                        <th className="px-2 py-2 text-right w-20">Seam / Count</th>
                        <th className="px-2 py-2 text-right w-16">Needles</th>
                        <th className="px-2 py-2 text-left min-w-[260px]">Thread assignments</th>
                        <th className="px-2 py-2 text-right w-20">Metres</th>
                        <th className="px-2 py-2 text-right w-20">Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => {
                        const calc = calculations[i]!;
                        const sc = getStitchClass(row.stitchClassId);
                        const used = sc?.positionsUsed ?? [];
                        const isEvent = sc?.isPerEvent ?? false;
                        return (
                          <tr key={row.operationId} className="border-t hover:bg-muted/20 align-top">
                            <td className="px-2 py-2 font-mono">{i + 1}</td>
                            <td className="px-2 py-2">
                              <div className="font-medium">{row.description}</div>
                              {calc.warnings.length > 0 && (
                                <div className="mt-0.5 text-[10px] text-amber-600">
                                  {calc.warnings.join('; ')}
                                </div>
                              )}
                            </td>
                            <td className="p-1.5">
                              <Select
                                value={row.stitchClassId}
                                onChange={(e) =>
                                  handleStitchClassChange(i, e.target.value)
                                }
                                className="h-9 text-xs w-full"
                              >
                                {STITCH_CLASSES.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </Select>
                            </td>
                            <td className="p-1.5">
                              {isEvent ? (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              ) : (
                                <Input
                                  type="number"
                                  step="1"
                                  min="1"
                                  max="30"
                                  value={row.stitchesPerInch}
                                  onChange={(e) =>
                                    updateRow(i, { stitchesPerInch: e.target.value })
                                  }
                                  className="h-9 text-right text-xs tabular-nums"
                                />
                              )}
                            </td>
                            <td className="p-1.5">
                              <Input
                                type="number"
                                step="1"
                                min="0"
                                value={row.seamOrEventCount}
                                onChange={(e) =>
                                  updateRow(i, { seamOrEventCount: e.target.value })
                                }
                                className="h-9 text-right text-xs tabular-nums"
                                title={isEvent ? 'Number of events' : 'Seam length in cm'}
                              />
                              <div className="text-[9px] text-muted-foreground mt-0.5 text-right">
                                {isEvent ? 'events' : 'cm'}
                              </div>
                            </td>
                            <td className="p-1.5">
                              <Input
                                type="number"
                                step="1"
                                min="1"
                                max="6"
                                value={row.needleCount}
                                onChange={(e) =>
                                  updateRow(i, { needleCount: e.target.value })
                                }
                                className="h-9 text-right text-xs tabular-nums"
                              />
                            </td>
                            <td className="p-1.5">
                              <div className="space-y-1">
                                {POSITIONS.map((pos) =>
                                  used.includes(pos) ? (
                                    <div key={pos} className="flex items-center gap-2">
                                      <span className="w-14 text-[10px] uppercase tracking-wider text-muted-foreground">
                                        {pos}
                                      </span>
                                      <ThreadSpoolSelect
                                        spools={spools}
                                        value={row.threadAssignments[pos] ?? ''}
                                        onChange={(v) => updateAssignment(i, pos, v)}
                                      />
                                    </div>
                                  ) : null
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums font-medium">
                              {fmtNumber(calc.totalMeters, 2)}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {fmtCurrency(calc.totalCost, tenant?.currency ?? 'USD', 3)}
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

          {/* Style summary */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Style summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-4">
                <SummaryCard
                  label="Total metres / piece"
                  value={`${fmtNumber(summary.totalMeters, 2)} m`}
                  sub="excluding waste"
                />
                <SummaryCard
                  label={`With ${(summary.wastePct * 100).toFixed(0)}% waste`}
                  value={`${fmtNumber(summary.metersWithWaste, 2)} m`}
                  sub={`+ ${fmtNumber(summary.metersWithWaste - summary.totalMeters, 2)} m`}
                  tone="accent"
                />
                <SummaryCard
                  label="Total cost / piece"
                  value={fmtCurrency(summary.totalCost, tenant?.currency ?? 'USD', 4)}
                  sub="excluding waste"
                />
                <SummaryCard
                  label="Cost w/ waste"
                  value={fmtCurrency(summary.costWithWaste, tenant?.currency ?? 'USD', 4)}
                  tone="accent"
                />
              </div>

              <div className="mt-4 grid gap-2 text-xs">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Breakdown by position
                </div>
                {POSITIONS.map((pos) => {
                  const meters = summary.metersByPosition[pos];
                  const pct =
                    summary.totalMeters > 0 ? (meters / summary.totalMeters) * 100 : 0;
                  if (meters === 0) return null;
                  return (
                    <div key={pos}>
                      <div className="flex items-center justify-between">
                        <span className="capitalize">{pos}</span>
                        <span className="font-mono tabular-nums">
                          {fmtNumber(meters, 2)} m ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function ThreadSpoolSelect({
  spools,
  value,
  onChange,
}: {
  spools: ThreadSpool[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 text-xs flex-1 min-w-0"
    >
      <option value="">—</option>
      {spools.map((s) => (
        <option key={s.id} value={s.id}>
          {s.brand} {s.size} {s.color}
        </option>
      ))}
    </Select>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'accent';
}) {
  return (
    <div className={cn('rounded-md border bg-card p-3', tone === 'accent' && 'border-accent/40')}>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-1 font-display text-2xl font-bold tabular-nums',
          tone === 'accent' && 'text-accent'
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
