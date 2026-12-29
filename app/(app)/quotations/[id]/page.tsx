"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Layers,
  Lock,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { finalizeMoneyString, fmtMoney } from "@/lib/format-number";
import { QUOTATION_PRIORITIES } from "@/lib/enums";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { notifyCrmMutation, useCrmSync } from "@/lib/crm-sync";
import { getAllowedQuotationTransitions } from "@/lib/quotations/transitions";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { HighlightsPanel } from "@/components/crm/highlights-panel";
import { RecordHeader } from "@/components/crm/record-header";
import { RecordTabs } from "@/components/crm/record-tabs";
import type { Document as CrmDocument } from "@/lib/types";
import type { LintFinding } from "@/lib/pricing/types";
import type { RevisionDiffResult } from "@/lib/quotations/diff";
import {
  AvatarBadge,
  Badge,
  Button,
  ErrorBanner,
  FormField,
  IntegerInput,
  LoadingState,
  Modal,
  MoneyInput,
} from "@/components/ui";

interface OptionGroupRow {
  id: string;
  name: string;
  sortOrder: number;
  isSelected: boolean;
}

interface QuotationLineRow {
  id: string;
  optionGroupId: string | null;
  sortOrder: number;
  section: string;
  category: string;
  subcategory: string | null;
  area: string | null;
  description: string;
  quantity: string;
  unit: string;
  equipmentType: string | null;
  internalMaterialUnitCost?: string;
  internalLaborUnitCost?: string;
  supplier?: string | null;
  leadTimeDays: number | null;
  itemMasterId: string | null;
  vendorId?: string | null;
  brand: string | null;
  priceBookEntryId?: string | null;
  clientUnitPrice: string;
  clientLineTotal: string;
  internalLineTotal?: string;
}

interface RevisionMeta {
  id: string;
  revisionNumber: number;
  label: string | null;
  isFrozen: boolean;
  pricingProfile: {
    vatDisplayMode: "exclusive" | "inclusive" | "both";
    vatRateBps: number;
    applyClientDiscount: boolean;
    extraDiscount: string;
    roundingMode: "centavo-per-line" | "legacy-unrounded";
    sections?: { id: string; name: string; order: number }[];
  };
  totals: {
    clientTotalBeforeDiscount?: string;
    equipmentDiscount?: string;
    extraDiscount?: string;
    totalDiscount?: string;
    netExclusive?: string;
    vat?: string;
    grossInclusive?: string;
    internalTotal?: string;
    margin?: string;
    amountInWordsExclusive?: string;
    amountInWordsInclusive?: string;
    sections?: Array<{
      section: string;
      order: number;
      lineCount: number;
      clientMaterial: string;
      clientLabor: string;
      clientTotalBeforeDiscount: string;
      clientDiscount: string;
      clientNet: string;
    }>;
  };
  netExclusive: string;
  vatAmount: string;
  discountAmount: string;
  grossInclusive: string;
  internalCost?: string;
  marginAmount?: string;
  marginPct?: string | null;
  lintWarnings: number;
  lintErrors: number;
  createdAt: string;
  createdBy?: { id: string; name: string } | null;
  optionGroups?: OptionGroupRow[];
  lines?: QuotationLineRow[];
}

interface ApprovalRequestRow {
  id: string;
  type: string;
  status: string;
  reason: string;
  decisionNotes: string | null;
  createdAt: string;
  requestedBy: { id: string; name: string };
  approver: { id: string; name: string } | null;
}

interface QuotationDetail {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  vatDisplayMode: "exclusive" | "inclusive" | "both";
  validUntil: string | null;
  dueDate: string | null;
  priority: string;
  issuedAt: string | null;
  acceptedAt: string | null;
  approvedAt: string | null;
  approvedBy?: { id: string; name: string } | null;
  customerPoNumber: string | null;
  customerPoDate: string | null;
  customerPoNotes: string | null;
  currentRevisionNumber: number;
  notes: string | null;
  version: number;
  company: { id: string; name: string } | null;
  opportunity: { id: string; status: string; company?: { id: string; name: string } | null } | null;
  assignee: { id: string; name: string; email: string } | null;
  assignedBy: { id: string; name: string } | null;
  projects?: Array<{ id: string; projectName: string; status: string }>;
  approvalRequests?: ApprovalRequestRow[];
  approvalEvaluation?: {
    requiresApproval: boolean;
    reasons: string[];
    discountBps: number;
    marginBps?: number;
    hasApprovedRequest: boolean;
    hasPendingRequest: boolean;
  };
  revisions: RevisionMeta[];
  activeRevision: RevisionMeta | null;
  findings: LintFinding[];
  diff: RevisionDiffResult | null;
  documents?: CrmDocument[];
}

interface ItemMasterPick {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  subcategory: string | null;
  brand: string | null;
  unit: string | null;
  equipmentType: string | null;
  defaultMaterialCost?: string | number | null;
  defaultLaborCost?: string | number | null;
  defaultLeadTimeDays: number | null;
}

const DEFAULT_CATEGORIES = [
  "General Requirements",
  "A. EQUIPMENT",
  "B. REFRIGERANT PIPES",
  "C. ELECTRICAL WORKS",
  "D. DUCTING WORKS",
  "E. TESTING AND COMMISSIONING",
];

const DEFAULT_SECTION_HINTS = [
  "General Requirements",
  "Ground Floor",
  "Second Floor",
  "Roof Deck",
];

const DEFAULT_UNIT_HINTS = ["unit", "set", "lot", "pcs", "m", "length", "roll", "ls"];

const DEFAULT_EQUIP_HINTS = ["VRV", "SPLIT - RA", "SPLIT - SA", "WINDOW"];

function newBlankLine(index: number): QuotationLineRow {
  return {
    id: `temp-${Date.now()}-${index}`,
    optionGroupId: null,
    sortOrder: index,
    section: "Ground Floor",
    category: "A. EQUIPMENT",
    subcategory: null,
    area: null,
    description: "",
    quantity: "1",
    unit: "unit",
    equipmentType: null,
    internalMaterialUnitCost: "0.00",
    internalLaborUnitCost: "0.00",
    supplier: null,
    leadTimeDays: null,
    itemMasterId: null,
    vendorId: null,
    brand: null,
    priceBookEntryId: null,
    clientUnitPrice: "0.00",
    clientLineTotal: "0.00",
  };
}

export default function QuotationBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id || "";
  const caps = useCapabilities();
  const canViewCost = caps.has("cost.view");
  const canViewMargin = caps.has("margin.view");
  const canWrite = caps.has("crm.write");
  const canImport = caps.has("import.run");
  const canExport = caps.has("export.run");
  const canApprove = caps.has("statuses.manage");

  const [quote, setQuote] = useState<QuotationDetail | null>(null);
  const [selectedRevNum, setSelectedRevNum] = useState<number | null>(null);
  const [compareRevNum, setCompareRevNum] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Local editable buffer for active revision
  const [lines, setLines] = useState<QuotationLineRow[]>([]);
  const [optionGroups, setOptionGroups] = useState<OptionGroupRow[]>([]);
  const [applyClientDiscount, setApplyClientDiscount] = useState(true);
  const [extraDiscount, setExtraDiscount] = useState("0.00");
  const [vatDisplayMode, setVatDisplayMode] = useState<"exclusive" | "inclusive" | "both">("exclusive");
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // Modals & ClickUp metadata
  const [assignableUsers, setAssignableUsers] = useState<{ id: string; name: string; role: string }[]>([]);
  const [itemCatalog, setItemCatalog] = useState<ItemMasterPick[]>([]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [replaceOnImport, setReplaceOnImport] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [activeTab, setActiveTab] = useState("boq");
  const [poOpen, setPoOpen] = useState(false);
  const [poForm, setPoForm] = useState({
    customerPoNumber: "",
    customerPoDate: "",
    customerPoNotes: "",
  });

  const fetchQuotation = useCallback(
    async (revOverride?: number | null, compareOverride?: number | null) => {
      try {
        setError("");
        const params = new URLSearchParams();
        const rev = revOverride ?? selectedRevNum;
        const cmp = compareOverride ?? compareRevNum;
        if (rev) params.set("revision", String(rev));
        if (cmp) params.set("compareWith", String(cmp));
        const res = await fetch(`/api/quotations/${id}?${params}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to load quotation");
          return;
        }
        setQuote(data);
        if (data.activeRevision) {
          setSelectedRevNum(data.activeRevision.revisionNumber);
          setLines(data.activeRevision.lines || []);
          setOptionGroups(data.activeRevision.optionGroups || []);
          setApplyClientDiscount(
            data.activeRevision.pricingProfile?.applyClientDiscount ?? true
          );
          setExtraDiscount(String(data.activeRevision.pricingProfile?.extraDiscount ?? "0.00"));
          setVatDisplayMode(
            data.activeRevision.pricingProfile?.vatDisplayMode ?? data.vatDisplayMode ?? "exclusive"
          );
          setDirty(false);
        }
      } catch {
        setError("Network error while loading quotation");
      } finally {
        setLoading(false);
      }
    },
    [id, selectedRevNum, compareRevNum]
  );

  useEffect(() => {
    fetchQuotation();
  }, [fetchQuotation]);

  useCrmSync(["quotation", "opportunity", "company", "notification"], () => {
    if (dirtyRef.current) {
      toast.info("Quotation updated elsewhere. Save or refresh when ready.", {
        id: "quotation-sync-dirty",
      });
      return;
    }
    fetchQuotation();
  });

  useEffect(() => {
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d) => setAssignableUsers(Array.isArray(d.data) ? d.data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!catalogOpen || itemCatalog.length > 0) return;
    fetch("/api/item-master?limit=200&active=true")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d) => setItemCatalog(Array.isArray(d.data) ? d.data : []))
      .catch(() => {});
  }, [catalogOpen, itemCatalog.length]);

  const activeRev = quote?.activeRevision ?? null;
  const isFrozen = Boolean(activeRev?.isFrozen);

  const persistRevision = async (action: "save" | "new_revision" | "freeze") => {
    if (!quote || !activeRev) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${quote.id}/revisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          revisionNumber: activeRev.revisionNumber,
          applyClientDiscount,
          extraDiscount:
            finalizeMoneyString(extraDiscount, { decimals: 2, padDecimals: true }) || "0.00",
          vatDisplayMode,
          optionGroups: optionGroups.map((g, idx) => ({
            id: g.id,
            name: g.name,
            sortOrder: idx,
            isSelected: g.isSelected,
          })),
          lines: lines.map((l) => ({
            id: l.id.startsWith("temp-") ? undefined : l.id,
            optionGroupId: l.optionGroupId,
            section: l.section || "General Requirements",
            category: l.category || "General Requirements",
            subcategory: l.subcategory || null,
            area: l.area || null,
            description: l.description.trim() || "Line Item",
            quantity: finalizeMoneyString(l.quantity, { decimals: 4 }) || "1",
            unit: l.unit || "lot",
            equipmentType: l.equipmentType || null,
            internalMaterialUnitCost: canViewCost
              ? finalizeMoneyString(l.internalMaterialUnitCost || "0", {
                  decimals: 2,
                  padDecimals: true,
                }) || "0.00"
              : "0.00",
            internalLaborUnitCost: canViewCost
              ? finalizeMoneyString(l.internalLaborUnitCost || "0", {
                  decimals: 2,
                  padDecimals: true,
                }) || "0.00"
              : "0.00",
            supplier: canViewCost ? l.supplier || null : null,
            leadTimeDays: l.leadTimeDays ?? null,
            itemMasterId: l.itemMasterId || null,
            vendorId: canViewCost ? l.vendorId || null : null,
            brand: l.brand || null,
            priceBookEntryId: canViewCost ? l.priceBookEntryId || null : null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.findings) || data.activeRevision) {
          setQuote((prev) =>
            prev
              ? {
                  ...prev,
                  ...(data.activeRevision ? { activeRevision: data.activeRevision } : {}),
                  ...(Array.isArray(data.findings) ? { findings: data.findings } : {}),
                }
              : prev
          );
          if (data.activeRevision?.lines) {
            setLines(data.activeRevision.lines);
            setDirty(false);
          }
        }
        toast.error(data.error || "Failed to update revision");
        return;
      }
      if (action === "new_revision") {
        toast.success(`Created Rev ${data.activeRevision.revisionNumber}`);
        setSelectedRevNum(data.activeRevision.revisionNumber);
        await fetchQuotation(data.activeRevision.revisionNumber, null);
      } else if (action === "freeze") {
        toast.success(`Rev ${data.activeRevision.revisionNumber} frozen`);
        await fetchQuotation(data.activeRevision.revisionNumber, null);
      } else {
        toast.success(`Saved Rev ${data.activeRevision.revisionNumber}`);
        await fetchQuotation(data.activeRevision.revisionNumber, null);
      }
      notifyCrmMutation(["quotation", "opportunity", "dashboard"]);
    } catch {
      toast.error("Network error saving revision");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (!quote) return;
    if (dirtyRef.current && (nextStatus === "ISSUED" || nextStatus === "ACCEPTED")) {
      toast.error(`Save your unsaved BOQ edits before marking quotation ${nextStatus}`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${quote.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, version: quote.version }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.findings)) {
          setQuote((prev) => (prev ? { ...prev, findings: data.findings } : prev));
        }
        toast.error(data.error || "Failed to update status");
        return;
      }
      const autoMsg = data.automation?.opportunityUpdated
        ? ` · Opportunity moved ${data.automation.opportunityUpdated.from} -> ${data.automation.opportunityUpdated.to}`
        : "";
      toast.success(`Status updated to ${nextStatus}${autoMsg}`);
      notifyCrmMutation(["quotation", "opportunity", "company", "dashboard", "notification"]);
      if (dirtyRef.current) {
        setQuote((prev) =>
          prev
            ? {
                ...prev,
                status: data.status ?? nextStatus,
                version: data.version ?? prev.version + 1,
                issuedAt: data.issuedAt ?? prev.issuedAt,
                acceptedAt: data.acceptedAt ?? prev.acceptedAt,
              }
            : prev
        );
      } else {
        await fetchQuotation();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMetaUpdate = async (patch: {
    assigneeId?: string | null;
    dueDate?: string | null;
    priority?: string;
    customerPoNumber?: string | null;
    customerPoDate?: string | null;
    customerPoNotes?: string | null;
  }) => {
    if (!quote) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${quote.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...patch, version: quote.version }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update quotation details");
        return;
      }
      toast.success(
        patch.assigneeId !== undefined
          ? patch.assigneeId
            ? "Quotation assigned & assignee notified"
            : "Assignee cleared"
          : "Quotation details updated"
      );
      notifyCrmMutation(["quotation", "opportunity", "dashboard", "notification"]);
      if (dirtyRef.current) {
        setQuote((prev) =>
          prev
            ? {
                ...prev,
                version: data.version ?? prev.version + 1,
                assignee: data.assignee !== undefined ? data.assignee : prev.assignee,
                assignedBy: data.assignedBy !== undefined ? data.assignedBy : prev.assignedBy,
                priority: data.priority ?? prev.priority,
                dueDate: data.dueDate !== undefined ? data.dueDate : prev.dueDate,
              }
            : prev
        );
      } else {
        await fetchQuotation();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSetCurrentRevision = async () => {
    if (!quote || !activeRev) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/quotations/${quote.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentRevisionNumber: activeRev.revisionNumber,
          version: quote.version,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to set active revision");
        return;
      }
      toast.success(`Rev ${activeRev.revisionNumber} is now the active revision`);
      notifyCrmMutation(["quotation", "opportunity", "dashboard"]);
      await fetchQuotation(activeRev.revisionNumber, compareRevNum);
    } finally {
      setBusy(false);
    }
  };

  const handleCloneAsQuote = async () => {
    if (!quote) return;
    setBusy(true);
    try {
      const res = await fetch("/api/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${quote.title} (Template Copy)`,
          opportunityId: quote.opportunity?.id || null,
          companyId: quote.company?.id || null,
          vatDisplayMode: quote.vatDisplayMode,
          templateQuotationId: quote.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to clone quotation");
        return;
      }
      toast.success(`Cloned to ${data.quoteNumber}`);
      router.push(`/quotations/${data.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote || !approvalReason.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotationId: quote.id,
          type: "QUOTATION_DISCOUNT",
          reason: approvalReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to request approval");
        return;
      }
      toast.success("Approval request submitted and managers notified");
      setApprovalOpen(false);
      setApprovalReason("");
      notifyCrmMutation(["quotation", "notification"]);
      await fetchQuotation();
    } finally {
      setBusy(false);
    }
  };

  const handleDecideApproval = async (approvalId: string, decision: "APPROVED" | "REJECTED") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/approvals/${approvalId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to record decision");
        return;
      }
      toast.success(`Quotation approval ${decision.toLowerCase()}`);
      notifyCrmMutation(["quotation", "notification"]);
      await fetchQuotation();
    } finally {
      setBusy(false);
    }
  };

  const openPoModal = () => {
    if (!quote) return;
    setPoForm({
      customerPoNumber: quote.customerPoNumber || "",
      customerPoDate: quote.customerPoDate ? String(quote.customerPoDate).slice(0, 10) : "",
      customerPoNotes: quote.customerPoNotes || "",
    });
    setPoOpen(true);
  };

  const handleCreateDeliveryProject = async () => {
    if (!quote?.company?.id || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: quote.company.id,
          opportunityId: quote.opportunity?.id || null,
          quotationId: quote.id,
          projectName: `${quote.company.name} — ${quote.title || quote.quoteNumber}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to create delivery project");
        return;
      }
      toast.success(`Created Project "${data.projectName}"`);
      notifyCrmMutation(["project", "quotation", "opportunity", "dashboard"]);
      if (data.id) {
        router.push(`/projects/${data.id}`);
      } else {
        await fetchQuotation();
      }
    } finally {
      setBusy(false);
    }
  };

  const saveCustomerPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote) return;
    await handleMetaUpdate({
      customerPoNumber: poForm.customerPoNumber || null,
      customerPoDate: poForm.customerPoDate || null,
      customerPoNotes: poForm.customerPoNotes || null,
    });
    setPoOpen(false);
  };

  const handleBoqUpload = async () => {
    if (!quote || !activeRev || !fileRef.current?.files?.[0]) {
      toast.error("Choose an .xlsx BOQ file first");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", fileRef.current.files[0]);
      fd.append("revisionNumber", String(activeRev.revisionNumber));
      fd.append("replaceExisting", String(replaceOnImport));
      const res = await fetch(`/api/quotations/${quote.id}/import-boq`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "BOQ import failed");
        return;
      }
      if (Array.isArray(data.parseErrors) && data.parseErrors.length > 0) {
        toast.warning(
          `Imported ${data.importedCount} BOQ rows (${data.parseErrors.length} skipped: ${data.parseErrors[0]})`
        );
      } else {
        toast.success(`Imported ${data.importedCount} BOQ rows`);
      }
      setImportOpen(false);
      notifyCrmMutation(["quotation", "opportunity", "dashboard"]);
      await fetchQuotation(activeRev.revisionNumber, null);
    } finally {
      setBusy(false);
    }
  };

  const addOptionGroup = () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    setOptionGroups((prev) => [
      ...prev,
      {
        id: `temp-group-${Date.now()}`,
        name: trimmed,
        sortOrder: prev.length,
        isSelected: true,
      },
    ]);
    setNewGroupName("");
    setDirty(true);
  };

  const removeOptionGroup = (groupId: string, name: string) => {
    setOptionGroups((prev) => prev.filter((g) => g.id !== groupId));
    setLines((prev) =>
      prev.map((l) => (l.optionGroupId === groupId ? { ...l, optionGroupId: null } : l))
    );
    setDirty(true);
    toast.info(`Removed "${name}" option group (lines moved to Base Scope; save to persist)`);
  };

  const addFromItemMaster = (item: ItemMasterPick) => {
    setLines((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}-${prev.length}`,
        optionGroupId: null,
        sortOrder: prev.length,
        section: "Ground Floor",
        category: item.category || "A. EQUIPMENT",
        subcategory: item.subcategory || null,
        area: null,
        description: item.name,
        quantity: "1",
        unit: item.unit || "unit",
        equipmentType: item.equipmentType || null,
        internalMaterialUnitCost:
          canViewCost && item.defaultMaterialCost !== undefined && item.defaultMaterialCost !== null
            ? String(item.defaultMaterialCost)
            : "0.00",
        internalLaborUnitCost:
          canViewCost && item.defaultLaborCost !== undefined && item.defaultLaborCost !== null
            ? String(item.defaultLaborCost)
            : "0.00",
        supplier: null,
        leadTimeDays: item.defaultLeadTimeDays ?? null,
        itemMasterId: item.id,
        vendorId: null,
        brand: item.brand || null,
        priceBookEntryId: null,
        clientUnitPrice: "0.00",
        clientLineTotal: "0.00",
      },
    ]);
    setDirty(true);
    toast.success(`Added "${item.name}" to draft lines (save revision to recalculate)`);
  };

  const updateLine = (idx: number, patch: Partial<QuotationLineRow>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
    setDirty(true);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return itemCatalog;
    return itemCatalog.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.sku && i.sku.toLowerCase().includes(q)) ||
        (i.brand && i.brand.toLowerCase().includes(q))
    );
  }, [itemCatalog, catalogSearch]);

  if (loading) {
    return (
      <div className="page page-center">
        <LoadingState message="Loading Quotation Builder..." />
      </div>
    );
  }
  if (error || !quote) {
    return (
      <div className="page page-center">
        <ErrorBanner message={error || "Quotation not found"}>
          <Button variant="secondary" size="sm" onClick={() => fetchQuotation()}>
            Retry
          </Button>
        </ErrorBanner>
        <Link href="/quotations" className="text-[13px] text-navy hover:underline">
          ← Back to Quotations
        </Link>
      </div>
    );
  }

  return (
    <div className="page !pt-0">
      <RecordHeader
        backHref="/quotations"
        backLabel="Quotations"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[#1e3a8a]">{quote.quoteNumber}</span>
            <span>—</span>
            <span>{quote.title}</span>
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {quote.company && (
              <span>
                Account:{" "}
                <Link href={`/companies/${quote.company.id}`} className="font-medium text-brand hover:underline">
                  {quote.company.name}
                </Link>
              </span>
            )}
            {quote.opportunity && (
              <span>
                Opportunity:{" "}
                <Link href={`/opportunities/${quote.opportunity.id}`} className="font-medium text-brand hover:underline">
                  {quote.opportunity.company?.name || "View Opportunity"} ({quote.opportunity.status})
                </Link>
              </span>
            )}
            <span className="tabular-nums">{lines.length} BOQ lines</span>
            {quote.projects && quote.projects.length > 0 && (
              <span>
                Project:{" "}
                <Link href={`/projects/${quote.projects[0].id}`} className="font-medium text-brand hover:underline">
                  {quote.projects[0].projectName} ({quote.projects[0].status})
                </Link>
              </span>
            )}
          </span>
        }
        statusBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge color="navy">{quote.status}</Badge>
            {quote.customerPoNumber && <Badge color="green">PO: {quote.customerPoNumber}</Badge>}
            {quote.approvedAt && <Badge color="green">Approved</Badge>}
            {isFrozen && (
              <Badge color="blue">
                <Lock size={11} className="mr-1 inline" /> Rev {activeRev?.revisionNumber} Frozen
              </Badge>
            )}
            {dirty && <Badge color="yellow">Unsaved edits</Badge>}
          </div>
        }
        primaryAction={
          <>
            {canWrite && !isFrozen && dirty && (
              <Button variant="primary" size="sm" disabled={busy} onClick={() => persistRevision("save")}>
                <Save size={14} /> Save &amp; Recalculate
              </Button>
            )}
            {canWrite &&
              !dirty &&
              quote.status === "ACCEPTED" &&
              quote.company?.id &&
              (!quote.projects || quote.projects.length === 0) && (
                <Button variant="primary" size="sm" disabled={busy} onClick={handleCreateDeliveryProject}>
                  + Create Delivery Project
                </Button>
              )}
          </>
        }
        secondaryActions={
          <div className="flex flex-wrap items-center gap-1.5">
            {canWrite && (
              <select
                aria-label="Quotation status"
                className="h-8 w-36 rounded-md border border-line bg-white px-2 text-[12px]"
                value={quote.status}
                disabled={busy}
                onChange={(e) => handleStatusChange(e.target.value)}
              >
                {getAllowedQuotationTransitions(quote.status).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
            {canExport && activeRev && (
              <>
                <a
                  href={`/api/quotations/${quote.id}/pdf?revision=${activeRev.revisionNumber}`}
                  className="btn btn-secondary btn-sm"
                >
                  <FileText size={13} /> Client PDF
                </a>
                <a
                  href={`/api/quotations/${quote.id}/export-boq?revision=${activeRev.revisionNumber}`}
                  className="btn btn-secondary btn-sm"
                >
                  <Download size={13} /> Export Excel
                </a>
              </>
            )}
            {canWrite && (
              <Button variant="secondary" size="sm" disabled={busy} onClick={openPoModal}>
                Customer PO
              </Button>
            )}
            {canImport && canWrite && !isFrozen && (
              <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
                <Upload size={13} /> Import BOQ
              </Button>
            )}
            {canWrite && (
              <Button variant="secondary" size="sm" disabled={busy} onClick={handleCloneAsQuote}>
                <Copy size={13} /> Clone
              </Button>
            )}
          </div>
        }
      />

      <div className="page-scroll space-y-4 pt-4">
        <HighlightsPanel
          items={[
            {
              label: `Gross (VAT Incl.) · Rev ${activeRev?.revisionNumber ?? 1}`,
              value: fmtMoney(activeRev?.grossInclusive),
              valueClassName: "text-[#1e3a8a]",
            },
            { label: "Net Exclusive", value: fmtMoney(activeRev?.netExclusive) },
            { label: "Total Discount", value: fmtMoney(activeRev?.discountAmount) },
            {
              label: `${((activeRev?.pricingProfile?.vatRateBps ?? 1200) / 100).toFixed(0)}% VAT`,
              value: fmtMoney(activeRev?.vatAmount),
            },
            ...(canViewCost ? [{ label: "Internal COGS", value: fmtMoney(activeRev?.internalCost) }] : []),
            ...(canViewMargin
              ? [
                  {
                    label: "Gross Profit / Margin",
                    value: `${fmtMoney(activeRev?.marginAmount)}${
                      activeRev?.marginPct ? ` (${activeRev.marginPct}%)` : ""
                    }`,
                    valueClassName: "text-success",
                  },
                ]
              : []),
          ]}
        />

        {/* ClickUp-style Assignee, Priority, Deadline Bar */}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-4 py-2.5 text-[12px] shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Assignee</span>
              {quote.assignee && <AvatarBadge name={quote.assignee.name} size="sm" />}
              <select
                aria-label="Quotation assignee"
                className="w-40 text-[12px]"
                value={quote.assignee?.id || ""}
                disabled={busy}
                onChange={(e) => handleMetaUpdate({ assigneeId: e.target.value || null })}
              >
                <option value="">Unassigned</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            {currentUserId && quote.assignee?.id !== currentUserId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleMetaUpdate({ assigneeId: currentUserId })}
                className="rounded-md border border-line bg-canvas px-2 py-1 text-[11px] font-medium text-[#1e3a8a] hover:bg-white"
              >
                Assign to me
              </button>
            )}
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Priority</span>
              <select
                aria-label="Quotation priority"
                className="w-28 text-[12px]"
                value={quote.priority || "Normal"}
                disabled={busy}
                onChange={(e) => handleMetaUpdate({ priority: e.target.value })}
              >
                {QUOTATION_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Prep Deadline</span>
              <input
                type="date"
                aria-label="Quotation prep deadline"
                className="w-36 text-[12px]"
                value={quote.dueDate ? String(quote.dueDate).slice(0, 10) : ""}
                disabled={busy}
                onChange={(e) => handleMetaUpdate({ dueDate: e.target.value || null })}
              />
            </label>
            {quote.dueDate && (quote.status === "DRAFT" || quote.status === "IN_REVIEW") && (() => {
              const c = bidDeadlineCountdown(quote.dueDate);
              return c ? <Badge color={c.tone}>{c.label}</Badge> : null;
            })()}
            {quote.assignedBy?.name && (
              <span className="ml-auto text-[11px] text-ink-muted">
                Assigned by {quote.assignedBy.name}
              </span>
            )}
          </div>
        )}

      {/* Phase 5: Commercial Approval & Customer PO Bar */}
      {(quote.approvalEvaluation?.requiresApproval || (quote.approvalRequests && quote.approvalRequests.length > 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-ink">
              <Lock size={15} className="text-amber-700" />
              Commercial Approval Policy
              {quote.approvalEvaluation?.hasApprovedRequest ? (
                <Badge color="green">Approved{quote.approvedBy ? ` by ${quote.approvedBy.name}` : ""}</Badge>
              ) : quote.approvalEvaluation?.hasPendingRequest ? (
                <Badge color="yellow">Pending Manager Review</Badge>
              ) : (
                <Badge color="red">Approval Required Before Issue</Badge>
              )}
            </div>
            {quote.approvalEvaluation?.reasons && quote.approvalEvaluation.reasons.length > 0 && (
              <p className="m-0 text-[12px] text-amber-900">
                {quote.approvalEvaluation.reasons.join(" ")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canWrite &&
              !quote.approvalEvaluation?.hasApprovedRequest &&
              !quote.approvalEvaluation?.hasPendingRequest && (
                <Button variant="primary" size="sm" onClick={() => setApprovalOpen(true)}>
                  Request Approval
                </Button>
              )}
            {canApprove &&
              quote.approvalRequests
                ?.filter((r) => r.status === "PENDING")
                .slice(0, 1)
                .map((pendingReq) => (
                  <div key={pendingReq.id} className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleDecideApproval(pendingReq.id, "APPROVED")}
                    >
                      Approve Quote
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-danger"
                      disabled={busy}
                      onClick={() => handleDecideApproval(pendingReq.id, "REJECTED")}
                    >
                      Reject
                    </Button>
                  </div>
                ))}
          </div>
        </div>
      )}

      {/* Revisions + Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white px-4 py-3 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Revision
          </span>
          <select
            aria-label="Active revision"
            className="w-48 text-[13px]"
            value={activeRev?.revisionNumber ?? 1}
            onChange={(e) => {
              const num = parseInt(e.target.value, 10);
              setSelectedRevNum(num);
              fetchQuotation(num, compareRevNum);
            }}
          >
            {quote.revisions.map((r) => (
              <option key={r.id} value={r.revisionNumber}>
                Rev {r.revisionNumber} {r.isFrozen ? "(Frozen)" : "(Editable)"}
              </option>
            ))}
          </select>

          {activeRev && activeRev.revisionNumber !== quote.currentRevisionNumber && canWrite && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={handleSetCurrentRevision}
            >
              Set Rev {activeRev.revisionNumber} as Current
            </Button>
          )}

          {quote.revisions.length > 1 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const other = quote.revisions.find(
                  (r) => r.revisionNumber !== activeRev?.revisionNumber
                );
                const cmp = compareRevNum ?? other?.revisionNumber ?? null;
                setCompareRevNum(cmp);
                fetchQuotation(activeRev?.revisionNumber, cmp);
                setCompareOpen(true);
              }}
            >
              <GitCompare size={14} /> Compare Revisions
            </Button>
          )}
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            {!isFrozen && (
              <Button
                variant="primary"
                size="sm"
                disabled={busy}
                onClick={() => persistRevision("save")}
              >
                <Save size={14} /> Save &amp; Recalculate
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => persistRevision("new_revision")}
            >
              <Plus size={14} /> New Revision
            </Button>
            {!isFrozen && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => persistRevision("freeze")}
              >
                <Lock size={14} /> Freeze Revision
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Main Builder Tabs */}
      <div className="overflow-hidden rounded-lg border border-line bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <RecordTabs
          tabs={[
            { id: "boq", label: "BOQ Spreadsheet", count: lines.length },
            { id: "pricing", label: "Pricing & Options", count: optionGroups.length },
            { id: "documents", label: "Documents & PO", count: quote.documents?.length ?? 0 },
            { id: "fields", label: "Custom Fields" },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
          rightSlot={
            activeTab === "boq" && canWrite && !isFrozen ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setCatalogOpen(true)}>
                  <FileSpreadsheet size={13} /> Add from Item Master
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setLines((prev) => [...prev, newBlankLine(prev.length)]);
                    setDirty(true);
                  }}
                >
                  <Plus size={13} /> Add Blank Line
                </Button>
              </div>
            ) : undefined
          }
        />

      {activeTab === "pricing" && (
      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-3">
        <div className="rounded-lg border border-line bg-canvas p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 text-[13px] font-semibold text-ink">
              Pricing Breakdown — Rev {activeRev?.revisionNumber}
            </h2>
            <span className="text-[11.5px] text-ink-muted">
              {activeRev?.totals?.amountInWordsInclusive || ""}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-line bg-white p-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Gross (VAT Incl.)</div>
              <div className="mt-0.5 text-[15px] font-bold text-ink tabular-nums">
                {fmtMoney(activeRev?.grossInclusive)}
              </div>
            </div>
            <div className="rounded-md border border-line bg-white p-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Net Exclusive</div>
              <div className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums">
                {fmtMoney(activeRev?.netExclusive)}
              </div>
            </div>
            <div className="rounded-md border border-line bg-white p-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Total Discount</div>
              <div className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums">
                {fmtMoney(activeRev?.discountAmount)}
              </div>
            </div>
            <div className="rounded-md border border-line bg-white p-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">
                {((activeRev?.pricingProfile?.vatRateBps ?? 1200) / 100).toFixed(0)}% VAT
              </div>
              <div className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums">
                {fmtMoney(activeRev?.vatAmount)}
              </div>
            </div>
            {canViewCost && (
              <div className="rounded-md border border-line bg-white p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Internal COGS</div>
                <div className="mt-0.5 text-[14px] font-semibold text-ink tabular-nums">
                  {fmtMoney(activeRev?.internalCost)}
                </div>
              </div>
            )}
            {canViewMargin && (
              <div className="rounded-md border border-line bg-white p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">Gross Profit / Margin</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[#1d6b34] tabular-nums">
                  {fmtMoney(activeRev?.marginAmount)}
                  {activeRev?.marginPct ? ` (${activeRev.marginPct}%)` : ""}
                </div>
              </div>
            )}
          </div>

          {activeRev?.totals?.sections && activeRev.totals.sections.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Section Subtotals (Net Exclusive)
              </div>
              <div className="flex flex-wrap gap-2">
                {activeRev.totals.sections.map((sec) => (
                  <div
                    key={sec.section}
                    className="rounded-md border border-line bg-white px-2.5 py-1 text-[11.5px] tabular-nums"
                  >
                    <span className="font-medium text-ink">{sec.section}</span>{" "}
                    <span className="text-ink-muted">({sec.lineCount})</span>:{" "}
                    <span className="font-semibold text-ink">{fmtMoney(sec.clientNet)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-3 text-[12.5px]">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={applyClientDiscount}
                disabled={isFrozen || !canWrite}
                onChange={(e) => {
                  setApplyClientDiscount(e.target.checked);
                  setDirty(true);
                }}
              />
              Apply Equipment Client Discounts
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-ink-muted">Extra Discount (PHP):</span>
              <div className="w-32">
                <MoneyInput
                  value={extraDiscount}
                  disabled={isFrozen || !canWrite}
                  onChange={(v) => {
                    setExtraDiscount(v);
                    setDirty(true);
                  }}
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-ink-muted">VAT Mode:</span>
              <select
                className="w-32 text-[12.5px]"
                value={vatDisplayMode}
                disabled={isFrozen || !canWrite}
                onChange={(e) => {
                  setVatDisplayMode(e.target.value as "exclusive" | "inclusive" | "both");
                  setDirty(true);
                }}
              >
                <option value="exclusive">Exclusive</option>
                <option value="inclusive">Inclusive</option>
                <option value="both">Both</option>
              </select>
            </div>
          </div>
        </div>

        {/* Option Groups & Linter Findings */}
        <div className="space-y-3">
          <div className="rounded-lg border border-line bg-canvas p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Layers size={14} /> Option Groups
              </h3>
            </div>
            {optionGroups.length === 0 ? (
              <p className="m-0 text-[12px] text-ink-muted">
                All lines included in base scope. Add an option group for alternates.
              </p>
            ) : (
              <div className="space-y-1.5">
                {optionGroups.map((g, idx) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-line bg-white px-2.5 py-1.5 text-[12.5px]"
                  >
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={g.isSelected}
                        disabled={isFrozen || !canWrite}
                        onChange={(e) => {
                          setOptionGroups((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, isSelected: e.target.checked } : item
                            )
                          );
                          setDirty(true);
                        }}
                      />
                      <span className={g.isSelected ? "font-medium text-ink" : "text-ink-muted line-through"}>
                        {g.name}
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <Badge color={g.isSelected ? "green" : "gray"}>
                        {g.isSelected ? "Included" : "Excluded"}
                      </Badge>
                      {canWrite && !isFrozen && (
                        <button
                          type="button"
                          onClick={() => removeOptionGroup(g.id, g.name)}
                          className="rounded p-0.5 text-ink-muted hover:bg-red-50 hover:text-red-700"
                          title={`Delete option group "${g.name}"`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {canWrite && !isFrozen && (
              <div className="mt-2.5 flex gap-1.5">
                <input
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Option B: Carrier Inverter"
                  className="text-[12px]"
                />
                <Button variant="secondary" size="sm" onClick={addOptionGroup}>
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-line bg-canvas p-4">
            <h3 className="m-0 mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              {quote.findings.length === 0 ? (
                <CheckCircle2 size={14} className="text-[#1d6b34]" />
              ) : (
                <AlertTriangle size={14} className="text-[#b45309]" />
              )}
              Linter Checks ({quote.findings.length})
            </h3>
            {quote.findings.length === 0 ? (
              <p className="m-0 text-[12px] text-[#1d6b34]">No lint errors or warnings.</p>
            ) : (
              <ul className="m-0 max-h-36 space-y-1 overflow-y-auto pl-4 text-[12px]">
                {quote.findings.map((f, i) => (
                  <li
                    key={`${f.code}-${i}`}
                    className={f.severity === "error" ? "text-[#b91c1c]" : "text-[#92400e]"}
                  >
                    <strong>{f.code}:</strong> {f.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      )}

      {/* BOQ Line Items Table */}
      {activeTab === "boq" && (
      <div>
        <div className="hidden" aria-hidden="true" />

        <datalist id="boq-sections">
          {Array.from(new Set([...DEFAULT_SECTION_HINTS, ...lines.map((l) => l.section).filter(Boolean)])).map(
            (s) => (
              <option key={s} value={s} />
            )
          )}
        </datalist>
        <datalist id="boq-units">
          {DEFAULT_UNIT_HINTS.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        <datalist id="boq-equip-types">
          {DEFAULT_EQUIP_HINTS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-[#fafaf9] text-left text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="px-2.5 py-2">#</th>
                <th className="px-2.5 py-2">Section</th>
                <th className="px-2.5 py-2">Category</th>
                <th className="px-2.5 py-2 min-w-[220px]">Description</th>
                <th className="px-2.5 py-2 w-24">Qty</th>
                <th className="px-2.5 py-2 w-24">Unit</th>
                <th className="px-2.5 py-2 w-28">Equip Type</th>
                {canViewCost && <th className="px-2.5 py-2 w-28">Mat Cost</th>}
                {canViewCost && <th className="px-2.5 py-2 w-28">Lab Cost</th>}
                {canViewCost && <th className="px-2.5 py-2 w-32">Supplier</th>}
                <th className="px-2.5 py-2 w-20">Lead Days</th>
                {optionGroups.length > 0 && <th className="px-2.5 py-2 w-32">Option Group</th>}
                <th className="px-2.5 py-2 text-right">Unit Price</th>
                <th className="px-2.5 py-2 text-right">Client Total</th>
                {canWrite && !isFrozen && <th className="px-2.5 py-2" />}
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      10 +
                      (canViewCost ? 3 : 0) +
                      (optionGroups.length > 0 ? 1 : 0) +
                      (canWrite && !isFrozen ? 1 : 0)
                    }
                    className="p-8 text-center text-[13px] text-ink-muted"
                  >
                    No BOQ lines yet. Add items from Item Master, add a blank line, or import an Excel BOQ.
                  </td>
                </tr>
              ) : (
                lines.map((line, idx) => {
                  const disabled = isFrozen || !canWrite;
                  return (
                    <tr key={line.id} className="border-b border-line/60 hover:bg-[#fafaf9]/70">
                      <td className="px-2.5 py-1.5 text-ink-muted">{idx + 1}</td>
                      <td className="px-1.5 py-1.5">
                        <input
                          list="boq-sections"
                          value={line.section}
                          disabled={disabled}
                          onChange={(e) => updateLine(idx, { section: e.target.value })}
                          className="w-32 text-[12px]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <select
                          value={
                            DEFAULT_CATEGORIES.includes(line.category) ? line.category : "__custom"
                          }
                          disabled={disabled}
                          onChange={(e) => {
                            if (e.target.value !== "__custom") {
                              updateLine(idx, { category: e.target.value });
                            }
                          }}
                          className="w-40 text-[12px]"
                        >
                          {DEFAULT_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                          {!DEFAULT_CATEGORIES.includes(line.category) && (
                            <option value="__custom">{line.category}</option>
                          )}
                        </select>
                      </td>
                      <td className="px-1.5 py-1.5">
                        <input
                          value={line.description}
                          disabled={disabled}
                          onChange={(e) => updateLine(idx, { description: e.target.value })}
                          placeholder="Line description..."
                          className="w-full min-w-[200px] text-[12px]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <MoneyInput
                          value={line.quantity}
                          decimals={4}
                          prefix={null}
                          disabled={disabled}
                          onChange={(val) => updateLine(idx, { quantity: val })}
                          className="w-24 text-right text-[12px]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <input
                          list="boq-units"
                          value={line.unit}
                          disabled={disabled}
                          onChange={(e) => updateLine(idx, { unit: e.target.value })}
                          className="w-16 text-[12px]"
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <input
                          list="boq-equip-types"
                          value={line.equipmentType || ""}
                          disabled={disabled}
                          onChange={(e) =>
                            updateLine(idx, { equipmentType: e.target.value || null })
                          }
                          placeholder="VRV..."
                          className="w-24 text-[12px]"
                        />
                      </td>
                      {canViewCost && (
                        <td className="px-1.5 py-1.5">
                          <MoneyInput
                            value={line.internalMaterialUnitCost || "0"}
                            disabled={disabled}
                            onChange={(val) =>
                              updateLine(idx, { internalMaterialUnitCost: val })
                            }
                            className="w-28 text-right text-[12px]"
                          />
                        </td>
                      )}
                      {canViewCost && (
                        <td className="px-1.5 py-1.5">
                          <MoneyInput
                            value={line.internalLaborUnitCost || "0"}
                            disabled={disabled}
                            onChange={(val) =>
                              updateLine(idx, { internalLaborUnitCost: val })
                            }
                            className="w-28 text-right text-[12px]"
                          />
                        </td>
                      )}
                      {canViewCost && (
                        <td className="px-1.5 py-1.5">
                          <input
                            value={line.supplier || ""}
                            disabled={disabled}
                            onChange={(e) =>
                              updateLine(idx, { supplier: e.target.value || null })
                            }
                            placeholder="Supplier..."
                            className="w-28 text-[12px]"
                          />
                        </td>
                      )}
                      <td className="px-1.5 py-1.5">
                        <IntegerInput
                          value={line.leadTimeDays !== null && line.leadTimeDays !== undefined ? String(line.leadTimeDays) : ""}
                          min={0}
                          max={3650}
                          disabled={disabled}
                          placeholder="—"
                          onChange={(val) =>
                            updateLine(idx, {
                              leadTimeDays: val === "" ? null : parseInt(val, 10),
                            })
                          }
                          className="w-16 text-right text-[12px]"
                        />
                      </td>
                      {optionGroups.length > 0 && (
                        <td className="px-1.5 py-1.5">
                          <select
                            value={line.optionGroupId || ""}
                            disabled={disabled}
                            onChange={(e) =>
                              updateLine(idx, { optionGroupId: e.target.value || null })
                            }
                            className="w-28 text-[12px]"
                          >
                            <option value="">Base Scope</option>
                            {optionGroups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-ink-muted tabular-nums">
                        {fmtMoney(line.clientUnitPrice)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap font-semibold text-ink tabular-nums">
                        {fmtMoney(line.clientLineTotal)}
                      </td>
                      {canWrite && !isFrozen && (
                        <td className="px-2 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setLines((prev) => prev.filter((_, i) => i !== idx));
                              setDirty(true);
                            }}
                            className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                            title="Remove line"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {activeTab === "documents" && (
        <div className="p-4">
          <DocumentsPanel
            documents={quote.documents ?? []}
            filters={{ quotationId: quote.id, ...(quote.company?.id ? { companyId: quote.company.id } : {}) }}
            onChanged={() => void fetchQuotation()}
            defaultCategory="Quotation"
            emptyMessage="No signed proposals, Customer PO scans, or specs attached to this quotation yet."
          />
        </div>
      )}

      {activeTab === "fields" && (
        <div className="p-4">
          <CustomFieldsPanel entity="quotation" recordId={quote.id} />
        </div>
      )}
      </div>
      </div>

      {/* Item Master Quick Pick Modal */}
      <Modal
        open={catalogOpen}
        title="Add from Item Master"
        width={680}
        onClose={() => setCatalogOpen(false)}
      >
        <div className="space-y-3">
          <input
            value={catalogSearch}
            onChange={(e) => setCatalogSearch(e.target.value)}
            placeholder="Filter catalog by name, SKU, brand..."
            className="w-full"
          />
          <div className="max-h-80 overflow-y-auto divide-y divide-line/60 rounded border border-line">
            {filteredCatalog.length === 0 ? (
              <div className="p-4 text-center text-[13px] text-ink-muted">
                No active Item Master entries match.
              </div>
            ) : (
              filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px] hover:bg-shell"
                >
                  <div>
                    <div className="font-medium text-ink">
                      {item.sku ? `[${item.sku}] ` : ""}
                      {item.name}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {[item.category, item.brand, item.unit, item.equipmentType]
                        .filter(Boolean)
                        .join(" · ")}
                      {canViewCost && item.defaultMaterialCost
                        ? ` · Mat ${fmtMoney(item.defaultMaterialCost)}`
                        : ""}
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => addFromItemMaster(item)}>
                    <Plus size={13} /> Add
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Import BOQ Modal */}
      <Modal
        open={importOpen}
        title="Import Excel BOQ (.xlsx)"
        onClose={() => setImportOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={handleBoqUpload}>
              Import Rows
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px]">
          <p className="m-0 text-ink-muted">
            Upload an Excel BOQ with columns for Section, Category, Description, Qty, Unit
            {canViewCost ? ", Material Cost, Labor Cost, Supplier" : ""}.
          </p>
          <FormField label="Excel File (.xlsx)">
            <input ref={fileRef} type="file" accept=".xlsx" />
          </FormField>
          <label className="flex items-center gap-2 text-[12.5px]">
            <input
              type="checkbox"
              checked={replaceOnImport}
              onChange={(e) => setReplaceOnImport(e.target.checked)}
            />
            Replace existing lines in Rev {activeRev?.revisionNumber}
          </label>
        </div>
      </Modal>

      {/* Compare Revisions Modal */}
      <Modal
        open={compareOpen}
        title={`Revision Diff → vs Rev ${activeRev?.revisionNumber}`}
        width={720}
        onClose={() => setCompareOpen(false)}
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-ink-muted">Compare against base revision:</span>
            <select
              className="w-44"
              value={compareRevNum ?? ""}
              onChange={(e) => {
                const base = parseInt(e.target.value, 10) || null;
                setCompareRevNum(base);
                fetchQuotation(activeRev?.revisionNumber, base);
              }}
            >
              {quote.revisions
                .filter((r) => r.revisionNumber !== activeRev?.revisionNumber)
                .map((r) => (
                  <option key={r.id} value={r.revisionNumber}>
                    Rev {r.revisionNumber}
                  </option>
                ))}
            </select>
          </div>
          {quote.diff ? (
            <div className="max-h-96 space-y-2 overflow-y-auto text-[12.5px]">
              <div className="flex gap-3 text-[12px]">
                <Badge color="green">Added: {quote.diff.added.length}</Badge>
                <Badge color="red">Removed: {quote.diff.removed.length}</Badge>
                <Badge color="yellow">Changed: {quote.diff.changed.length}</Badge>
                <Badge color="gray">Unchanged: {quote.diff.unchangedCount}</Badge>
              </div>
              {[...quote.diff.changed, ...quote.diff.added, ...quote.diff.removed].map(
                (item, idx) => (
                  <div
                    key={`${item.key}-${idx}`}
                    className="rounded border border-line px-3 py-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-ink">{item.description}</span>
                      <Badge
                        color={
                          item.status === "added"
                            ? "green"
                            : item.status === "removed"
                            ? "red"
                            : "yellow"
                        }
                      >
                        {item.status}
                      </Badge>
                    </div>
                    <div className="text-[11.5px] text-ink-muted">
                      {item.section} · {item.category} · Qty:{" "}
                      {item.oldQty ?? "—"} → {item.newQty ?? "—"} · Client:{" "}
                      {item.oldClientTotal ? fmtMoney(item.oldClientTotal) : "—"} →{" "}
                      {item.newClientTotal ? fmtMoney(item.newClientTotal) : "—"}
                    </div>
                  </div>
                )
              )}
            </div>
          ) : (
            <p className="text-[13px] text-ink-muted">Select another revision to compare.</p>
          )}
        </div>
      </Modal>

      {/* Request Approval Modal */}
      <Modal
        open={approvalOpen}
        title="Request Commercial Approval"
        onClose={() => setApprovalOpen(false)}
      >
        <form onSubmit={handleRequestApproval} className="space-y-3">
          <p className="text-[12px] text-ink-muted">
            Submit justification for the discount/margin policy exception on {quote.quoteNumber}. Managers will be notified immediately.
          </p>
          <FormField label="Reason / Justification" required>
            <textarea
              required
              rows={3}
              className="w-full"
              value={approvalReason}
              onChange={(e) => setApprovalReason(e.target.value)}
              placeholder="e.g. Strategic key account multi-phase rollout..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setApprovalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Submit Approval Request
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer PO Modal */}
      <Modal open={poOpen} title="Customer Purchase Order (PO)" onClose={() => setPoOpen(false)}>
        <form onSubmit={saveCustomerPo} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Customer PO Number">
              <input
                className="w-full font-mono"
                value={poForm.customerPoNumber}
                onChange={(e) => setPoForm({ ...poForm, customerPoNumber: e.target.value })}
                placeholder="e.g. PO-2026-0412"
              />
            </FormField>
            <FormField label="PO Date">
              <input
                type="date"
                className="w-full"
                value={poForm.customerPoDate}
                onChange={(e) => setPoForm({ ...poForm, customerPoDate: e.target.value })}
              />
            </FormField>
            <FormField label="PO Notes" span={2}>
              <textarea
                rows={2}
                className="w-full"
                value={poForm.customerPoNotes}
                onChange={(e) => setPoForm({ ...poForm, customerPoNotes: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPoOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Save Customer PO
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
