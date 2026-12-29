"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Pencil,
  Target,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  CONTACT_ROLES,
  DISQUALIFICATION_REASONS,
  LEAD_SOURCES,
  LEAD_TYPES,
  LEAD_TYPE_LABELS,
  LOSS_REASONS,
  WIN_REASONS,
  isClosingSemantic,
  type StatusSemantic,
} from "@/lib/enums";
import type { CompanyOption, Competitor, Opportunity, OpportunityContactRole } from "@/lib/types";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { ActivityFeed } from "@/components/crm/activity-feed";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordPath } from "@/components/crm/record-path";
import { RecordTabs } from "@/components/crm/record-tabs";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { fmtMoney } from "@/lib/format-number";
import {
  Badge,
  Button,
  CollapsibleSection,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  FormField,
  LoadingState,
  Modal,
  MoneyInput,
} from "@/components/ui";

type StatusDefinitionRow = {
  id: string;
  name: string;
  semantic: StatusSemantic | null;
  probability: number | null;
  sortOrder: number;
};

const PRIORITIES = ["Low", "Medium", "High"];
const TYPE_LABELS = LEAD_TYPE_LABELS;

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

const toList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const emptyForm = {
  companyId: "",
  contactId: "",
  type: "PROJECT_BID",
  status: "",
  priority: "Medium",
  source: "",
  industry: "",
  estimatedValue: "",
  manualDiscount: "",
  manualTax: "",
  manualCogs: "",
  legacyAmount: "",
  nextFollowUp: "",
  closeDate: "",
  nextStep: "",
  ownerId: "",
  assignedTo: "",
  competitorId: "",
  productsOfInterest: "",
  teamMembers: "",
  bidInvitationDate: "",
  bidDeadline: "",
  preBidConferenceAt: "",
  siteVisitDate: "",
  bidBondRequired: false,
  bidBondAmount: "",
  bidSubmissionStatus: "",
  notes: "",
};

export default function OpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const canViewMargin = caps.has("margin.view");
  const [opportunity, setOpportunity] = useState<Opportunity | null>(null);
  const [statusDefs, setStatusDefs] = useState<StatusDefinitionRow[]>([]);
  const [industries, setIndustries] = useState<string[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [contacts, setContacts] = useState<
    { id: string; firstName: string; lastName: string | null }[]
  >([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [duplicates, setDuplicates] = useState<{ id: string; status: string; type: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [outcomeTarget, setOutcomeTarget] = useState<StatusDefinitionRow | null>(null);
  const [outcomeForm, setOutcomeForm] = useState({
    outcomeReason: "",
    outcomeNotes: "",
    competitorId: "",
    outcomePriceGap: "",
    createProject: false,
    projectName: "",
  });
  const [roleForm, setRoleForm] = useState({ contactId: "", role: CONTACT_ROLES[0] as string, isPrimary: false });
  const [roleError, setRoleError] = useState("");
  const [mergeTarget, setMergeTarget] = useState<{ id: string; status: string; type: string } | null>(null);
  const [activeTab, setActiveTab] = useState("details");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await fetch(`/api/opportunities/${id}`);
      if (!res.ok) {
        setError("Opportunity not found");
        return;
      }
      setOpportunity((await res.json()) as Opportunity);
    } catch {
      setError("Failed to load opportunity");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const reloadAll = useCallback(() => {
    load();
    fetch("/api/status-definitions?type=opportunity")
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        setStatusDefs(
          data
            .filter((row: { type?: string }) => row.type === "opportunity")
            .map((row: StatusDefinitionRow) => ({
              id: row.id,
              name: row.name,
              semantic: row.semantic,
              probability: row.probability,
              sortOrder: row.sortOrder,
            }))
        );
      })
      .catch(() => {});
  }, [load]);

  useCrmSync(
    ["opportunity", "quotation", "company", "accreditation", "activity", "project", "status", "notification"],
    reloadAll
  );

  useEffect(() => {
    fetch("/api/status-definitions?type=opportunity")
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        setStatusDefs(
          data
            .filter((row: { type?: string }) => row.type === "opportunity")
            .map((row: StatusDefinitionRow) => ({
              id: row.id,
              name: row.name,
              semantic: row.semantic,
              probability: row.probability,
              sortOrder: row.sortOrder,
            }))
        );
      })
      .catch(() => {});
    fetch("/api/companies?limit=999")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCompanies((d?.data || []).map((c: CompanyOption) => ({ id: c.id, name: c.name }))))
      .catch(() => {});
    fetch("/api/competitors?limit=200")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCompetitors(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAssignableUsers(Array.isArray(d?.data) ? d.data : []))
      .catch(() => {});
    fetch("/api/status-definitions?type=industry")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        if (Array.isArray(d)) setIndustries(d.map((s: { name: string }) => s.name));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!opportunity || statusDefs.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const pendingOutcome = params.get("outcome");
    if (!pendingOutcome || pendingOutcome === opportunity.status) return;
    const def = statusDefs.find((d) => d.name === pendingOutcome);
    if (!def || !isClosingSemantic(def.semantic)) return;
    setOutcomeTarget(def);
    setOutcomeForm({
      outcomeReason: "",
      outcomeNotes: opportunity.outcomeNotes || "",
      competitorId: opportunity.competitor?.id || "",
      outcomePriceGap:
        opportunity.outcomePriceGap === null || opportunity.outcomePriceGap === undefined
          ? ""
          : String(opportunity.outcomePriceGap),
      createProject: false,
      projectName: opportunity.company?.name ? `${opportunity.company.name} — Delivery Project` : "",
    });
    params.delete("outcome");
    const nextSearch = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`);
  }, [opportunity, statusDefs]);

  useEffect(() => {
    if (!opportunity?.company?.id) {
      setContacts([]);
      return;
    }
    fetch(`/api/contacts?companyId=${encodeURIComponent(opportunity.company.id)}&limit=200`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setContacts(
          (d?.data || []).map((c: { id: string; firstName: string; lastName: string | null }) => ({
            id: c.id,
            firstName: c.firstName,
            lastName: c.lastName,
          }))
        );
      })
      .catch(() => setContacts([]));
  }, [opportunity?.company?.id]);

  useEffect(() => {
    if (!opportunity?.company?.id) {
      setDuplicates([]);
      return;
    }
    fetch(
      `/api/opportunities/duplicates?companyId=${encodeURIComponent(
        opportunity.company.id
      )}&excludeId=${encodeURIComponent(opportunity.id)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDuplicates(Array.isArray(d?.data) ? d.data : []))
      .catch(() => setDuplicates([]));
  }, [opportunity?.company?.id, opportunity?.id]);

  const semanticByName = useMemo(() => {
    const map = new Map<string, StatusSemantic | null>();
    for (const definition of statusDefs) map.set(definition.name, definition.semantic);
    return map;
  }, [statusDefs]);

  const statusNames = useMemo(() => statusDefs.map((definition) => definition.name), [statusDefs]);

  const stages = useMemo(() => {
    if (!opportunity) return [];
    const list = statusNames.length > 0 ? statusNames : [opportunity.status];
    return list.includes(opportunity.status) ? list : [opportunity.status, ...list];
  }, [opportunity, statusNames]);

  const openEdit = () => {
    if (!opportunity) return;
    setFormError("");
    setForm({
      companyId: opportunity.company?.id || "",
      contactId: opportunity.contact?.id || "",
      type: opportunity.type,
      status: opportunity.status,
      priority: opportunity.priority,
      source: opportunity.source || "",
      industry: opportunity.industry || "",
      estimatedValue:
        opportunity.estimatedValue === null || opportunity.estimatedValue === undefined
          ? ""
          : String(opportunity.estimatedValue),
      manualDiscount:
        opportunity.manualDiscount === null || opportunity.manualDiscount === undefined
          ? ""
          : String(opportunity.manualDiscount),
      manualTax:
        opportunity.manualTax === null || opportunity.manualTax === undefined
          ? ""
          : String(opportunity.manualTax),
      manualCogs:
        opportunity.manualCogs === null || opportunity.manualCogs === undefined
          ? ""
          : String(opportunity.manualCogs),
      legacyAmount:
        opportunity.legacyAmount === null || opportunity.legacyAmount === undefined
          ? ""
          : String(opportunity.legacyAmount),
      nextFollowUp: opportunity.nextFollowUp ? String(opportunity.nextFollowUp).slice(0, 10) : "",
      closeDate: opportunity.closeDate ? String(opportunity.closeDate).slice(0, 10) : "",
      nextStep: opportunity.nextStep || "",
      ownerId: opportunity.ownerId || opportunity.owner?.id || "",
      assignedTo: opportunity.assignedTo || opportunity.owner?.name || "",
      competitorId: opportunity.competitor?.id || "",
      productsOfInterest: (opportunity.productsOfInterest || []).join(", "),
      teamMembers: (opportunity.teamMembers || []).join(", "),
      bidInvitationDate: opportunity.bidInvitationDate
        ? String(opportunity.bidInvitationDate).slice(0, 10)
        : "",
      bidDeadline: opportunity.bidDeadline ? String(opportunity.bidDeadline).slice(0, 10) : "",
      preBidConferenceAt: opportunity.preBidConferenceAt
        ? String(opportunity.preBidConferenceAt).slice(0, 16)
        : "",
      siteVisitDate: opportunity.siteVisitDate ? String(opportunity.siteVisitDate).slice(0, 10) : "",
      bidBondRequired: Boolean(opportunity.bidBondRequired),
      bidBondAmount:
        opportunity.bidBondAmount === null || opportunity.bidBondAmount === undefined
          ? ""
          : String(opportunity.bidBondAmount),
      bidSubmissionStatus: opportunity.bidSubmissionStatus || "",
      notes: opportunity.notes || "",
    });
    setEditOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!opportunity) return;
    setSaving(true);
    setFormError("");
    try {
      const isLocked = Boolean(opportunity.financialSummary?.isQuoteLinked);
      const {
        manualCogs: _omitCogs,
        estimatedValue: _omitEst,
        manualDiscount: _omitDisc,
        manualTax: _omitTax,
        ...restForm
      } = form;
      void _omitCogs;
      void _omitEst;
      void _omitDisc;
      void _omitTax;
      const res = await fetch(`/api/opportunities/${opportunity.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...restForm,
          companyId: form.companyId || null,
          contactId: form.contactId || null,
          ownerId: form.ownerId || null,
          competitorId: form.competitorId || null,
          ...(!isLocked
            ? {
                estimatedValue: form.estimatedValue || null,
                manualDiscount: form.manualDiscount || null,
                manualTax: form.manualTax || null,
                ...(canViewCost ? { manualCogs: form.manualCogs || null } : {}),
              }
            : {}),
          legacyAmount: form.legacyAmount || null,
          nextFollowUp: form.nextFollowUp || null,
          closeDate: form.closeDate || null,
          bidInvitationDate: form.bidInvitationDate || null,
          bidDeadline: form.bidDeadline || null,
          preBidConferenceAt: form.preBidConferenceAt || null,
          siteVisitDate: form.siteVisitDate || null,
          bidBondAmount: form.bidBondAmount || null,
          productsOfInterest: toList(form.productsOfInterest),
          teamMembers: toList(form.teamMembers),
          ...(opportunity.version !== undefined ? { version: opportunity.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const firstField = data.fields ? Object.values(data.fields)[0] : null;
        setFormError(String(firstField || data.error || "Failed to save opportunity"));
        if (res.status === 409) await load();
        return;
      }
      toast.success("Opportunity updated");
      notifyCrmMutation(["opportunity", "company", "dashboard"]);
      setEditOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const applyStatus = async (status: string) => {
    if (!opportunity || status === opportunity.status) return;
    const semantic = semanticByName.get(status);
    if (semantic === "won" || semantic === "lost" || semantic === "disqualified") {
      const definition = statusDefs.find((row) => row.name === status) || null;
      setOutcomeTarget(definition || { id: "", name: status, semantic, probability: null, sortOrder: 0 });
      setOutcomeForm({
        outcomeReason: "",
        outcomeNotes: opportunity.outcomeNotes || "",
        competitorId: opportunity.competitor?.id || "",
        outcomePriceGap:
          opportunity.outcomePriceGap === null || opportunity.outcomePriceGap === undefined
            ? ""
            : String(opportunity.outcomePriceGap),
        createProject: false,
        projectName: opportunity.company?.name ? `${opportunity.company.name} — Delivery Project` : "",
      });
      return;
    }
    setError("");
    try {
      const res = await fetch(`/api/opportunities/${opportunity.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(opportunity.version !== undefined ? { version: opportunity.version } : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to update status");
        if (res.status === 409) await load();
        return;
      }
      toast.success(`Status moved to ${status}`);
      notifyCrmMutation(["opportunity", "dashboard"]);
      await load();
    } catch {
      setError("Failed to update status");
    }
  };

  const saveOutcome = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!opportunity || !outcomeTarget) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch(`/api/opportunities/${opportunity.id}/outcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: outcomeTarget.name,
          outcomeReason: outcomeForm.outcomeReason || null,
          outcomeNotes: outcomeForm.outcomeNotes || null,
          competitorId: outcomeForm.competitorId || null,
          outcomePriceGap: outcomeForm.outcomePriceGap || null,
          ...(outcomeTarget.semantic === "won"
            ? {
                createProject: outcomeForm.createProject,
                projectName: outcomeForm.projectName || null,
              }
            : {}),
          ...(opportunity.version !== undefined ? { version: opportunity.version } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to record outcome");
        if (res.status === 409) await load();
        return;
      }
      toast.success(
        data.createdProject
          ? `Outcome recorded · Created Project "${data.createdProject.projectName}"`
          : "Outcome recorded"
      );
      notifyCrmMutation(["opportunity", "company", "quotation", "project", "dashboard"]);
      setOutcomeTarget(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const createDeliveryProject = async () => {
    if (!opportunity?.company?.id || saving) return;
    setSaving(true);
    try {
      const acceptedQuote =
        opportunity.quotations?.find((q) => q.status === "ACCEPTED") ??
        opportunity.quotations?.[0] ??
        null;
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: opportunity.company.id,
          contactId: opportunity.contact?.id || null,
          opportunityId: opportunity.id,
          quotationId: acceptedQuote?.id || null,
          projectName: `${opportunity.company.name} — Delivery Project`,
          projectType: opportunity.type,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create delivery project");
        return;
      }
      toast.success(`Created Project "${data.projectName}"`);
      notifyCrmMutation(["project", "opportunity", "quotation", "dashboard"]);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!opportunity) return;
    setDeleteOpen(false);
    const res = await fetch(`/api/opportunities/${opportunity.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete opportunity");
      return;
    }
    toast.success("Opportunity deleted");
    router.push("/opportunities");
  };

  const addContactRole = async () => {
    if (!opportunity) return;
    if (!roleForm.contactId) {
      setRoleError("Select a contact.");
      return;
    }
    setRoleError("");
    const res = await fetch(`/api/opportunities/${opportunity.id}/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(roleForm),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setRoleError(data.error || "Failed to add contact role");
      return;
    }
    toast.success("Contact role added");
    setRoleForm({ contactId: "", role: CONTACT_ROLES[0] as string, isPrimary: false });
    await load();
  };

  const removeContactRole = async (role: OpportunityContactRole) => {
    if (!opportunity) return;
    const res = await fetch(
      `/api/opportunities/${opportunity.id}/contacts?roleId=${encodeURIComponent(role.id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      toast.success("Contact role removed");
      await load();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Failed to remove contact role");
    }
  };

  const mergeDuplicate = async () => {
    if (!opportunity || !mergeTarget) return;
    const res = await fetch("/api/opportunities/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ primaryId: opportunity.id, duplicateId: mergeTarget.id }),
    });
    const data = await res.json().catch(() => ({}));
    setMergeTarget(null);
    if (!res.ok) {
      toast.error(data.error || "Failed to merge opportunity");
      return;
    }
    toast.success("Opportunity merged");
    await load();
  };

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading opportunity…" />
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Opportunity not found"} />
        <Link href="/opportunities" className="btn btn-secondary">
          <ArrowLeft size={14} /> Back to Opportunities
        </Link>
      </div>
    );
  }

  const semantic = opportunity.semantic || semanticByName.get(opportunity.status) || "open";
  const terminal =
    semantic === "won" || semantic === "lost" || semantic === "disqualified" || semantic === "converted"
      ? {
          label: opportunity.status,
          color: semantic === "won" || semantic === "converted" ? ("green" as const) : ("red" as const),
        }
      : null;

  const outcomeReasons =
    outcomeTarget?.semantic === "won"
      ? WIN_REASONS
      : outcomeTarget?.semantic === "lost"
        ? LOSS_REASONS
        : DISQUALIFICATION_REASONS;

  const bidCountdown = bidDeadlineCountdown(opportunity.bidDeadline);

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/opportunities"
        backLabel="Opportunities"
        title={opportunity.company?.name || "Walk-in Opportunity"}
        subtitle={`${TYPE_LABELS[opportunity.type] || opportunity.type} · Added ${fmtDate(opportunity.dateAdded)}`}
        statusBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge color={semantic === "won" ? "green" : semantic === "lost" || semantic === "disqualified" ? "red" : "blue"}>
              {opportunity.status}
            </Badge>
            <Badge color={opportunity.priority === "High" ? "red" : opportunity.priority === "Low" ? "gray" : "blue"}>
              {opportunity.priority}
            </Badge>
            {bidCountdown && <Badge color={bidCountdown.tone}>{bidCountdown.label}</Badge>}
          </div>
        }
        primaryAction={
          <>
            {semantic === "won" &&
              (opportunity.projects?.length ?? 0) === 0 &&
              opportunity.company?.id && (
                <Button variant="primary" size="sm" disabled={saving} onClick={createDeliveryProject}>
                  + Create Delivery Project
                </Button>
              )}
            {semantic === "open" && (opportunity.quotations?.length ?? 0) === 0 && (
              <Link
                href={`/quotations?opportunityId=${opportunity.id}${opportunity.company?.id ? `&companyId=${opportunity.company.id}` : ""}&new=1`}
                className="btn btn-primary btn-sm"
              >
                + Create Quotation
              </Link>
            )}
            {semantic === "open" && (opportunity.quotations?.length ?? 0) > 0 && (
              <Link
                href={`/quotations/${opportunity.quotations![0].id}`}
                className="btn btn-primary btn-sm"
              >
                Open {opportunity.quotations![0].quoteNumber}
              </Link>
            )}
          </>
        }
        secondaryActions={
          <>
            <select
              aria-label="Move stage"
              value={opportunity.status}
              onChange={(event) => applyStatus(event.target.value)}
              className="h-8 rounded-md border border-line bg-white px-2 text-[12px]"
            >
              {stages.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil size={13} /> Edit
            </Button>
            <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 size={13} /> Delete
            </Button>
          </>
        }
      />

      <div className="page-scroll pt-4">
        <ErrorBanner message={error} />

        <div className="mb-3">
          <HighlightsPanel
            items={[
              {
                label: "Amount / Est. Value",
                value: fmtMoney(opportunity.financialSummary?.amount ?? opportunity.estimatedValue),
                valueClassName: "text-[#1e3a8a]",
              },
              {
                label: "Expected Revenue",
                value: fmtMoney(opportunity.financialSummary?.expectedRevenue),
              },
              {
                label: "Probability",
                value: typeof opportunity.probability === "number" ? `${opportunity.probability}%` : "—",
              },
              {
                label: "Expected Close",
                value: fmtDate(opportunity.closeDate),
              },
              {
                label: "Sales Owner",
                value: opportunity.owner?.name || opportunity.assignedTo || "Unassigned",
              },
            ]}
          />
        </div>

        <RecordPath
          title="Opportunity Path"
          stages={stages.map((stage) => ({ key: stage, label: stage }))}
          currentStageKey={opportunity.status}
          terminalBadge={terminal}
          onStageClick={applyStatus}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] lg:col-span-2">
            <RecordTabs
              tabs={[
                { id: "details", label: "Details & Financials" },
                { id: "activity", label: "Activity & Tasks", count: opportunity.activities?.length ?? 0 },
                { id: "bid", label: "Bid Tracker" },
                { id: "fields", label: "Custom Fields" },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            />

            <div className="space-y-5 p-4">
              {activeTab === "details" && (
                <>
                  {/* Financial Summary */}
                  <section className="rounded-lg border border-line bg-canvas p-3.5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-[13px] font-semibold text-ink">Financial Summary</h2>
                        <Badge color={opportunity.financialSummary?.isQuoteLinked ? "green" : "gray"}>
                          {opportunity.financialSummary?.sourceLabel || "Manual estimate"}
                        </Badge>
                      </div>
                      {opportunity.financialSummary?.isQuoteLinked ? (
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] text-ink-muted">
                            Locked to current quotation revision
                          </span>
                          {opportunity.financialSummary.quotationId && (
                            <Link
                              href={`/quotations/${opportunity.financialSummary.quotationId}`}
                              className="text-[12px] font-medium text-[#1e3a8a] hover:underline"
                            >
                              Open {opportunity.financialSummary.quoteNumber} →
                            </Link>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/quotations?opportunityId=${opportunity.id}${opportunity.company?.id ? `&companyId=${opportunity.company.id}` : ""}&new=1`}
                            className="rounded border border-line bg-white px-2 py-1 text-[12px] font-medium text-[#1e3a8a] hover:bg-canvas"
                          >
                            + Create Quotation
                          </Link>
                          <Button variant="ghost" size="sm" onClick={openEdit}>
                            <Pencil size={12} /> Edit Estimate
                          </Button>
                        </div>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                      <Detail
                        label="Amount / Quote Price"
                        value={fmtMoney(opportunity.financialSummary?.amount ?? opportunity.estimatedValue)}
                      />
                      <Detail
                        label="Expected Revenue"
                        value={fmtMoney(opportunity.financialSummary?.expectedRevenue)}
                      />
                      <Detail
                        label="Discount (incl.)"
                        value={fmtMoney(opportunity.financialSummary?.discount ?? opportunity.manualDiscount)}
                      />
                      <Detail
                        label="VAT / Tax"
                        value={fmtMoney(opportunity.financialSummary?.tax ?? opportunity.manualTax)}
                      />
                      {canViewCost && (
                        <Detail
                          label="COGS / Internal Cost"
                          value={fmtMoney(opportunity.financialSummary?.cogs ?? opportunity.manualCogs)}
                        />
                      )}
                      {canViewCost && canViewMargin && (
                        <>
                          <Detail
                            label="Gross Profit"
                            value={fmtMoney(opportunity.financialSummary?.grossProfit)}
                          />
                          <Detail
                            label="Margin %"
                            value={
                              opportunity.financialSummary?.marginPct !== null &&
                              opportunity.financialSummary?.marginPct !== undefined
                                ? `${opportunity.financialSummary.marginPct}%`
                                : "—"
                            }
                          />
                        </>
                      )}
                    </dl>
                  </section>

                  <section>
                    <h2 className="mb-3 text-[13px] font-semibold text-ink">Opportunity Details</h2>
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                      <Detail label="Type" value={TYPE_LABELS[opportunity.type] || opportunity.type} />
                      <Detail label="Status" value={opportunity.status} />
                      <Detail label="Estimated value" value={fmtMoney(opportunity.estimatedValue)} />
                      <Detail label="Legacy amount" value={fmtMoney(opportunity.legacyAmount)} />
                      <Detail label="Priority" value={opportunity.priority} />
                      <Detail label="Source" value={opportunity.source || "—"} />
                      <Detail label="Industry" value={opportunity.industry || "—"} />
                      <Detail
                        label="Sales Owner"
                        value={opportunity.owner?.name || opportunity.assignedTo || "Unassigned"}
                      />
                      <Detail label="Next step" value={opportunity.nextStep || "—"} />
                      <Detail label="Next follow-up" value={fmtDate(opportunity.nextFollowUp)} />
                      <Detail label="Expected close" value={fmtDate(opportunity.closeDate)} />
                      <Detail label="Last contact" value={fmtDate(opportunity.lastContactDate)} />
                      <Detail label="Competitor" value={opportunity.competitor?.name || "—"} />
                      <Detail
                        label="Products of interest"
                        value={(opportunity.productsOfInterest || []).join(", ") || "—"}
                      />
                      <Detail label="Team" value={(opportunity.teamMembers || []).join(", ") || "—"} />
                    </dl>

                    {(opportunity.outcomeReason || opportunity.outcomeNotes) && (
                      <div className="mt-4 rounded-md border border-line bg-canvas p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Recorded outcome</p>
                        <p className="mt-1 text-[13px] text-ink">
                          {opportunity.outcomeReason || "No reason recorded"}
                          {opportunity.outcomePriceGap !== null && opportunity.outcomePriceGap !== undefined
                            ? ` · Price gap ${fmtMoney(opportunity.outcomePriceGap)}`
                            : ""}
                        </p>
                        {opportunity.outcomeNotes && (
                          <p className="mt-1 whitespace-pre-wrap text-[12px] text-ink-muted">{opportunity.outcomeNotes}</p>
                        )}
                      </div>
                    )}

                    <div className="mt-4 border-t border-line pt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Notes</p>
                      <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                        {opportunity.notes || "No notes yet."}
                      </p>
                    </div>
                  </section>
                </>
              )}

              {activeTab === "activity" && (
                <ActivityFeed
                  opportunityId={opportunity.id}
                  companyId={opportunity.company?.id || undefined}
                  activities={opportunity.activities || []}
                  onCreated={load}
                  emptyMessage="No calls, meetings, or tasks on this opportunity yet."
                />
              )}

              {activeTab === "bid" && (
                <section>
                  <h2 className="mb-3 text-[13px] font-semibold text-ink">Bid Tracker</h2>
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                    <Detail label="Invitation date" value={fmtDate(opportunity.bidInvitationDate)} />
                    <Detail
                      label="Bid deadline"
                      value={
                        opportunity.bidDeadline
                          ? `${fmtDate(opportunity.bidDeadline)}${bidCountdown ? ` · ${bidCountdown.label}` : ""}`
                          : "—"
                      }
                    />
                    <Detail label="Pre-bid conference" value={fmtDate(opportunity.preBidConferenceAt)} />
                    <Detail label="Site visit" value={fmtDate(opportunity.siteVisitDate)} />
                    <Detail label="Bid bond" value={opportunity.bidBondRequired ? "Required" : "Not required"} />
                    <Detail label="Bid bond amount" value={fmtMoney(opportunity.bidBondAmount)} />
                    <Detail label="Submission status" value={opportunity.bidSubmissionStatus || "—"} />
                  </dl>
                </section>
              )}

              {activeTab === "fields" && (
                <CustomFieldsPanel entity="opportunity" recordId={opportunity.id} />
              )}
            </div>
          </div>

        <aside className="space-y-4">
          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-3 text-[13px] font-semibold text-ink">Related records</h2>
            <div className="space-y-3 text-[13px]">
              <div className="flex items-start gap-2">
                <Building2 size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                {opportunity.company ? (
                  <Link href={`/companies/${opportunity.company.id}`} className="text-brand hover:underline">
                    {opportunity.company.name}
                  </Link>
                ) : (
                  <span className="text-ink-muted">Walk-in / unassigned</span>
                )}
              </div>
              <div className="flex items-start gap-2">
                <User size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                {opportunity.contact ? (
                  <Link href={`/contacts/${opportunity.contact.id}`} className="text-brand hover:underline">
                    {opportunity.contact.firstName} {opportunity.contact.lastName || ""}
                  </Link>
                ) : (
                  <span className="text-ink-muted">No contact linked</span>
                )}
              </div>
              {opportunity.nextFollowUp && (
                <div className="flex items-start gap-2">
                  <CalendarClock size={15} className="mt-0.5 shrink-0 text-ink-muted" />
                  <span>Follow up on {fmtDate(opportunity.nextFollowUp)}</span>
                </div>
              )}
              {opportunity.company?.accreditations && opportunity.company.accreditations.length > 0 && (
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-ink-muted">Account Accreditation</span>
                  <Link href={`/accreditations/${opportunity.company.accreditations[0].id}`}>
                    <Badge
                      color={
                        opportunity.company.accreditations[0].status === "ACCREDITED"
                          ? "green"
                          : opportunity.company.accreditations[0].status === "REJECTED"
                            ? "red"
                            : "blue"
                      }
                    >
                      {opportunity.company.accreditations[0].status.replace(/_/g, " ")}
                    </Badge>
                  </Link>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">Quotations & Projects</h2>
              <Link
                href={`/quotations?opportunityId=${opportunity.id}${opportunity.company?.id ? `&companyId=${opportunity.company.id}` : ""}&new=1`}
                className="text-[11px] font-medium text-navy hover:underline"
              >
                + New Quote
              </Link>
            </div>
            {(opportunity.quotations?.length ?? 0) === 0 ? (
              <p className="text-[12px] text-ink-muted">No quotations linked yet.</p>
            ) : (
              <ul className="space-y-2 text-[12px]">
                {(opportunity.quotations ?? []).map((q) => {
                  const due = q.dueDate && (q.status === "DRAFT" || q.status === "IN_REVIEW")
                    ? bidDeadlineCountdown(q.dueDate)
                    : null;
                  return (
                    <li key={q.id} className="rounded border border-line/70 px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/quotations/${q.id}`} className="font-mono font-semibold text-navy hover:underline">
                          {q.quoteNumber}
                        </Link>
                        <div className="flex items-center gap-1">
                          {q.priority && q.priority !== "Normal" && (
                            <Badge color={q.priority === "Urgent" ? "red" : q.priority === "High" ? "yellow" : "gray"}>
                              {q.priority}
                            </Badge>
                          )}
                          <Badge color={q.status === "ACCEPTED" ? "green" : q.status === "ISSUED" ? "blue" : "gray"}>
                            {q.status}
                          </Badge>
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-ink-muted">
                        <span>{q.assignee?.name ? `Assignee: ${q.assignee.name}` : "Unassigned"}</span>
                        {due && <Badge color={due.tone}>{due.label}</Badge>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {(opportunity.projects?.length ?? 0) > 0 && (
              <div className="mt-3 border-t border-line pt-2.5">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Delivery Projects
                </div>
                <ul className="space-y-1 text-[12px]">
                  {(opportunity.projects ?? []).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <Link href={`/projects/${p.id}`} className="text-brand hover:underline">
                        {p.projectName}
                      </Link>
                      <Badge color="green">{p.status}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Users size={14} className="text-brand" /> Buying committee
            </h2>
            {(opportunity.contactRoles?.length ?? 0) === 0 ? (
              <p className="text-[12px] text-ink-muted">No contact roles recorded yet.</p>
            ) : (
              <ul className="space-y-1.5 text-[12px]">
                {(opportunity.contactRoles ?? []).map((role) => (
                  <li key={role.id} className="flex items-center justify-between gap-2">
                    <span>
                      {role.contact?.firstName} {role.contact?.lastName || ""}
                      <span className="text-ink-muted"> · {role.role}</span>
                      {role.isPrimary && <Badge color="green">Primary</Badge>}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => removeContactRole(role)}
                    >
                      <Trash2 size={11} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <select
                className="w-full"
                value={roleForm.contactId}
                onChange={(event) => setRoleForm({ ...roleForm, contactId: event.target.value })}
              >
                <option value="">Select contact…</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.firstName} {contact.lastName || ""}
                  </option>
                ))}
              </select>
              <select
                className="w-full"
                value={roleForm.role}
                onChange={(event) => setRoleForm({ ...roleForm, role: event.target.value })}
              >
                {CONTACT_ROLES.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[12px] text-ink">
                <input
                  type="checkbox"
                  checked={roleForm.isPrimary}
                  onChange={(event) => setRoleForm({ ...roleForm, isPrimary: event.target.checked })}
                />
                Primary contact for this opportunity
              </label>
              <ErrorBanner message={roleError} />
              <Button variant="secondary" size="sm" onClick={addContactRole}>
                Add contact role
              </Button>
            </div>
          </section>

          <section className="rounded-md border border-line bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Target size={14} className="text-brand" /> Duplicates
            </h2>
            {duplicates.length === 0 ? (
              <p className="text-[12px] text-ink-muted">No possible duplicates found for this account.</p>
            ) : (
              <ul className="space-y-1.5 text-[12px]">
                {duplicates.map((duplicate) => (
                  <li key={duplicate.id} className="flex items-center justify-between gap-2">
                    <span>
                      {TYPE_LABELS[duplicate.type] || duplicate.type} · {duplicate.status}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => setMergeTarget(duplicate)}>
                      Merge into this
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
        </div>
      </div>

      <Drawer
        open={editOpen}
        title="Edit Opportunity"
        onClose={() => setEditOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="opportunity-edit-form" variant="primary" busy={saving}>
              Save changes
            </Button>
          </div>
        }
      >
        <form id="opportunity-edit-form" onSubmit={save}>
          <ErrorBanner message={formError} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Company">
              <select
                className="w-full"
                value={form.companyId}
                onChange={(event) => setForm({ ...form, companyId: event.target.value, contactId: "" })}
              >
                <option value="">Walk-in / Unassigned</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Primary Contact">
              <select
                className="w-full"
                value={form.contactId}
                onChange={(event) => setForm({ ...form, contactId: event.target.value })}
              >
                <option value="">No contact</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.firstName} {contact.lastName || ""}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Opportunity Type">
              <select
                className="w-full"
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                {LEAD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type] || type}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Status">
              <select
                className="w-full"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
              >
                {statusNames
                  .filter((s) => s === opportunity.status || !isClosingSemantic(semanticByName.get(s)))
                  .map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Priority">
              <select
                className="w-full"
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority}>{priority}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Estimated Value (PHP)">
              <MoneyInput
                prefix={null}
                disabled={Boolean(opportunity.financialSummary?.isQuoteLinked)}
                value={form.estimatedValue}
                onChange={(value) => setForm({ ...form, estimatedValue: value })}
              />
            </FormField>
            <FormField label="Discount (PHP, reflected in Amount)">
              <MoneyInput
                prefix={null}
                disabled={Boolean(opportunity.financialSummary?.isQuoteLinked)}
                value={form.manualDiscount}
                onChange={(value) => setForm({ ...form, manualDiscount: value })}
              />
            </FormField>
            <FormField label="VAT / Tax (PHP)">
              <MoneyInput
                prefix={null}
                disabled={Boolean(opportunity.financialSummary?.isQuoteLinked)}
                value={form.manualTax}
                onChange={(value) => setForm({ ...form, manualTax: value })}
              />
            </FormField>
            {canViewCost && (
              <FormField label="COGS / Internal Cost (PHP)">
                <MoneyInput
                  prefix={null}
                  disabled={Boolean(opportunity.financialSummary?.isQuoteLinked)}
                  value={form.manualCogs}
                  onChange={(value) => setForm({ ...form, manualCogs: value })}
                />
              </FormField>
            )}
            <FormField label="Legacy Amount (PHP)">
              <MoneyInput
                prefix={null}
                value={form.legacyAmount}
                onChange={(value) => setForm({ ...form, legacyAmount: value })}
              />
            </FormField>
            <FormField label="Competitor">
              <select
                className="w-full"
                value={form.competitorId}
                onChange={(event) => setForm({ ...form, competitorId: event.target.value })}
              >
                <option value="">No competitor</option>
                {competitors.map((competitor) => (
                  <option key={competitor.id} value={competitor.id}>
                    {competitor.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Next Follow-Up">
              <input
                type="date"
                className="w-full"
                value={form.nextFollowUp}
                onChange={(event) => setForm({ ...form, nextFollowUp: event.target.value })}
              />
            </FormField>
            <FormField label="Expected Close Date">
              <input
                type="date"
                className="w-full"
                value={form.closeDate}
                onChange={(event) => setForm({ ...form, closeDate: event.target.value })}
              />
            </FormField>
            <FormField label="Next Step" span={2}>
              <input
                className="w-full"
                value={form.nextStep}
                onChange={(event) => setForm({ ...form, nextStep: event.target.value })}
              />
            </FormField>
            <FormField label="Source">
              <select
                className="w-full"
                value={form.source}
                onChange={(event) => setForm({ ...form, source: event.target.value })}
              >
                <option value="">Select source…</option>
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>{src}</option>
                ))}
                {form.source && !(LEAD_SOURCES as readonly string[]).includes(form.source) && (
                  <option value={form.source}>{form.source}</option>
                )}
              </select>
            </FormField>
            <FormField label="Industry">
              <select
                className="w-full"
                value={form.industry}
                onChange={(event) => setForm({ ...form, industry: event.target.value })}
              >
                <option value="">Select industry…</option>
                {industries.map((ind) => (
                  <option key={ind} value={ind}>{ind}</option>
                ))}
                {form.industry && !industries.includes(form.industry) && (
                  <option value={form.industry}>{form.industry}</option>
                )}
              </select>
            </FormField>
            <FormField label="Sales Owner">
              <select
                className="w-full"
                value={form.ownerId}
                onChange={(event) => {
                  const u = assignableUsers.find((user) => user.id === event.target.value);
                  setForm({
                    ...form,
                    ownerId: event.target.value,
                    assignedTo: u ? u.name : form.assignedTo,
                  });
                }}
              >
                <option value="">Unassigned</option>
                {assignableUsers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Products of Interest (comma-separated)">
              <input
                className="w-full"
                value={form.productsOfInterest}
                onChange={(event) => setForm({ ...form, productsOfInterest: event.target.value })}
              />
            </FormField>
            <FormField label="Team Members (comma-separated)">
              <input
                className="w-full"
                value={form.teamMembers}
                onChange={(event) => setForm({ ...form, teamMembers: event.target.value })}
              />
            </FormField>
          </div>

          <CollapsibleSection title="Bid tracker" defaultOpen={Boolean(form.bidDeadline || form.bidInvitationDate || form.bidSubmissionStatus)} className="mt-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Invitation Date">
                <input
                  type="date"
                  className="w-full"
                  value={form.bidInvitationDate}
                  onChange={(event) => setForm({ ...form, bidInvitationDate: event.target.value })}
                />
              </FormField>
              <FormField label="Bid Deadline">
                <input
                  type="date"
                  className="w-full"
                  value={form.bidDeadline}
                  onChange={(event) => setForm({ ...form, bidDeadline: event.target.value })}
                />
              </FormField>
              <FormField label="Pre-bid Conference">
                <input
                  type="datetime-local"
                  className="w-full"
                  value={form.preBidConferenceAt}
                  onChange={(event) => setForm({ ...form, preBidConferenceAt: event.target.value })}
                />
              </FormField>
              <FormField label="Site Visit">
                <input
                  type="date"
                  className="w-full"
                  value={form.siteVisitDate}
                  onChange={(event) => setForm({ ...form, siteVisitDate: event.target.value })}
                />
              </FormField>
              <FormField label="Bid Bond Amount">
                <MoneyInput
                  prefix={null}
                  value={form.bidBondAmount}
                  onChange={(value) => setForm({ ...form, bidBondAmount: value })}
                />
              </FormField>
              <FormField label="Submission Status">
                <input
                  className="w-full"
                  value={form.bidSubmissionStatus}
                  onChange={(event) => setForm({ ...form, bidSubmissionStatus: event.target.value })}
                />
              </FormField>
              <label className="flex items-center gap-2 text-[12px] text-ink">
                <input
                  type="checkbox"
                  checked={form.bidBondRequired}
                  onChange={(event) => setForm({ ...form, bidBondRequired: event.target.checked })}
                />
                Bid bond required
              </label>
            </div>
          </CollapsibleSection>

          <FormField label="Notes" className="mt-3">
            <textarea
              rows={3}
              className="w-full"
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
          </FormField>
        </form>
      </Drawer>

      <Modal
        open={outcomeTarget !== null}
        title={`Record ${outcomeTarget?.semantic === "won" ? "win" : outcomeTarget?.semantic === "lost" ? "loss" : "disqualification"}`}
        onClose={() => setOutcomeTarget(null)}
      >
        <form onSubmit={saveOutcome}>
          <ErrorBanner message={formError} />
          <p className="mb-3 text-[12px] text-ink-muted">
            Moving to <strong>{outcomeTarget?.name}</strong> closes this opportunity. Record why so the loss and win
            reports stay accurate.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Reason">
              <select
                className="w-full"
                value={outcomeForm.outcomeReason}
                onChange={(event) => setOutcomeForm({ ...outcomeForm, outcomeReason: event.target.value })}
              >
                <option value="">Select a reason…</option>
                {outcomeReasons.map((reason) => (
                  <option key={reason}>{reason}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Competitor">
              <select
                className="w-full"
                value={outcomeForm.competitorId}
                onChange={(event) => setOutcomeForm({ ...outcomeForm, competitorId: event.target.value })}
              >
                <option value="">No competitor</option>
                {competitors.map((competitor) => (
                  <option key={competitor.id} value={competitor.id}>
                    {competitor.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Price gap (PHP)">
              <MoneyInput
                prefix={null}
                allowNegative
                value={outcomeForm.outcomePriceGap}
                onChange={(value) => setOutcomeForm({ ...outcomeForm, outcomePriceGap: value })}
              />
            </FormField>
            <FormField label="Notes" span={2}>
              <textarea
                rows={3}
                className="w-full"
                value={outcomeForm.outcomeNotes}
                onChange={(event) => setOutcomeForm({ ...outcomeForm, outcomeNotes: event.target.value })}
              />
            </FormField>
            {outcomeTarget?.semantic === "won" && (
              <div className="sm:col-span-2 rounded-md border border-line bg-[#fafaf9] p-3 space-y-2">
                <label className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={outcomeForm.createProject}
                    onChange={(event) =>
                      setOutcomeForm({ ...outcomeForm, createProject: event.target.checked })
                    }
                  />
                  Create linked delivery Project automatically
                </label>
                {outcomeForm.createProject && (
                  <input
                    className="w-full text-[12.5px]"
                    value={outcomeForm.projectName}
                    onChange={(event) =>
                      setOutcomeForm({ ...outcomeForm, projectName: event.target.value })
                    }
                    placeholder="Delivery Project name"
                  />
                )}
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOutcomeTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              Record outcome
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete opportunity"
        message="Delete this opportunity? This cannot be undone."
        onCancel={() => setDeleteOpen(false)}
        onConfirm={remove}
      />

      <ConfirmDialog
        open={mergeTarget !== null}
        title="Merge duplicate opportunity"
        message="The duplicate's activities, documents and contact roles will move to this opportunity, then the duplicate will be archived. Continue?"
        confirmLabel="Merge"
        onCancel={() => setMergeTarget(null)}
        onConfirm={mergeDuplicate}
      />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-[13px] text-ink">{value}</dd>
    </div>
  );
}
