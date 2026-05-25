'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores/auth-store';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { InlineLoader } from '@/components/shared/loaders';
import {
  useTenantUsers,
  createTenantUser,
  updateUserRole,
  setUserStatus,
  type CreateUserInput,
} from '@/lib/hooks/use-users';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '@/lib/utils/rbac';
import { cn } from '@/lib/utils';
import { Plus, X, Loader2, UserPlus, UserMinus, Search, Lock } from 'lucide-react';
import type { UserRole } from '@/types';

const ROLES: UserRole[] = [
  'factory_admin',
  'ie_manager',
  'ie_officer',
  'planning_manager',
  'production_manager',
  'supervisor',
  'viewer',
];

export default function UsersPage() {
  const { user: currentUser, hasPermission } = useAuthStore();
  const canManage = hasPermission('users.manage');
  const { users, loading } = useTenantUsers();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  if (!canManage) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No access</p>
          <p className="text-sm text-muted-foreground">
            You don't have permission to manage users.
          </p>
        </CardContent>
      </Card>
    );
  }

  const filtered = users.filter((u) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      u.email.toLowerCase().includes(term) ||
      u.displayName?.toLowerCase().includes(term) ||
      u.role.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage team members and their roles. New users are created with an email and password
            that they can use to sign in immediately.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <UserPlus className="h-4 w-4" /> New user
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="relative max-w-sm">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name, email, or role…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8"><InlineLoader message="Loading users…" /></div>
          ) : filtered.length === 0 ? (
            <div className="grid place-items-center gap-2 p-12 text-center">
              <p className="font-medium">No users match</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left">User</th>
                    <th className="px-4 py-2 text-left">Email</th>
                    <th className="px-4 py-2 text-left">Role</th>
                    <th className="px-4 py-2 text-left">Status</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    return (
                      <tr key={u.id} className="border-t hover:bg-muted/20">
                        <td className="px-4 py-2">
                          <div className="font-medium">
                            {u.displayName ?? '—'}
                            {isSelf && (
                              <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-xs text-muted-foreground font-mono">
                          {u.email}
                        </td>
                        <td className="px-4 py-2">
                          {isSelf ? (
                            <span className="text-xs">{ROLE_LABELS[u.role as UserRole] ?? u.role}</span>
                          ) : (
                            <RoleSelect
                              currentRole={u.role as UserRole}
                              onChange={async (newRole) => {
                                try {
                                  await updateUserRole(u.id, newRole);
                                  toast.success(`Role changed to ${ROLE_LABELS[newRole]}`);
                                } catch (err) {
                                  console.error(err);
                                  toast.error(err instanceof Error ? err.message : 'Failed to change role');
                                }
                              }}
                            />
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge status={u.status} />
                        </td>
                        <td className="px-2 py-2">
                          {!isSelf && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={async () => {
                                const next = u.status === 'active' ? 'suspended' : 'active';
                                try {
                                  await setUserStatus(u.id, next);
                                  toast.success(next === 'active' ? 'User reactivated' : 'User suspended');
                                } catch (err) {
                                  console.error(err);
                                  toast.error('Failed to update status');
                                }
                              }}
                            >
                              {u.status === 'active' ? (
                                <><UserMinus className="h-3.5 w-3.5" /> Disable</>
                              ) : (
                                <><UserPlus className="h-3.5 w-3.5" /> Reactivate</>
                              )}
                            </Button>
                          )}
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

      {creating && <CreateUserDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function RoleSelect({
  currentRole,
  onChange,
}: {
  currentRole: UserRole;
  onChange: (role: UserRole) => void;
}) {
  return (
    <Select
      value={currentRole}
      onChange={(e) => onChange(e.target.value as UserRole)}
      className="h-7 text-xs"
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABELS[r]}
        </option>
      ))}
    </Select>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider',
        status === 'active'
          ? 'bg-green-500/15 text-green-700 dark:text-green-400'
          : 'bg-muted text-muted-foreground'
      )}
    >
      {status}
    </span>
  );
}

function CreateUserDialog({ onClose }: { onClose: () => void }) {
  const { tenant } = useAuthStore();
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('ie_officer');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    if (!email.includes('@')) {
      toast.error('Valid email required');
      return;
    }
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (!displayName.trim()) {
      toast.error('Display name required');
      return;
    }
    setSaving(true);
    try {
      const input: CreateUserInput = {
        email: email.trim().toLowerCase(),
        password,
        displayName: displayName.trim(),
        role,
      };
      await createTenantUser(tenant.id, input);
      toast.success(`User ${input.email} created. They can sign in now.`);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create user';
      console.error('[create user] failed', err);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const permissionsPreview = ROLE_PERMISSIONS[role] ?? [];

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-lg border bg-card text-card-foreground shadow-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-display text-lg font-semibold">New user</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email *</Label>
            <Input
              id="email"
              type="email"
              autoFocus
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="newuser@example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="displayName">Display name *</Label>
            <Input
              id="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Jane Doe"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Initial password *</Label>
            <Input
              id="password"
              type="text"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
            <p className="text-xs text-muted-foreground">
              Share this with the user securely. They can change it after signing in.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role">Role</Label>
            <Select id="role" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </Select>
            <div className="mt-2 rounded-md border bg-muted/30 p-2.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Permissions granted ({permissionsPreview.length})
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {permissionsPreview.slice(0, 8).map((p) => (
                  <span key={p} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                    {p}
                  </span>
                ))}
                {permissionsPreview.length > 8 && (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    +{permissionsPreview.length - 8} more
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create user
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
