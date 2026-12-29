"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { User, Branch, PermissionSet } from "@/lib/types";
import { useCapabilities } from "@/components/shell/capabilities-context";
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  EmptyRow,
  EmptyState,
  ErrorBanner,
  FormField,
  PageHeader,
  Table,
} from "@/components/ui";

const ROLES = ["HEAD_ADMIN", "BRANCH_ADMIN", "STAFF"];

export default function UsersPage() {
  const { data: session } = useSession();
  const caps = useCapabilities();
  const canManageUsers = caps.has("users.manage");
  const canDeleteUsers = caps.has("users.delete");
  const canAssignSets = caps.has("permission-sets.manage");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [permissionSets, setPermissionSets] = useState<PermissionSet[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "STAFF",
    branchId: "",
    permissionSetIds: [] as string[],
  });
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const isHeadAdmin = session?.user?.role === "HEAD_ADMIN";

  const fetchUsers = useCallback(async () => {
    try {
      setError("");
      const res = await fetch("/api/users");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load users");
        return;
      }
      setUsers(data.data || []);
    } catch {
      setError("Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchBranches = useCallback(async () => {
    try {
      const res = await fetch("/api/branches");
      const data = await res.json();
      setBranches(data.data || []);
    } catch {
      setBranches([]);
    }
  }, []);

  const fetchPermissionSets = useCallback(async () => {
    if (!canAssignSets) return;
    try {
      const res = await fetch("/api/permission-sets");
      if (!res.ok) return;
      const data = await res.json();
      setPermissionSets(Array.isArray(data.data) ? data.data : []);
    } catch {
      setPermissionSets([]);
    }
  }, [canAssignSets]);

  useEffect(() => {
    fetchUsers();
    fetchBranches();
    fetchPermissionSets();
  }, [fetchUsers, fetchBranches, fetchPermissionSets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/users/${editingId}` : "/api/users";
      const method = editingId ? "PUT" : "POST";
      const body: Record<string, unknown> = { ...form };
      if (editingId && !body.password) delete body.password;
      if (!canAssignSets) delete body.permissionSetIds;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save"));
        return;
      }
      toast.success(editingId ? "User updated" : "User created");
      setShowForm(false);
      setEditingId(null);
      setForm({ name: "", email: "", password: "", role: "STAFF", branchId: "", permissionSetIds: [] });
      fetchUsers();
    } catch {
      setFormError("Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (u: User) => {
    setForm({
      name: u.name,
      email: u.email,
      password: "",
      role: u.role,
      branchId: u.branch?.id || "",
      permissionSetIds: (u.permissionSets || []).map((set) => set.id),
    });
    setEditingId(u.id);
    setShowForm(true);
    setFormError("");
  };

  const togglePermissionSet = (setId: string) => {
    setForm((current) => ({
      ...current,
      permissionSetIds: current.permissionSetIds.includes(setId)
        ? current.permissionSetIds.filter((id) => id !== setId)
        : [...current.permissionSetIds, setId],
    }));
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      setDeleteTarget(null);
      if (res.ok) {
        toast.success("User deleted");
        fetchUsers();
      } else {
        toast.error(data.error || "Failed to delete user");
      }
    } catch {
      toast.error("Failed to delete user");
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(u.isActive ? "User deactivated" : "User activated");
        fetchUsers();
      } else {
        toast.error(data.error || "Failed to update user");
      }
    } catch {
      toast.error("Failed to update user");
    }
  };

  if (!canManageUsers) {
    return (
      <div className="page">
        <ErrorBanner message="Access denied. Admin only." />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="User Management"
        subtitle={`${users.length} users`}
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setShowForm(true);
              setEditingId(null);
              setForm({
                name: "",
                email: "",
                password: "",
                role: "STAFF",
                branchId: session?.user?.branchId || "",
                permissionSetIds: [],
              });
              setFormError("");
            }}
          >
            <Plus size={14} /> Add User
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Drawer
        open={showForm}
        title={editingId ? "Edit User" : "New User"}
        onClose={() => { setShowForm(false); setEditingId(null); }}
        width={canAssignSets ? 600 : 520}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" form="user-drawer-form" variant="primary" busy={saving}>
              {editingId ? "Update User" : "Create User"}
            </Button>
          </div>
        }
      >
        <form id="user-drawer-form" onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Name" required>
              <input required className="w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Email" required>
              <input type="email" required className="w-full" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label={editingId ? "New Password (leave blank to keep)" : "Password"} required={!editingId}>
              <input type="password" className="w-full" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!editingId} minLength={8} />
            </FormField>
            <FormField label="Role">
              <select className="w-full" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} disabled={!isHeadAdmin}>
                {ROLES.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}
              </select>
            </FormField>
            {isHeadAdmin && (
              <FormField label="Branch" required span={2}>
                <select className="w-full" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required>
                  <option value="">Select branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </FormField>
            )}
            {canAssignSets && (
              <FormField label="Permission Sets" span={2}>
                {permissionSets.length === 0 ? (
                  <p className="text-[12px] text-ink-muted">
                    No permission sets yet. Create one under Setup → Permission Sets.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {permissionSets.map((set) => {
                      const checked = form.permissionSetIds.includes(set.id);
                      return (
                        <label
                          key={set.id}
                          className={`flex cursor-pointer items-start gap-2 rounded border px-2.5 py-2 text-[12px] ${
                            checked ? "border-brand bg-brand-light" : "border-line bg-white"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={checked}
                            onChange={() => togglePermissionSet(set.id)}
                          />
                          <span>
                            <span className="block font-medium text-ink">{set.name}</span>
                            <span className="block text-[11px] text-ink-muted">
                              {set.capabilities.length} capabilities
                              {set.isActive ? "" : " · inactive"}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </FormField>
            )}
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete user"
        message={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="page-scroll">
        {!loading && users.length === 0 && !error ? (
          <EmptyState message="No users yet — add your first team member." />
        ) : (
          <Table columns={["Name", "Email", "Role", "Branch", "Permission Sets", "Status", "Actions"]}>
            {users.map((u) => (
              <tr key={u.id} className="text-[12px]">
                <td className="font-medium text-ink">{u.name}</td>
                <td className="text-ink-muted">{u.email}</td>
                <td>
                  <Badge color={u.role === "HEAD_ADMIN" ? "purple" : u.role === "BRANCH_ADMIN" ? "blue" : "gray"}>
                    {u.role.replace("_", " ")}
                  </Badge>
                </td>
                <td className="text-ink-muted">{u.branch?.name || "—"}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {(u.permissionSets || []).length === 0 ? (
                      <span className="text-ink-muted">—</span>
                    ) : (
                      (u.permissionSets || []).map((set) => (
                        <Badge key={set.id} color="blue">
                          {set.name}
                        </Badge>
                      ))
                    )}
                  </div>
                </td>
                <td>
                  <Badge color={u.isActive ? "green" : "red"}>
                    {u.isActive ? "Active" : "Inactive"}
                  </Badge>
                </td>
                <td className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(u)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleToggleActive(u)}>
                    {u.isActive ? "Deactivate" : "Activate"}
                  </Button>
                  {canDeleteUsers && u.id !== session?.user?.id && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteTarget({ id: u.id, name: u.email })}>
                      <Trash2 size={12} /> Delete
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {users.length === 0 && <EmptyRow colSpan={7} message={loading ? "Loading…" : "No users found"} />}
          </Table>
        )}
      </div>
    </div>
  );
}
