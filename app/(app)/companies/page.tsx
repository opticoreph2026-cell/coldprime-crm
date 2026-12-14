"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { COMPANY_TYPES, COMPANY_TYPE_LABELS } from "@/lib/enums";
import type { Company } from "@/lib/types";
import type { SavedListView } from "@/lib/list-view";
import { ListView } from "@/components/crm/list-view";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormField,
  Modal,
  NoticeBanner,
  PageHeader,
  Pagination,
  SearchInput,
} from "@/components/ui";

const emptyForm = {
  name: "", type: "OTHER", industry: "Other", email: "",
  mobile1: "", mobile2: "", mobile3: "",
  landline1: "", landline2: "", landline3: "",
  address: "", website: "", status: "Active", notes: "", source: "",
};

const TYPE_LABELS = COMPANY_TYPE_LABELS;

const ACCREDITATION_LABELS: Record<string, string> = {
  DOCUMENTS_SUBMITTED: "Docs Submitted",
  UNDER_REVIEW: "Under Review",
  ACCREDITED: "Accredited",
  REJECTED: "Rejected",
};

const ACCREDITATION_BADGE: Record<string, string> = {
  DOCUMENTS_SUBMITTED: "blue",
  UNDER_REVIEW: "yellow",
  ACCREDITED: "green",
  REJECTED: "red",
};

const COMPANY_BUILT_IN_VIEWS: SavedListView[] = [
  { id: "all", name: "All Companies", filters: {} },
  { id: "accredited", name: "Accredited", filters: { accrFilter: "ACCREDITED" } },
  { id: "replied", name: "Outreach Replied", filters: { outreachFilter: "REPLIED" } },
  { id: "not_emailed", name: "Not Emailed", filters: { outreachFilter: "NONE" } },
];

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function phoneLabel(c: Company): string {
  const phones = [c.mobile1, c.mobile2, c.mobile3].filter(Boolean);
  if (phones.length === 0) return "—";
  return phones[0] + (phones.length > 1 ? ` +${phones.length - 1}` : "");
}

function landlineLabel(c: Company): string {
  const lines = [c.landline1, c.landline2, c.landline3].filter(Boolean);
  if (lines.length === 0) return "—";
  return lines[0] + (lines.length > 1 ? ` +${lines.length - 1}` : "");
}

const industries = [
  "General Contractor",
  "Architectural",
  "Construction",
  "Business Process Outsourcing (BPO)",
  "Security Systems",
  "Hotel",
  "Hospital",
  "Restaurant",
  "Retail",
  "Government",
  "Manufacturing",
  "Real Estate",
  "Education",
  "IT / Technology",
  "Healthcare",
  "Other",
];
const fallbackStatuses = ["Active", "Inactive", "Pending", "Prospect", "Archived"];

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [accrFilter, setAccrFilter] = useState("");
  const [outreachFilter, setOutreachFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [apiError, setApiError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [mobiles, setMobiles] = useState([""]);
  const [landlines, setLandlines] = useState([""]);
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [replyMsg, setReplyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [statuses, setStatuses] = useState<string[]>(fallbackStatuses);
  const [industryList, setIndustryList] = useState<string[]>(industries);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setShowForm(true);
      setEditingId(null);
      setForm(emptyForm);
    }
    const accr = params.get("accreditation");
    if (accr) setAccrFilter(accr);
  }, []);

  useEffect(() => {
    fetch("/api/status-definitions?type=industry")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) {
          const names = d.map((s: { name: string }) => s.name);
          if (names.length > 0) setIndustryList(names);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/status-definitions")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) {
          const companyStatuses = d
            .filter((s: { type: string }) => s.type === "company")
            .map((s: { name: string }) => s.name);
          if (companyStatuses.length > 0) setStatuses(companyStatuses);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchCompanies = useCallback(async () => {
    try {
      setApiError("");
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusFilter) params.set("status", statusFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (accrFilter) params.set("accreditation", accrFilter);
      if (outreachFilter) params.set("outreach", outreachFilter);
      const res = await fetch(`/api/companies?${params}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        setApiError(data.error || "Failed to load companies");
        setCompanies([]);
      } else {
        setCompanies(data.data || []);
        setTotal(data.pagination?.total || 0);
      }
    } catch (error) {
      console.error("Failed to fetch companies:", error);
      setApiError("Failed to load companies");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, outreachFilter, typeFilter, accrFilter]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const syncPhoneFields = (mobs: string[], lins: string[]) => {
    setForm((prev) => ({
      ...prev,
      mobile1: mobs[0] || "", mobile2: mobs[1] || "", mobile3: mobs[2] || "",
      landline1: lins[0] || "", landline2: lins[1] || "", landline3: lins[2] || "",
    }));
  };

  const addMobile = () => { const next = [...mobiles, ""]; setMobiles(next); syncPhoneFields(next, landlines); };
  const removeMobile = (i: number) => { const next = mobiles.filter((_, idx) => idx !== i); setMobiles(next); syncPhoneFields(next, landlines); };
  const updateMobile = (i: number, val: string) => { const next = [...mobiles]; next[i] = val; setMobiles(next); syncPhoneFields(next, landlines); };

  const addLandline = () => { const next = [...landlines, ""]; setLandlines(next); syncPhoneFields(mobiles, next); };
  const removeLandline = (i: number) => { const next = landlines.filter((_, idx) => idx !== i); setLandlines(next); syncPhoneFields(mobiles, next); };
  const updateLandline = (i: number, val: string) => { const next = [...landlines]; next[i] = val; setLandlines(next); syncPhoneFields(mobiles, next); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);
    const url = editingId ? `/api/companies/${editingId}` : "/api/companies";
    const method = editingId ? "PUT" : "POST";
    try {
      const payload = editingId && editingVersion !== undefined ? { ...form, version: editingVersion } : form;
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (res.ok) {
        toast.success(editingId ? "Company updated" : "Company created");
        setShowForm(false);
        setEditingId(null);
        setEditingVersion(undefined);
        setForm(emptyForm);
        setMobiles([""]);
        setLandlines([""]);
        fetchCompanies();
      } else if (res.status === 409 && data.code === "CONFLICT") {
        setFormError(data.error || "This record was updated by another user. Close and reopen to see the latest version.");
        fetchCompanies();
      } else if (res.status === 409 && data.duplicate) {
        setFormError(`Possible duplicate: "${data.duplicate.name}" (email: ${data.duplicate.email || "none"}, phone: ${data.duplicate.mobile1 || "none"})`);
      } else {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save"));
      }
    } catch {
      setFormError("Network error");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (c: Company) => {
    setFormError("");
    setForm({
      name: c.name, type: c.type || "OTHER", industry: c.industry, email: c.email || "",
      mobile1: c.mobile1 || "", mobile2: c.mobile2 || "", mobile3: c.mobile3 || "",
      landline1: c.landline1 || "", landline2: c.landline2 || "", landline3: c.landline3 || "",
      address: c.address || "", website: c.website || "", status: c.status, notes: c.notes || "", source: c.source || "",
    });
    const mobs = [c.mobile1, c.mobile2, c.mobile3].filter((p): p is string => Boolean(p));
    const lins = [c.landline1, c.landline2, c.landline3].filter((p): p is string => Boolean(p));
    setMobiles(mobs.length > 0 ? mobs : [""]);
    setLandlines(lins.length > 0 ? lins : [""]);
    setEditingId(c.id);
    setEditingVersion(c.version);
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/companies/${deleteTarget.id}`, { method: "DELETE" });
    setDeleteTarget(null);
    if (res.ok) {
      toast.success("Company deleted");
      fetchCompanies();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to delete company");
    }
  };

  const handleCheckReplies = async () => {
    setCheckingReplies(true);
    setReplyMsg(null);
    try {
      const res = await fetch("/api/emails/check-replies", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setReplyMsg({
          ok: true,
          text: `Checked ${data.checked} inbox messages — ${data.repliesFound} replies matched${data.companies?.length ? `: ${data.companies.join(", ")}` : ""}.`,
        });
        fetchCompanies();
      } else {
        setReplyMsg({ ok: false, text: data.error || "Reply check failed" });
      }
    } catch {
      setReplyMsg({ ok: false, text: "Reply check failed" });
    } finally {
      setCheckingReplies(false);
    }
  };

  const hasFilters = Boolean(search || debouncedSearch || statusFilter || typeFilter || accrFilter || outreachFilter);

  const companyBulkActions = useMemo(
    () => [
      {
        id: "export-csv",
        label: "Export Selected CSV",
        variant: "secondary" as const,
        onClick: (selected: Company[]) => {
          const headers = ["Name", "Type", "Industry", "Email", "Mobile", "Landline", "Status", "Accreditation", "Outreach", "Contacts", "Projects"];
          const lines = [
            headers.join(","),
            ...selected.map((c) =>
              [
                c.name,
                TYPE_LABELS[c.type] || c.type,
                c.industry,
                c.email || "",
                phoneLabel(c),
                landlineLabel(c),
                c.status,
                c.accreditationStatus || "NOT_STARTED",
                c.outreachStatus || "NONE",
                c.contacts.length,
                c.projects.length,
              ]
                .map(csvEscape)
                .join(",")
            ),
          ];
          const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `companies-selected-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          toast.success(`Exported ${selected.length} selected companies`);
        },
      },
    ],
    []
  );

  return (
    <div className="page">
      <PageHeader
        title="Companies"
        subtitle={`${total} potential clients total`}
        actions={
          <>
            <Button variant="secondary" onClick={handleCheckReplies} busy={checkingReplies}>
              <RefreshCw size={14} /> Check replies
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setShowForm(true);
                setEditingId(null);
                setFormError("");
                setForm(emptyForm);
                setMobiles([""]);
                setLandlines([""]);
              }}
            >
              <Plus size={14} /> Add Company
            </Button>
          </>
        }
      />

      {replyMsg && (replyMsg.ok ? <NoticeBanner message={replyMsg.text} /> : <ErrorBanner message={replyMsg.text} />)}

      {apiError && (
        <ErrorBanner message={`${apiError} — Ensure an active branch is selected in the top bar.`}>
          <Button variant="secondary" size="sm" onClick={fetchCompanies}>Retry</Button>
        </ErrorBanner>
      )}

      <Modal open={showForm} title={editingId ? "Edit Company" : "New Company"} onClose={() => { setShowForm(false); setEditingId(null); }}>
        <form onSubmit={handleSubmit}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company Name" required>
              <input required className="w-full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Client Type">
              <select className="w-full" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {COMPANY_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t] || t}</option>)}
              </select>
            </FormField>
            <FormField label="Industry">
              <select className="w-full" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })}>
                {(industryList.includes(form.industry) ? industryList : [form.industry, ...industryList]).map((i) => <option key={i}>{i}</option>)}
              </select>
            </FormField>
            <FormField label="Email">
              <input type="email" className="w-full" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Website">
              <input className="w-full" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </FormField>
            <FormField label="Status">
              <select className="w-full" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {statuses.map((s) => <option key={s}>{s}</option>)}
              </select>
            </FormField>
            <FormField label="Address" span={2}>
              <input className="w-full" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </FormField>

            <div className="sm:col-span-2">
              <label className="field-label">Mobile Numbers</label>
              {mobiles.map((val, i) => (
                <div key={i} className="mb-1.5 flex gap-2">
                  <input className="flex-1" value={val} onChange={(e) => updateMobile(i, e.target.value)} placeholder="0917-123-4567" />
                  {mobiles.length > 1 && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => removeMobile(i)} title="Remove mobile">
                      <X size={14} />
                    </Button>
                  )}
                </div>
              ))}
              {mobiles.length < 3 && (
                <Button variant="secondary" size="sm" onClick={addMobile}>+ Add Mobile</Button>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="field-label">Landline Numbers</label>
              {landlines.map((val, i) => (
                <div key={i} className="mb-1.5 flex gap-2">
                  <input className="flex-1" value={val} onChange={(e) => updateLandline(i, e.target.value)} placeholder="(032) 123-4567" />
                  {landlines.length > 1 && (
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => removeLandline(i)} title="Remove landline">
                      <X size={14} />
                    </Button>
                  )}
                </div>
              ))}
              {landlines.length < 3 && (
                <Button variant="secondary" size="sm" onClick={addLandline}>+ Add Landline</Button>
              )}
            </div>

            <FormField label="Source" span={2}>
              <input className="w-full" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Referral, Website, Walk-in..." />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea rows={2} className="w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" busy={saving}>{editingId ? "Update Company" : "Create Company"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete company"
        message={`Delete "${deleteTarget?.name}"? Contacts, leads and projects linked to it will also be removed. This cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search companies..." value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}>
          <option value="">All Types</option>
          {COMPANY_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t] || t}</option>)}
        </select>
        <select value={accrFilter} onChange={(e) => { setAccrFilter(e.target.value); setPage(1); }} title="Accreditation status">
          <option value="">All Accreditation</option>
          <option value="NOT_STARTED">Not started</option>
          {Object.keys(ACCREDITATION_LABELS).map((k) => <option key={k} value={k}>{ACCREDITATION_LABELS[k]}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {statuses.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={outreachFilter} onChange={(e) => { setOutreachFilter(e.target.value); setPage(1); }}>
          <option value="">All Outreach</option>
          <option value="NONE">Not emailed</option>
          <option value="EMAILED">Emailed</option>
          <option value="REPLIED">Replied</option>
        </select>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setTypeFilter("");
              setAccrFilter("");
              setStatusFilter("");
              setOutreachFilter("");
              setPage(1);
            }}
          >
            Clear
          </Button>
        )}
      </div>

      <div className="page-scroll">
        {apiError ? (
          <EmptyState message="Unable to load companies. Check that an active branch is selected and try again." />
        ) : (
          <ListView<Company>
            listKey="companies"
            rows={companies}
            getRowId={(c) => c.id}
            loading={loading}
            hasActiveFilters={Boolean(hasFilters)}
            emptyMessage="No companies yet — add your first potential client."
            emptyFilteredMessage="No companies match the active filters"
            emptyAction={
              <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
                <Plus size={14} /> Add Company
              </Button>
            }
            builtInViews={COMPANY_BUILT_IN_VIEWS}
            activeFilters={{
              search,
              typeFilter,
              accrFilter,
              statusFilter,
              outreachFilter,
            }}
            onApplyView={(view) => {
              const f = view.filters || {};
              setSearch(f.search || "");
              setTypeFilter(f.typeFilter || "");
              setAccrFilter(f.accrFilter || "");
              setStatusFilter(f.statusFilter || "");
              setOutreachFilter(f.outreachFilter || "");
              setPage(1);
            }}
            bulkActions={companyBulkActions}
            columns={[
              {
                key: "name",
                label: "Company",
                locked: true,
                sortable: true,
                sortValue: (c) => c.name,
                cellClassName: "font-medium",
                render: (c) => (
                  <Link href={`/companies/${c.id}`} className="text-brand hover:underline">
                    {c.name}
                  </Link>
                ),
              },
              {
                key: "type",
                label: "Type",
                sortable: true,
                sortValue: (c) => TYPE_LABELS[c.type] || c.type,
                render: (c) => <Badge color="gray">{TYPE_LABELS[c.type] || c.type}</Badge>,
              },
              {
                key: "industry",
                label: "Industry",
                sortable: true,
                sortValue: (c) => c.industry,
                render: (c) => c.industry,
              },
              {
                key: "email",
                label: "Email",
                sortable: true,
                sortValue: (c) => c.email || "",
                render: (c) => c.email || "—",
              },
              {
                key: "mobile",
                label: "Mobile",
                cellClassName: "whitespace-nowrap",
                render: (c) => phoneLabel(c),
              },
              {
                key: "landline",
                label: "Landline",
                defaultHidden: false,
                cellClassName: "whitespace-nowrap",
                render: (c) => landlineLabel(c),
              },
              {
                key: "status",
                label: "Status",
                sortable: true,
                sortValue: (c) => c.status,
                render: (c) => (
                  <Badge color={c.status === "Active" ? "green" : c.status === "Inactive" ? "gray" : "blue"}>
                    {c.status}
                  </Badge>
                ),
              },
              {
                key: "accreditation",
                label: "Accreditation",
                sortable: true,
                sortValue: (c) => c.accreditationStatus || "NOT_STARTED",
                render: (c) =>
                  c.accreditationStatus && c.accreditationStatus !== "NOT_STARTED" ? (
                    <Badge color={ACCREDITATION_BADGE[c.accreditationStatus] || "gray"}>
                      {ACCREDITATION_LABELS[c.accreditationStatus] || c.accreditationStatus}
                    </Badge>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  ),
              },
              {
                key: "outreach",
                label: "Outreach",
                sortable: true,
                sortValue: (c) => c.outreachStatus || "",
                render: (c) =>
                  c.outreachStatus ? (
                    <Badge
                      color={c.outreachStatus === "REPLIED" ? "green" : "blue"}
                      title={
                        c.outreachStatus === "REPLIED" && c.lastRepliedAt
                          ? `Replied: ${new Date(c.lastRepliedAt).toLocaleString()}`
                          : c.lastEmailedAt
                            ? `Emailed: ${new Date(c.lastEmailedAt).toLocaleString()}`
                            : ""
                      }
                    >
                      {c.outreachStatus}
                    </Badge>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  ),
              },
              {
                key: "contacts",
                label: "Contacts",
                sortable: true,
                sortValue: (c) => c.contacts.length,
                render: (c) => c.contacts.length,
              },
              {
                key: "projects",
                label: "Projects",
                sortable: true,
                sortValue: (c) => c.projects.length,
                render: (c) => c.projects.length,
              },
              {
                key: "actions",
                label: "Actions",
                locked: true,
                cellClassName: "whitespace-nowrap",
                render: (c) => (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => handleEdit(c)}>
                      <Pencil size={12} /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => setDeleteTarget({ id: c.id, name: c.name })}
                    >
                      <Trash2 size={12} /> Delete
                    </Button>
                  </>
                ),
              },
            ]}
          />
        )}
      </div>

      {total > 50 && <Pagination page={page} total={total} onPage={setPage} />}
    </div>
  );
}
