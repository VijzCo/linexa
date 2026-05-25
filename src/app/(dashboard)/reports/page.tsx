'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { toast } from 'sonner';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { InlineLoader } from '@/components/shared/loaders';
import { fmtNumber, fmtMinutes, cn } from '@/lib/utils';
import { Lock, Download, BarChart3, FileText, TrendingUp, Award } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import * as XLSX from 'xlsx';
import type { OperationBulletin, Style, LibraryOperation } from '@/types';

const COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899'];

export default function ReportsPage() {
  const { tenant, hasPermission } = useAuthStore();
  const canRead = hasPermission('reports.read');

  const [obs, setObs] = useState<OperationBulletin[]>([]);
  const [styles, setStyles] = useState<Style[]>([]);
  const [library, setLibrary] = useState<LibraryOperation[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'all' | '30d' | '90d'>('all');

  useEffect(() => {
    if (!tenant || !canRead) return;
    let obsDone = false, stylesDone = false, libDone = false;
    const finish = () => {
      if (obsDone && stylesDone && libDone) setLoading(false);
    };

    const u1 = onSnapshot(
      collection(firestore(), COLLECTIONS.operationBulletins(tenant.id)),
      (snap) => {
        setObs(snap.docs.map((d) => ({ id: d.id, ...d.data() } as OperationBulletin)));
        obsDone = true;
        finish();
      },
      (e) => { console.error(e); obsDone = true; finish(); }
    );
    const u2 = onSnapshot(
      collection(firestore(), COLLECTIONS.styles(tenant.id)),
      (snap) => {
        setStyles(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Style))
            .filter((s) => !s.deletedAt)
        );
        stylesDone = true;
        finish();
      },
      (e) => { console.error(e); stylesDone = true; finish(); }
    );
    const u3 = onSnapshot(
      collection(firestore(), COLLECTIONS.libraryOperations(tenant.id)),
      (snap) => {
        setLibrary(snap.docs.map((d) => ({ id: d.id, ...d.data() } as LibraryOperation)));
        libDone = true;
        finish();
      },
      (e) => { console.error(e); libDone = true; finish(); }
    );
    return () => { u1(); u2(); u3(); };
  }, [tenant, canRead]);

  // Filter by period
  const filteredObs = useMemo(() => {
    if (period === 'all') return obs;
    const days = period === '30d' ? 30 : 90;
    const cutoff = Date.now() - days * 86400_000;
    return obs.filter((o) => {
      const ts = (o as unknown as { updatedAt?: { toDate?: () => Date } }).updatedAt?.toDate?.();
      return ts ? ts.getTime() >= cutoff : true;
    });
  }, [obs, period]);

  // Aggregations
  const stats = useMemo(() => {
    const approved = filteredObs.filter((o) => o.status === 'approved');
    const pending = filteredObs.filter((o) => o.status === 'pending_approval');
    const draft = filteredObs.filter((o) => o.status === 'draft');
    const totalSmv = approved.reduce(
      (sum, o) => sum + (((o as unknown) as { totals?: { totalSmv?: number } }).totals?.totalSmv ?? 0),
      0
    );
    const avgSmv = approved.length ? totalSmv / approved.length : 0;

    // Status pie chart
    const statusData = [
      { name: 'Approved', value: approved.length, color: '#10b981' },
      { name: 'Pending', value: pending.length, color: '#f59e0b' },
      { name: 'Draft', value: draft.length, color: '#6b7280' },
    ].filter((d) => d.value > 0);

    // SMV distribution buckets (only for approved)
    const buckets: Record<string, number> = {
      '0-3 min': 0,
      '3-6 min': 0,
      '6-10 min': 0,
      '10-15 min': 0,
      '15+ min': 0,
    };
    for (const o of approved) {
      const smv = ((o as unknown) as { totals?: { totalSmv?: number } }).totals?.totalSmv ?? 0;
      if (smv < 3) buckets['0-3 min']!++;
      else if (smv < 6) buckets['3-6 min']!++;
      else if (smv < 10) buckets['6-10 min']!++;
      else if (smv < 15) buckets['10-15 min']!++;
      else buckets['15+ min']!++;
    }
    const smvDistData = Object.entries(buckets).map(([range, count]) => ({ range, count }));

    return {
      approved,
      pending,
      draft,
      totalSmv,
      avgSmv,
      statusData,
      smvDistData,
    };
  }, [filteredObs]);

  // Top buyers by style count
  const topBuyers = useMemo(() => {
    const counts: Record<string, { name: string; styles: number }> = {};
    for (const s of styles) {
      const key = s.buyerName ?? '— No buyer —';
      counts[key] = counts[key] ?? { name: key, styles: 0 };
      counts[key]!.styles += 1;
    }
    return Object.values(counts)
      .sort((a, b) => b.styles - a.styles)
      .slice(0, 6);
  }, [styles]);

  // Top library operations by useCount
  const topOps = useMemo(() => {
    return [...library]
      .sort((a, b) => (b.useCount ?? 0) - (a.useCount ?? 0))
      .slice(0, 8);
  }, [library]);

  const handleExport = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: OB summary
    const obSheet = filteredObs.map((o) => {
      const data = o as unknown as {
        styleNumber?: string;
        styleDescription?: string;
        status: string;
        version?: number;
        totals?: { operationCount?: number; totalSmv?: number };
        updatedAt?: { toDate?: () => Date };
      };
      return {
        'Style #': data.styleNumber ?? '',
        'Description': data.styleDescription ?? '',
        'Status': data.status,
        'Version': data.version ?? 1,
        'Operations': data.totals?.operationCount ?? 0,
        'Total SMV': data.totals?.totalSmv ?? 0,
        'Updated': data.updatedAt?.toDate?.().toISOString().slice(0, 10) ?? '',
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(obSheet), 'Operation Bulletins');

    // Sheet 2: Styles
    const stylesSheet = styles.map((s) => ({
      'Style #': s.styleNumber,
      'Description': s.description,
      'Buyer': s.buyerName ?? '',
      'Status': s.status,
      'Order Qty': s.orderQty,
      'Target SMV': s.targetSmv ?? '',
      'FOB': s.fobPrice ?? '',
      'Target CM': s.targetCm ?? '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stylesSheet), 'Styles');

    // Sheet 3: Library
    const librarySheet = library.map((l) => ({
      'Operation': l.name,
      'Section': l.section,
      'Machine': l.machineType,
      'SMV': l.smv,
      'Use count': l.useCount ?? 0,
      'Method': l.smvMethod,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(librarySheet), 'Operations Library');

    const filename = `linexa-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, filename);
    toast.success('Report exported');
  };

  if (!canRead) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No access</p>
          <p className="text-sm text-muted-foreground">
            You don't have permission to view reports.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Snapshot of your IE data. Once you start running real production cycles, more reports
            (efficiency vs target, daily throughput) become available.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Period</Label>
            <Select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
              <option value="all">All time</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </Select>
          </div>
          <Button onClick={handleExport} variant="outline">
            <Download className="h-4 w-4" /> Excel export
          </Button>
        </div>
      </div>

      {loading ? (
        <InlineLoader message="Crunching numbers…" />
      ) : (
        <>
          {/* KPI cards */}
          <div className="grid gap-4 md:grid-cols-4">
            <KpiCard
              icon={FileText}
              label="Operation Bulletins"
              value={filteredObs.length.toString()}
              sub={`${stats.approved.length} approved · ${stats.pending.length} pending`}
            />
            <KpiCard
              icon={Award}
              label="Approved styles"
              value={stats.approved.length.toString()}
              sub={`Avg ${fmtMinutes(stats.avgSmv)} per style`}
            />
            <KpiCard
              icon={TrendingUp}
              label="Total SMV (approved)"
              value={fmtNumber(stats.totalSmv, 1)}
              sub="Sum across all approved bulletins"
            />
            <KpiCard
              icon={BarChart3}
              label="Library operations"
              value={library.length.toString()}
              sub="Reusable templates"
            />
          </div>

          {/* Charts row 1 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">OB status breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                {stats.statusData.length === 0 ? (
                  <div className="grid h-64 place-items-center text-sm text-muted-foreground">
                    No bulletins in this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie
                        data={stats.statusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        label={(d: { name?: string; value?: number }) => `${d.name}: ${d.value}`}
                      >
                        {stats.statusData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">SMV distribution (approved OBs)</CardTitle>
              </CardHeader>
              <CardContent>
                {stats.approved.length === 0 ? (
                  <div className="grid h-64 place-items-center text-sm text-muted-foreground">
                    Approve some OBs to see distribution.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={stats.smvDistData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="range" className="text-xs" />
                      <YAxis className="text-xs" allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          border: '1px solid var(--color-border)',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts row 2 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top buyers (by styles)</CardTitle>
              </CardHeader>
              <CardContent>
                {topBuyers.length === 0 ? (
                  <div className="grid h-64 place-items-center text-sm text-muted-foreground">
                    No buyers yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={topBuyers} layout="vertical" margin={{ left: 70 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis type="number" className="text-xs" allowDecimals={false} />
                      <YAxis dataKey="name" type="category" className="text-xs" width={80} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          border: '1px solid var(--color-border)',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="styles" fill="#10b981" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Most-used library operations</CardTitle>
              </CardHeader>
              <CardContent>
                {topOps.length === 0 ? (
                  <div className="grid h-64 place-items-center text-sm text-muted-foreground">
                    Save operations to your library to see usage rankings.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {topOps.map((op, i) => {
                      const max = topOps[0]?.useCount ?? 1;
                      const pct = ((op.useCount ?? 0) / max) * 100;
                      return (
                        <div key={op.id} className="text-xs">
                          <div className="mb-0.5 flex items-center justify-between">
                            <span className="truncate font-medium">
                              {i + 1}. {op.name}
                            </span>
                            <span className="ml-2 flex-shrink-0 font-mono tabular-nums">
                              {op.useCount ?? 0}× · {fmtMinutes(op.smv)}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full bg-accent"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof BarChart3;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
          <Icon className="h-4 w-4 text-accent" />
        </div>
        <div className="mt-2 font-display text-2xl font-bold tabular-nums">{value}</div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}
