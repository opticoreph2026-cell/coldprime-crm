"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, ErrorBanner, FormField, LoadingState, Modal } from "@/components/ui";

export function ProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", signatureEmail: "" });

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    fetch("/api/profile")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
        } else {
          setForm({
            name: data.name || "",
            email: data.email || "",
            phone: data.phone || "",
            signatureEmail: data.signatureEmail || "",
          });
        }
      })
      .catch(() => setError("Failed to load profile"))
      .finally(() => setLoading(false));
  }, [open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone || null,
          signatureEmail: form.signatureEmail || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save profile");
        return;
      }
      toast.success("Profile updated");
      onClose();
      router.refresh();
    } catch {
      setError("Network error while saving profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="My Profile" onClose={onClose} width={460}>
      {loading ? (
        <LoadingState message="Loading profile…" />
      ) : (
        <form onSubmit={handleSave} className="space-y-3">
          <ErrorBanner message={error} />
          <FormField label="Full Name" required>
            <input
              required
              className="w-full"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </FormField>
          <FormField label="Account Email">
            <input className="w-full bg-shell text-ink-muted" value={form.email} disabled />
          </FormField>
          <FormField label="Mobile / Phone">
            <input
              className="w-full"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+63 917 000 0000"
            />
          </FormField>
          <FormField label="Email Signature Address">
            <input
              type="email"
              className="w-full"
              value={form.signatureEmail}
              onChange={(e) => setForm({ ...form, signatureEmail: e.target.value })}
              placeholder="name@coldprimecorporation.com"
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>Save Profile</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
