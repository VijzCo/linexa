'use client';

import { useState } from 'react';
import { useAuthStore } from '@/lib/stores/auth-store';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent } from '@/components/ui/card';
import { FactoriesPanel } from '@/components/admin/factories-panel';
import { DepartmentsPanel } from '@/components/admin/departments-panel';
import { ProductionLinesPanel } from '@/components/admin/lines-panel';
import { MachinesPanel } from '@/components/admin/machines-panel';
import { MotionLibraryPanel } from '@/components/admin/motion-library-panel';
import { LookupCrudPanel } from '@/components/admin/lookup-crud-panel';
import { ThreadSpoolsPanel } from '@/components/admin/thread-spools-panel';
import { cn } from '@/lib/utils';
import {
  Building2,
  Boxes,
  Activity,
  Cpu,
  Layers,
  Tag,
  Eye,
  Users,
  Lock,
  Scissors,
} from 'lucide-react';

type TabKey =
  | 'factories'
  | 'departments'
  | 'lines'
  | 'machines'
  | 'motion'
  | 'threadSpools'
  | 'seamTypes'
  | 'seamVisibility'
  | 'buyers';

interface Tab {
  key: TabKey;
  label: string;
  icon: typeof Building2;
  permission: 'factories.read' | 'lines.read' | 'smv.read' | 'settings.read' | 'styles.read';
}

const TABS: Tab[] = [
  { key: 'factories', label: 'Factories', icon: Building2, permission: 'factories.read' },
  { key: 'departments', label: 'Departments', icon: Boxes, permission: 'factories.read' },
  { key: 'lines', label: 'Production Lines', icon: Activity, permission: 'lines.read' },
  { key: 'machines', label: 'Machines', icon: Cpu, permission: 'factories.read' },
  { key: 'motion', label: 'Motion Library', icon: Layers, permission: 'smv.read' },
  { key: 'threadSpools', label: 'Thread Spools', icon: Scissors, permission: 'settings.read' },
  { key: 'seamTypes', label: 'Seam Types', icon: Tag, permission: 'settings.read' },
  { key: 'seamVisibility', label: 'Seam Visibility', icon: Eye, permission: 'settings.read' },
  { key: 'buyers', label: 'Buyers', icon: Users, permission: 'styles.read' },
];

export default function SettingsPage() {
  const { hasPermission } = useAuthStore();
  const [activeTab, setActiveTab] = useState<TabKey>('factories');

  const visibleTabs = TABS.filter((t) => hasPermission(t.permission));

  // If user has no permission for the active tab (shouldn't happen, but defensive),
  // fall back to the first visible tab
  if (visibleTabs.length > 0 && !visibleTabs.find((t) => t.key === activeTab)) {
    setActiveTab(visibleTabs[0]!.key);
  }

  if (visibleTabs.length === 0) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No access</p>
          <p className="text-sm text-muted-foreground">
            You don't have permission to view any settings sections.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Factory hierarchy, machines, library data, and other master records.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        {/* Tabs sidebar */}
        <nav className="flex flex-row gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const isActive = t.key === activeTab;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  'flex flex-shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-accent/15 text-accent'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active panel */}
        <Card>
          <CardContent className="p-5">
            {activeTab === 'factories' && <FactoriesPanel />}
            {activeTab === 'departments' && <DepartmentsPanel />}
            {activeTab === 'lines' && <ProductionLinesPanel />}
            {activeTab === 'machines' && <MachinesPanel />}
            {activeTab === 'motion' && <MotionLibraryPanel />}
            {activeTab === 'threadSpools' && <ThreadSpoolsPanel />}
            {activeTab === 'seamTypes' && (
              <LookupCrudPanel
                title="Seam Types"
                description="Tenant-wide seam type list. Used when saving operations to the library."
                collectionPathFn={COLLECTIONS.seamTypes}
                writePermission="settings.write"
                nameLabel="Seam type name"
                namePlaceholder="e.g. Lockstitch single needle"
              />
            )}
            {activeTab === 'seamVisibility' && (
              <LookupCrudPanel
                title="Seam Visibility"
                description="Visibility classifications: top, internal, hidden, etc."
                collectionPathFn={COLLECTIONS.seamVisibility}
                writePermission="settings.write"
                nameLabel="Visibility name"
                namePlaceholder="e.g. Top visible"
              />
            )}
            {activeTab === 'buyers' && (
              <LookupCrudPanel
                title="Buyers"
                description="Customers / brands you produce for. Linked from Styles."
                collectionPathFn={COLLECTIONS.buyers}
                writePermission="styles.write"
                hasActive={false}
                nameLabel="Buyer name"
                namePlaceholder="e.g. Decathlon"
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
