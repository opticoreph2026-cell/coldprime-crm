"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { User, Branch } from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyRow,
  EmptyState,
  ErrorBanner,
  FormField,
  Modal,
  PageHeader,
  Table,
} from "@/components/ui";

const ROLES = ["HEAD_ADMIN", "BRANCH_ADMIN", "STAFF"];

export default function UsersPage() {
  const { data: session } = useSession();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "STAFF", branchId: "" });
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

  useEffect(() => {
    fetchUsers();
    fetchBranches();
  }, [fetchUsers, fetchBranches]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const url = editingId ? `/api/users/${editingId}` : "/api/users";
      const method = editingId ? "PUT" : "POST";
      const body: Record<string, string | boolean | undefined> = { ...form };
      if (editingId && !body.password) delete body.password;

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
      setForm({ name: "", email: "", password: "", role: "STAFF", branchId: "" });
      fetchUsers();
    } catch {
      setFormError("Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (u: User) => {
    setForm({ name: u.name, email: u.email, password: "", role: u.role, branchId: u.branch?.id || "" });
    setEditingId(u.id);
    setShowForm(true);
    setFormError("");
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

  if (!isHeadAdmin && session?.user?.role !== "BRANCH_ADMIN") {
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
              setForm({ name: "", email: "", password: "", role: "STAFF", branchId: session?.user?.branchId || "" });
              setFormError("");
            }}
          >
            <Plus size={14} /> Add User
          </Button>
        }
      />

      <ErrorBanner message={error} />

      <Modal open={showForm} title={editingId ? "Edit User" : "New User"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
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
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update" : "Create"}</Button>
          </div>
        </form>
      </Modal>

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
          <Table columns={["Name", "Email", "Role", "Branch", "Status", "Actions"]}>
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
                  {isHeadAdmin && u.id !== session?.user?.id && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteTarget({ id: u.id, name: u.email })}>
                      <Trash2 size={12} /> Delete
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {users.length === 0 && <EmptyRow colSpan={6} message={loading ? "Loading…" : "No users found"} />}
          </Table>
        )}
      </div>
    </div>
  );
}
