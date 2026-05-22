'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OperationPicker } from '@/components/ob/operation-picker';
import { totalStyleSmv, calculateCm } from '@/lib/ie-engine';
import {
  MACHINE_TYPES,
  type MachineType,
  type OperationSection,
  type LibraryOperation,
} from '@/types';
import { fmtMinutes, fmtNumber, fmtCurrency, cn } from '@/lib/utils';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  CheckCircle2,
  Save,
  Loader2,
  FilePlus,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  saveOperationBulletin,
  loadOperationBulletin,
  type OBOperation,
} from '@/lib/hooks/use-operation-bulletins';
import { createObVersionCallable } from '@/lib/hooks/use-ob-actions';
import { StylePicker } from '@/components/ob/style-picker';
import { loadStyle } from '@/lib/hooks/use-styles';

interface OpRow {
  id: string;
  sequence: number;
  description: string;
  section: OperationSection;
  machineType: MachineType;
  smv: string;
  isHelper: boolean;
  libraryOperationId?: string | null;
  seamTypeId?: string | null;
  seamVisibilityId?: string | null;
}

const SECTIONS: OperationSection[] = [
  'cutting',
  'preparation',
  'sewing',
  'assembly',
  'finishing',
  'packing',
];

let _id = 0;
const newId = () => `op-${++_id}-${Date.now()}`;

const STARTER: OpRow[] = [
  {
    id: newId(),
    sequence: 1,
    description: 'Match & stack body panels',
    section: 'preparation',
    machineType: 'MANUAL',
    smv: '0.15',
    isHelper: true,
  },
  {
    id: newId(),
    sequence: 2,
    description: 'Attach front yoke',
    section: 'assembly',
    machineType: 'SNLS',
    smv: '0.40',
    isHelper: false,
  },
  {
    id: newId(),
    sequence: 3,
    description: 'Overlock shoulder seams',
    section: 'assembly',
    machineType: 'OL_4T',
    smv: '0.35',
    isHelper: false,
  },
];

export function OperationBulletinEditor() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { tenant, user, hasPermission } = useAuthStore();

  // OB metadata
  const obIdFromUrl = searchParams.get('obId');
  const styleIdFromUrl = searchParams.get('styleId');
  const [obId, setObId] = useState<string | null>(obIdFromUrl);
  const [obStatus, setObStatus] = useState<'draft' | 'pending_approval' | 'approved' | 'archived'>(
    'draft'
  );
  const [obVersion, setObVersion] = useState(1);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  // Link to a Style record (preferred). styleNumber/Description are denormalized
  // copies so the OB list can display them without a join.
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null);
  const [styleNumber, setStyleNumber] = useState('');
  const [styleDescription, setStyleDescription] = useState('');
  const [rows, setRows] = useState<OpRow[]>(STARTER);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [creatingVersion, setCreatingVersion] = useState(false);

  // Costing inputs (local to this editor)
  const [cpm, setCpm] = useState('0.05');
  const [efficiency, setEfficiency] = useState('60');

  // Derived: can the user edit this OB?
  //   - Must have ob.write
  //   - OB must not be in 'approved' status (approved is locked)
  const canWrite = hasPermission('ob.write') && obStatus !== 'approved';
  const isApproved = obStatus === 'approved';
  const isPending = obStatus === 'pending_approval';

  // Load existing OB if obId is in URL
  useEffect(() => {
    if (!obIdFromUrl || !tenant) return;
    setLoadingExisting(true);
    loadOperationBulletin(tenant.id, obIdFromUrl)
      .then((result) => {
        if (!result) {
          toast.error('Operation Bulletin not found');
          router.replace('/operation-bulletin');
          return;
        }
        const { ob, operations } = result;
        setObId(ob.id);
        const obData = ob as any;
        setSelectedStyleId(obData.styleId ?? null);
        setStyleNumber(obData.styleNumber ?? '');
        setStyleDescription(obData.styleDescription ?? '');
        setObStatus(obData.status ?? 'draft');
        setObVersion(obData.version ?? 1);
        setRejectionReason(obData.rejectionReason ?? null);
        setRows(
          operations.map((op) => ({
            id: op.id,
            sequence: op.sequence,
            description: op.description,
            section: op.section as OperationSection,
            machineType: op.machineType as MachineType,
            smv: String(op.smv),
            isHelper: op.isHelper,
            libraryOperationId: op.libraryOperationId ?? null,
            seamTypeId: op.seamTypeId ?? null,
            seamVisibilityId: op.seamVisibilityId ?? null,
          }))
        );
      })
      .catch((err) => {
        console.error('[OB editor] load failed', err);
        toast.error('Failed to load Operation Bulletin');
      })
      .finally(() => setLoadingExisting(false));
  }, [obIdFromUrl, tenant, router]);

  // Pre-fill style from URL param (when coming from "New bulletin for this style")
  useEffect(() => {
    if (!styleIdFromUrl || !tenant || obIdFromUrl) return;
    loadStyle(tenant.id, styleIdFromUrl).then((s) => {
      if (s) {
        setSelectedStyleId(s.id);
        setStyleNumber(s.styleNumber);
        setStyleDescription(s.description);
      }
    });
  }, [styleIdFromUrl, tenant, obIdFromUrl]);

  // Aggregations
  const totals = useMemo(() => {
    const ops = rows.map((r) => ({ smv: parseFloat(r.smv) || 0 }));
    const totalSmv = totalStyleSmv(ops);
    const helperCount = rows.filter((r) => r.isHelper).length;
    const machinistCount = rows.length - helperCount;

    const smvBySection: Record<OperationSection, number> = {
      cutting: 0,
      preparation: 0,
      sewing: 0,
      assembly: 0,
      finishing: 0,
      packing: 0,
    };
    const smvByMachine: Partial<Record<MachineType, number>> = {};
    for (const r of rows) {
      const smv = parseFloat(r.smv) || 0;
      smvBySection[r.section] += smv;
      smvByMachine[r.machineType] = (smvByMachine[r.machineType] || 0) + smv;
    }

    return {
      operationCount: rows.length,
      totalSmv,
      helperCount,
      machinistCount,
      uniqueMachineCount: Object.keys(smvByMachine).filter(
        (m) => m !== 'MANUAL' && (smvByMachine[m as MachineType] || 0) > 0
      ).length,
      smvBySection,
      smvByMachine,
    };
  }, [rows]);

  // Live CM
  const cmResult = useMemo(() => {
    const cpmN = parseFloat(cpm);
    const effN = parseFloat(efficiency) / 100;
    if (!totals.totalSmv || Number.isNaN(cpmN) || !effN) return null;
    try {
      return calculateCm({ smv: totals.totalSmv, cpm: cpmN, efficiency: effN });
    } catch {
      return null;
    }
  }, [totals.totalSmv, cpm, efficiency]);

  // ──────────────────────────────────────────────────────────────────────
  // Row operations
  // ──────────────────────────────────────────────────────────────────────

  const update = (id: string, patch: Partial<OpRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  /** Auto-fill row fields when a library operation is picked from the typeahead */
  const applyLibraryOp = (rowId: string, op: LibraryOperation) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              description: op.name,
              section: op.section,
              machineType: op.machineType,
              smv: String(op.smv),
              isHelper: op.isHelper,
              libraryOperationId: op.id,
              seamTypeId: op.seamTypeId ?? null,
              seamVisibilityId: op.seamVisibilityId ?? null,
            }
          : r
      )
    );
    toast.success(`Loaded "${op.name}" from library`);
  };

  /** When user manually edits the description after picking from library, decouple */
  const updateDescription = (id: string, description: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const wasLibraryLinked = !!r.libraryOperationId;
        const stillSame = wasLibraryLinked && r.description === description;
        return {
          ...r,
          description,
          // Decouple from library if user changed the description
          libraryOperationId: stillSame ? r.libraryOperationId : null,
        };
      })
    );
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: newId(),
        sequence: prev.length + 1,
        description: '',
        section: 'sewing',
        machineType: 'SNLS',
        smv: '',
        isHelper: false,
      },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) =>
      prev.filter((r) => r.id !== id).map((r, i) => ({ ...r, sequence: i + 1 }))
    );
  };

  const move = (id: string, direction: -1 | 1) => {
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target]!, next[idx]!];
      return next.map((r, i) => ({ ...r, sequence: i + 1 }));
    });
  };

  // ──────────────────────────────────────────────────────────────────────
  // Persistence
  // ──────────────────────────────────────────────────────────────────────

  const buildPayload = (status: 'draft' | 'pending_approval') => {
    const operations: OBOperation[] = rows.map((r) => ({
      id: r.id,
      sequence: r.sequence,
      description: r.description,
      section: r.section,
      machineType: r.machineType,
      smv: parseFloat(r.smv) || 0,
      isHelper: r.isHelper,
      libraryOperationId: r.libraryOperationId ?? null,
      seamTypeId: r.seamTypeId ?? null,
      seamVisibilityId: r.seamVisibilityId ?? null,
    }));

    return {
      styleId: selectedStyleId ?? undefined,
      styleNumber: styleNumber.trim(),
      styleDescription: styleDescription.trim(),
      status,
      version: obVersion,
      totals: {
        operationCount: totals.operationCount,
        totalSmv: totals.totalSmv,
        smvBySection: totals.smvBySection as Record<string, number>,
        smvByMachine: totals.smvByMachine as Record<string, number>,
        helperCount: totals.helperCount,
        machinistCount: totals.machinistCount,
        uniqueMachineCount: totals.uniqueMachineCount,
      },
      operations,
    };
  };

  const handleSaveDraft = async () => {
    if (!tenant || !user) {
      toast.error('Not signed in');
      return;
    }
    if (!styleNumber.trim() || !styleDescription.trim()) {
      toast.error('Please select a style first');
      return;
    }
    if (rows.length === 0) {
      toast.error('Add at least one operation');
      return;
    }
    setSaving(true);
    try {
      const result = await saveOperationBulletin(
        tenant.id,
        user.id,
        obId,
        buildPayload('draft')
      );
      setObId(result.obId);
      setObStatus('draft');
      setRejectionReason(null);
      // Update URL so refresh keeps the OB open
      router.replace(`/operation-bulletin?obId=${result.obId}`);
      toast.success('Draft saved');
    } catch (err) {
      console.error('[OB editor] save failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!tenant || !user) return;
    if (rows.length === 0) {
      toast.error('Add at least one operation');
      return;
    }
    setSubmitting(true);
    try {
      const result = await saveOperationBulletin(
        tenant.id,
        user.id,
        obId,
        buildPayload('pending_approval')
      );
      setObId(result.obId);
      setObStatus('pending_approval');
      setRejectionReason(null);
      router.replace(`/operation-bulletin?obId=${result.obId}`);
      toast.success('Submitted for approval');
    } catch (err) {
      console.error('[OB editor] submit failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Create a new version of this approved OB.
   * Calls a Cloud Function that copies the OB into a new draft doc with version+1.
   * Then navigates to the new draft.
   */
  const handleCreateNewVersion = async () => {
    if (!tenant || !obId) return;
    setCreatingVersion(true);
    try {
      const { newObId, newVersion } = await createObVersionCallable(tenant.id, obId);
      toast.success(`Created draft v${newVersion} — you can now edit`);
      router.replace(`/operation-bulletin?obId=${newObId}`);
    } catch (err: any) {
      console.error('[OB editor] create version failed', err);
      toast.error(err?.message ?? 'Failed to create new version');
    } finally {
      setCreatingVersion(false);
    }
  };

  const exportCsv = () => {
    const header = ['Seq', 'Operation', 'Section', 'Machine', 'SMV', 'Helper'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.sequence,
          `"${r.description.replace(/"/g, '""')}"`,
          r.section,
          r.machineType,
          r.smv,
          r.isHelper ? 'Y' : 'N',
        ].join(',')
      ),
      '',
      `Total SMV,,,,${totals.totalSmv},`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${styleNumber}-ob.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  if (loadingExisting) {
    return (
      <div className="grid place-items-center py-12 text-muted-foreground">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Operation Bulletin…
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status banner */}
      {isApproved && (
        <div className="flex items-start gap-3 rounded-md border border-green-500/30 bg-green-500/5 p-3 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />
          <div className="flex-1">
            <div className="font-medium">Approved — locked for editing</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              This bulletin is the source of truth for production. Click "New version" to create
              an editable draft (the approved version stays as historical record).
            </div>
          </div>
        </div>
      )}
      {isPending && (
        <div className="flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
          <div className="flex-1">
            <div className="font-medium">Pending approval</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              Submitted for review. An IE Manager or Factory Admin can approve or reject this.
              Editing is locked until a decision is made.
            </div>
          </div>
        </div>
      )}
      {rejectionReason && obStatus === 'draft' && (
        <div className="flex items-start gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-destructive" />
          <div className="flex-1">
            <div className="font-medium">Returned with feedback</div>
            <div className="mt-1 text-xs">{rejectionReason}</div>
          </div>
        </div>
      )}

      {/* Style header */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Style
            {obId && (
              <span className="ml-3 inline-flex rounded bg-muted px-2 py-0.5 font-mono text-xs font-normal text-muted-foreground">
                v{obVersion}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <StylePicker
            value={selectedStyleId ?? ''}
            onChange={(id, s) => {
              setSelectedStyleId(id || null);
              if (s) {
                setStyleNumber(s.styleNumber);
                setStyleDescription(s.description);
              } else {
                setStyleNumber('');
                setStyleDescription('');
              }
            }}
            disabled={!canWrite}
            required
          />
          {!selectedStyleId && (
            <p className="mt-2 text-xs text-muted-foreground">
              Linking to a style enables per-style reports and costing.{' '}
              <a href="/styles" className="text-accent hover:underline">
                Create a style →
              </a>
            </p>
          )}
        </CardContent>
      </Card>

      {/* Operations table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Operations</CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={addRow} disabled={!canWrite}>
              <Plus className="h-3.5 w-3.5" /> Add operation
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Seq</th>
                  <th className="px-3 py-2 text-left">Operation</th>
                  <th className="px-3 py-2 text-left">Section</th>
                  <th className="px-3 py-2 text-left">Machine</th>
                  <th className="px-3 py-2 text-right">SMV</th>
                  <th className="px-3 py-2 text-center">Helper</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={row.id} className="border-t hover:bg-muted/20">
                    <td className="px-3 py-1.5 font-mono text-xs tabular-nums align-top pt-3">
                      {row.sequence}
                    </td>
                    <td className="p-1.5 align-top">
                      <OperationPicker
                        value={row.description}
                        onChange={(v) => updateDescription(row.id, v)}
                        onPickLibraryOperation={(op) => applyLibraryOp(row.id, op)}
                        disabled={!canWrite}
                      />
                      {row.libraryOperationId && (
                        <div className="mt-1 text-[10px] font-medium uppercase tracking-wider text-accent">
                          ★ from library
                        </div>
                      )}
                    </td>
                    <td className="p-1.5 align-top pt-2">
                      <select
                        value={row.section}
                        onChange={(e) =>
                          update(row.id, { section: e.target.value as OperationSection })
                        }
                        disabled={!canWrite}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {SECTIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5 align-top pt-2">
                      <select
                        value={row.machineType}
                        onChange={(e) =>
                          update(row.id, { machineType: e.target.value as MachineType })
                        }
                        disabled={!canWrite}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {MACHINE_TYPES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5 align-top pt-2">
                      <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={row.smv}
                        onChange={(e) => update(row.id, { smv: e.target.value })}
                        disabled={!canWrite}
                        className="h-8 w-20 text-right tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-center align-top pt-3">
                      <input
                        type="checkbox"
                        checked={row.isHelper}
                        onChange={(e) => update(row.id, { isHelper: e.target.checked })}
                        disabled={!canWrite}
                        className="h-4 w-4 cursor-pointer"
                      />
                    </td>
                    <td className="px-2 py-1.5 align-top pt-1">
                      <div className="flex items-center justify-end">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => move(row.id, -1)}
                          disabled={!canWrite || i === 0}
                          aria-label="Move up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => move(row.id, 1)}
                          disabled={!canWrite || i === rows.length - 1}
                          aria-label="Move down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive"
                          onClick={() => removeRow(row.id)}
                          disabled={!canWrite}
                          aria-label="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-muted/30">
                <tr>
                  <td colSpan={4} className="px-3 py-2 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Total SMV
                  </td>
                  <td className="px-3 py-2 text-right font-display text-base font-bold tabular-nums">
                    {fmtNumber(totals.totalSmv, 4)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Aggregations + Costing */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Operations" value={totals.operationCount.toString()} />
              <Stat label="Machinists" value={totals.machinistCount.toString()} />
              <Stat label="Helpers" value={totals.helperCount.toString()} />
              <Stat label="Unique machines" value={totals.uniqueMachineCount.toString()} />
            </div>

            <div>
              <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                SMV by section
              </div>
              <div className="space-y-1.5">
                {SECTIONS.map((s) => {
                  const smv = totals.smvBySection[s];
                  if (!smv) return null;
                  const pct = totals.totalSmv > 0 ? (smv / totals.totalSmv) * 100 : 0;
                  return (
                    <div key={s} className="text-xs">
                      <div className="mb-0.5 flex items-center justify-between">
                        <span className="capitalize text-muted-foreground">{s}</span>
                        <span className="font-mono tabular-nums">
                          {fmtMinutes(smv)} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Live costing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cpm" className="text-xs">CPM (cost per minute)</Label>
                <Input
                  id="cpm"
                  type="number"
                  step="0.001"
                  value={cpm}
                  onChange={(e) => setCpm(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eff" className="text-xs">Line efficiency (%)</Label>
                <Input
                  id="eff"
                  type="number"
                  step="1"
                  min="10"
                  max="120"
                  value={efficiency}
                  onChange={(e) => setEfficiency(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-md border bg-muted/40 p-4">
              {cmResult ? (
                <>
                  <div className="text-xs text-muted-foreground">Labor CM / unit</div>
                  <div className="mt-1 font-display text-3xl font-bold tabular-nums">
                    {fmtCurrency(cmResult.totalCm, tenant?.currency ?? 'USD', 4)}
                  </div>
                  <div className="mt-3 text-xs text-muted-foreground">
                    Add overhead, trims, and other costs in the full Costing page to get the
                    total CM.
                  </div>
                </>
              ) : (
                <div className="text-sm text-muted-foreground">
                  Set CPM and efficiency to see live cost.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="text-xs text-muted-foreground">
          {!obId && 'Unsaved — click Save draft to persist.'}
          {obId && obStatus === 'draft' && `Draft v${obVersion} · OB ID ${obId.slice(0, 8)}…`}
          {obId && obStatus === 'pending_approval' &&
            `Pending approval v${obVersion} · OB ID ${obId.slice(0, 8)}…`}
          {obId && obStatus === 'approved' &&
            `Approved v${obVersion} — locked. Click "New version" to edit.`}
        </div>
        <div className="flex gap-2">
          {isApproved ? (
            <Button onClick={handleCreateNewVersion} disabled={creatingVersion}>
              {creatingVersion ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FilePlus className="h-4 w-4" />
              )}
              New version
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={handleSaveDraft}
                disabled={!canWrite || saving || isPending}
                title={isPending ? 'Submitted — withdraw to edit' : undefined}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save draft
              </Button>
              <Button
                onClick={handleSubmitForApproval}
                disabled={!canWrite || submitting || isPending}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {isPending ? 'Awaiting approval' : 'Submit for approval'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={cn('rounded-md border bg-muted/40 p-3')}>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}
