"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import type { User, Branch } from "@/lib/types";
import { PageHeader, EmptyRow, EmptyState, Modal, ConfirmDialog, Badge, Button } from "@/components/ui";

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

  const isHeadAdmin = session?.user?.role === "HEAD_ADMIN";

  const fetchUsers = useCallback(async () => {
    try {
      setError("");
      const res = await fetch("/api/users");
      const data = await res.json();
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
    setError("");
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
      if (!res.ok) { setError(data.error || "Failed to save"); return; }
      setShowForm(false);
      setEditingId(null);
      setForm({ name: "", email: "", password: "", role: "STAFF", branchId: "" });
      fetchUsers();
    } catch {
      setError("Failed to save user");
    }
  };

  const handleEdit = (u: User) => {
    setForm({ name: u.name, email: u.email, password: "", role: u.role, branchId: u.branch?.id || "" });
    setEditingId(u.id);
    setShowForm(true);
    setError("");
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await fetch(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      fetchUsers();
    } catch {
      console.error("Failed to delete user");
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      await fetch(`/api/users/${u.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      fetchUsers();
    } catch {
      console.error("Failed to update user");
    }
  };

  if (!isHeadAdmin && session?.user?.role !== "BRANCH_ADMIN") {
    return <div className="page page-scroll p-4"><div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-lg">Access denied. Admin only.</div></div>;
  }

  return (
    <div className="page">
      <PageHeader
        title="User Management"
        subtitle={`${users.length} users`}
        actions={
          <Button variant="primary" onClick={() => { setShowForm(true); setEditingId(null); setForm({ name: "", email: "", password: "", role: "STAFF", branchId: session?.user?.branchId || "" }); setError(""); }}>
            + Add User
          </Button>
        }
      />

      {error && <div className="bg-[#fdecec] border border-[#fdecec] text-[#970312] px-3 py-2 text-[12px] mb-3 rounded">{error}</div>}

      <Modal open={showForm} title={editingId ? "Edit User" : "New User"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Name *</label><input required className="w-full border border-line rounded bg-white" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Email *</label><input type="email" required className="w-full border border-line rounded bg-white" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">{editingId ? "New Password (leave blank to keep)" : "Password *"}</label><input type="password" className="w-full border border-line rounded bg-white" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required={!editingId} minLength={8} /></div>
            <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Role</label><select className="w-full border border-line rounded bg-white" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} disabled={!isHeadAdmin}>{ROLES.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}</select></div>
            {isHeadAdmin && <div><label className="text-[11px] font-bold block mb-1 text-ink-muted">Branch</label><select className="w-full border border-line rounded bg-white" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} required>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="primary">{editingId ? "Update" : "Create"}</Button>
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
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
          <EmptyState message="No users yet — use + Add User to create the first one." />
        ) : (
          <div className="bg-white border border-line overflow-hidden rounded">
            <table className="text-[12px]">
              <thead>
                <tr>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Name</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Email</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Role</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Branch</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Status</th>
                  <th className="text-ink-muted font-bold text-left pb-2 px-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-[#ecebea]">
                    <td className="py-2 font-medium text-ink">{u.name}</td>
                    <td className="py-2 text-ink-muted">{u.email}</td>
                    <td className="py-2">
                      <Badge color={u.role === "HEAD_ADMIN" ? "purple" : u.role === "BRANCH_ADMIN" ? "blue" : "gray"}>
                        {u.role.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="py-2 text-ink-muted">{u.branch?.name || "—"}</td>
                    <td className="py-2">
                      <Badge color={u.isActive ? "green" : "red"}>
                        {u.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="py-2">
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(u)}>Edit</Button>
                      <Button variant="ghost" size="sm" onClick={() => handleToggleActive(u)}>
                        {u.isActive ? "Deactivate" : "Activate"}
                      </Button>
                      {isHeadAdmin && u.id !== session?.user?.id && (
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: u.id, name: u.email })}>Delete</Button>
                      )}
                    </td>
                  </tr>
                ))}
                {users.length === 0 && <EmptyRow colSpan={6} message={loading ? "Loading…" : "No users found"} />}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
