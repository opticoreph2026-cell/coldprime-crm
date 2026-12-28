// Central access policy and field-level security (FLS) layer (Phase 1a).
//
// Single source of truth for role capabilities, route-level access policies,
// and server-side field projection. No React or Next imports so it can be used
// safely in route handlers, server helpers, and unit tests.

export type Role = "HEAD_ADMIN" | "BRANCH_ADMIN" | "STAFF";

export const CAPABILITIES = [
  "crm.read",
  "crm.write",
  "cost.view",
  "margin.view",
  "users.manage",
  "users.delete",
  "permission-sets.manage",
  "statuses.manage",
  "branch.switch",
  "sequence.configure",
  "audit.view",
  "import.run",
  "export.run",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export interface CapabilityDefinition {
  id: Capability;
  label: string;
  description: string;
}

export const CAPABILITY_DEFINITIONS: readonly CapabilityDefinition[] = [
  { id: "crm.read", label: "View CRM records", description: "Read companies, contacts, opportunities, projects, and activities." },
  { id: "crm.write", label: "Edit CRM records", description: "Create, update, and delete CRM records within the branch scope." },
  { id: "cost.view", label: "View cost prices", description: "See vendor cost prices and other cost-restricted fields." },
  { id: "margin.view", label: "View margins", description: "See margin values on quotations and reports." },
  { id: "users.manage", label: "Manage users", description: "Create users and assign branches, roles, and permission sets." },
  { id: "users.delete", label: "Delete users", description: "Permanently delete user accounts." },
  { id: "permission-sets.manage", label: "Manage permission sets", description: "Create, edit, and assign globally scoped permission sets." },
  { id: "statuses.manage", label: "Manage statuses", description: "Configure status picklists and their order." },
  { id: "branch.switch", label: "Switch branches", description: "Change the active branch, including All Branches." },
  { id: "sequence.configure", label: "Configure numbering", description: "Change document number sequences." },
  { id: "audit.view", label: "View audit history", description: "See audit and field-history views." },
  { id: "import.run", label: "Run imports", description: "Run bulk data imports." },
  { id: "export.run", label: "Run exports", description: "Generate CSV and XLSX exports." },
] as const;

const CAPABILITY_LOOKUP = new Set<string>(CAPABILITIES);

export function isCapability(value: string): value is Capability {
  return CAPABILITY_LOOKUP.has(value);
}

/**
 * Base profile capabilities. Permission sets are additive on top of this map;
 * there are no deny overrides in R1 (C-15).
 */
const ROLE_CAPABILITIES: Record<Role, ReadonlySet<Capability>> = {
  HEAD_ADMIN: new Set<Capability>([
    "crm.read",
    "crm.write",
    "cost.view",
    "margin.view",
    "users.manage",
    "users.delete",
    "permission-sets.manage",
    "statuses.manage",
    "branch.switch",
    "sequence.configure",
    "audit.view",
    "import.run",
    "export.run",
  ]),
  BRANCH_ADMIN: new Set<Capability>([
    "crm.read",
    "crm.write",
    "cost.view",
    "margin.view",
    "users.manage",
    "statuses.manage",
    "audit.view",
    "import.run",
    "export.run",
  ]),
  STAFF: new Set<Capability>([
    "crm.read",
    "crm.write",
    "import.run",
    "export.run",
  ]),
};

export function isKnownRole(role: string | null | undefined): role is Role {
  return role === "HEAD_ADMIN" || role === "BRANCH_ADMIN" || role === "STAFF";
}

export function baseCapabilitySet(role: string | null | undefined): ReadonlySet<Capability> {
  if (!isKnownRole(role)) return new Set<Capability>();
  return ROLE_CAPABILITIES[role];
}

export function capabilitiesForRole(role: string | null | undefined): Capability[] {
  return [...baseCapabilitySet(role)];
}

/**
 * Effective capabilities for a user: base role union every active permission
 * set. Unknown capability strings are ignored (deny-by-default).
 */
export function capabilitySet(
  role: string | null | undefined,
  extra: Iterable<string> = []
): ReadonlySet<Capability> {
  const caps = new Set<Capability>(baseCapabilitySet(role));
  for (const value of extra) {
    if (isCapability(value)) caps.add(value);
  }
  return caps;
}

/** Validated, de-duplicated capability list for writes and UI payloads. */
export function sanitizeCapabilities(values: Iterable<string>): Capability[] {
  const caps = new Set<Capability>();
  for (const value of values) {
    if (isCapability(value)) caps.add(value);
  }
  return CAPABILITIES.filter((cap) => caps.has(cap));
}

export function hasCapability(
  caps: ReadonlySet<Capability> | null | undefined,
  cap: Capability
): boolean {
  return caps?.has(cap) ?? false;
}

/**
 * Route-to-capability policy matrix. Every API handler export is represented
 * here; `tests/access/route-matrix.test.ts` fails if a route file or method is
 * missing. Handlers enforce the policy at runtime via requireRouteAccess().
 */
export type RouteAccess = "authenticated" | "cron" | Capability;

export interface RouteAccessRule {
  path: string;
  methods: readonly string[];
  access: RouteAccess;
}

export const ROUTE_ACCESS_MATRIX: readonly RouteAccessRule[] = [
  // Setup & administration
  { path: "/api/users", methods: ["GET", "POST"], access: "users.manage" },
  { path: "/api/users/assignable", methods: ["GET"], access: "crm.read" },
  { path: "/api/users/[id]", methods: ["GET", "PUT"], access: "users.manage" },
  { path: "/api/users/[id]", methods: ["DELETE"], access: "users.delete" },
  { path: "/api/permission-sets", methods: ["GET", "POST"], access: "permission-sets.manage" },
  { path: "/api/permission-sets/[id]", methods: ["GET", "PUT", "DELETE"], access: "permission-sets.manage" },
  { path: "/api/status-definitions", methods: ["GET"], access: "authenticated" },
  { path: "/api/status-definitions", methods: ["POST"], access: "statuses.manage" },
  { path: "/api/status-definitions/[id]", methods: ["PUT", "DELETE"], access: "statuses.manage" },
  { path: "/api/status-definitions/reorder", methods: ["PUT"], access: "statuses.manage" },
  { path: "/api/admin/sequences", methods: ["GET", "PUT"], access: "sequence.configure" },
  { path: "/api/admin/branch-profile", methods: ["GET"], access: "crm.read" },
  { path: "/api/admin/branch-profile", methods: ["PUT"], access: "statuses.manage" },
  { path: "/api/approvals", methods: ["GET"], access: "crm.read" },
  { path: "/api/approvals", methods: ["POST"], access: "crm.write" },
  { path: "/api/approvals/[id]", methods: ["PUT"], access: "statuses.manage" },
  { path: "/api/auth/switch-branch", methods: ["POST"], access: "branch.switch" },
  { path: "/api/branches", methods: ["GET"], access: "authenticated" },
  { path: "/api/profile", methods: ["GET", "PUT"], access: "authenticated" },
  { path: "/api/notifications", methods: ["GET"], access: "authenticated" },
  { path: "/api/notifications/[id]/read", methods: ["POST"], access: "authenticated" },
  { path: "/api/notifications/read-all", methods: ["POST"], access: "authenticated" },
  { path: "/api/saved-views", methods: ["GET", "POST"], access: "authenticated" },
  { path: "/api/saved-views/[id]", methods: ["DELETE"], access: "authenticated" },

  // CRM records
  { path: "/api/dashboard", methods: ["GET"], access: "authenticated" },
  { path: "/api/search", methods: ["GET"], access: "crm.read" },
  { path: "/api/reports", methods: ["GET"], access: "crm.read" },
  { path: "/api/reports/weekly", methods: ["GET"], access: "crm.read" },
  { path: "/api/reports/notes", methods: ["PUT"], access: "crm.write" },
  { path: "/api/companies", methods: ["GET"], access: "crm.read" },
  { path: "/api/companies", methods: ["POST"], access: "crm.write" },
  { path: "/api/companies/duplicates", methods: ["GET"], access: "crm.read" },
  { path: "/api/companies/merge", methods: ["POST"], access: "crm.write" },
  { path: "/api/companies/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/companies/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/companies/[id]/relationships", methods: ["GET"], access: "crm.read" },
  { path: "/api/companies/[id]/relationships", methods: ["POST", "DELETE"], access: "crm.write" },
  { path: "/api/competitors", methods: ["GET"], access: "crm.read" },
  { path: "/api/competitors", methods: ["POST"], access: "crm.write" },
  { path: "/api/competitors/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/competitors/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/contacts", methods: ["GET"], access: "crm.read" },
  { path: "/api/contacts", methods: ["POST"], access: "crm.write" },
  { path: "/api/contacts/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/contacts/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/leads", methods: ["GET"], access: "crm.read" },
  { path: "/api/leads", methods: ["POST"], access: "crm.write" },
  { path: "/api/leads/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/leads/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/leads/[id]/convert", methods: ["POST"], access: "crm.write" },
  { path: "/api/opportunities", methods: ["GET"], access: "crm.read" },
  { path: "/api/opportunities", methods: ["POST"], access: "crm.write" },
  { path: "/api/opportunities/duplicates", methods: ["GET"], access: "crm.read" },
  { path: "/api/opportunities/merge", methods: ["POST"], access: "crm.write" },
  { path: "/api/opportunities/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/opportunities/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/opportunities/[id]/contacts", methods: ["GET"], access: "crm.read" },
  { path: "/api/opportunities/[id]/contacts", methods: ["POST", "DELETE"], access: "crm.write" },
  { path: "/api/opportunities/[id]/outcome", methods: ["POST"], access: "crm.write" },
  { path: "/api/projects", methods: ["GET"], access: "crm.read" },
  { path: "/api/projects", methods: ["POST"], access: "crm.write" },
  { path: "/api/projects/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/projects/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/billing/milestones", methods: ["GET"], access: "crm.read" },
  { path: "/api/billing/milestones", methods: ["POST"], access: "crm.write" },
  { path: "/api/billing/milestones/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/billing/invoices", methods: ["GET"], access: "crm.read" },
  { path: "/api/billing/invoices", methods: ["POST"], access: "crm.write" },
  { path: "/api/billing/invoices/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/billing/invoices/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/billing/collections", methods: ["GET"], access: "crm.read" },
  { path: "/api/billing/collections", methods: ["POST"], access: "crm.write" },
  { path: "/api/billing/withholding", methods: ["GET"], access: "crm.read" },
  { path: "/api/billing/withholding", methods: ["POST"], access: "crm.write" },
  { path: "/api/billing/withholding/[id]", methods: ["PUT"], access: "crm.write" },
  { path: "/api/billing/export", methods: ["GET"], access: "export.run" },
  { path: "/api/accreditations", methods: ["GET"], access: "crm.read" },
  { path: "/api/accreditations", methods: ["POST"], access: "crm.write" },
  { path: "/api/accreditations/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/accreditations/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/activities", methods: ["GET"], access: "crm.read" },
  { path: "/api/activities", methods: ["POST"], access: "crm.write" },
  { path: "/api/activities/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/activities/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/documents", methods: ["GET"], access: "crm.read" },
  { path: "/api/documents", methods: ["POST"], access: "crm.write" },
  { path: "/api/documents/[id]", methods: ["DELETE"], access: "crm.write" },
  { path: "/api/vendors", methods: ["GET"], access: "crm.read" },
  { path: "/api/vendors", methods: ["POST"], access: "crm.write" },
  { path: "/api/vendors/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/vendors/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/vendors/[id]/contacts", methods: ["GET"], access: "crm.read" },
  { path: "/api/vendors/[id]/contacts", methods: ["POST"], access: "crm.write" },
  { path: "/api/vendors/contacts/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/vendors/[id]/materials", methods: ["GET"], access: "crm.read" },
  { path: "/api/vendors/[id]/materials", methods: ["POST"], access: "crm.write" },
  { path: "/api/vendors/materials/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/products", methods: ["GET"], access: "crm.read" },
  { path: "/api/products", methods: ["POST"], access: "crm.write" },
  { path: "/api/products/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/products/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/products/import", methods: ["POST"], access: "import.run" },
  { path: "/api/vendors/import", methods: ["POST"], access: "cost.view" },
  { path: "/api/item-master", methods: ["GET"], access: "crm.read" },
  { path: "/api/item-master", methods: ["POST"], access: "crm.write" },
  { path: "/api/item-master/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/item-master/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/price-book", methods: ["GET", "POST"], access: "cost.view" },
  { path: "/api/price-book/[id]", methods: ["PUT", "DELETE"], access: "cost.view" },
  { path: "/api/quotations", methods: ["GET"], access: "crm.read" },
  { path: "/api/quotations", methods: ["POST"], access: "crm.write" },
  { path: "/api/quotations/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/quotations/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/quotations/[id]/revisions", methods: ["POST"], access: "crm.write" },
  { path: "/api/quotations/[id]/import-boq", methods: ["POST"], access: "import.run" },
  { path: "/api/quotations/[id]/export-boq", methods: ["GET"], access: "export.run" },
  { path: "/api/quotations/[id]/pdf", methods: ["GET"], access: "export.run" },
  { path: "/api/design-requests", methods: ["GET"], access: "crm.read" },
  { path: "/api/design-requests", methods: ["POST"], access: "crm.write" },
  { path: "/api/design-requests/[id]", methods: ["GET"], access: "crm.read" },
  { path: "/api/design-requests/[id]", methods: ["PUT", "DELETE"], access: "crm.write" },
  { path: "/api/design-requests/[id]/to-quotation", methods: ["POST"], access: "crm.write" },
  { path: "/api/purchase-orders", methods: ["GET"], access: "cost.view" },
  { path: "/api/purchase-orders", methods: ["POST"], access: "cost.view" },
  { path: "/api/purchase-orders/[id]", methods: ["GET", "PUT", "DELETE"], access: "cost.view" },
  { path: "/api/operations/warehouses", methods: ["GET"], access: "crm.read" },
  { path: "/api/operations/warehouses", methods: ["POST"], access: "crm.write" },
  { path: "/api/operations/inventory", methods: ["GET"], access: "crm.read" },
  { path: "/api/operations/inventory", methods: ["POST"], access: "crm.write" },
  { path: "/api/operations/crews", methods: ["GET"], access: "crm.read" },
  { path: "/api/operations/crews", methods: ["POST", "PUT"], access: "crm.write" },
  { path: "/api/operations/service-tickets", methods: ["GET"], access: "crm.read" },
  { path: "/api/operations/service-tickets", methods: ["POST", "PUT"], access: "crm.write" },
  { path: "/api/projects/tasks", methods: ["GET"], access: "crm.read" },
  { path: "/api/projects/tasks", methods: ["POST", "PUT", "DELETE"], access: "crm.write" },
  { path: "/api/workflows", methods: ["GET"], access: "crm.read" },
  { path: "/api/workflows", methods: ["POST", "PUT", "DELETE"], access: "statuses.manage" },
  { path: "/api/custom-fields", methods: ["GET"], access: "crm.read" },
  { path: "/api/custom-fields", methods: ["POST", "DELETE"], access: "statuses.manage" },
  { path: "/api/custom-fields/values", methods: ["GET"], access: "crm.read" },
  { path: "/api/custom-fields/values", methods: ["PUT"], access: "crm.write" },
  { path: "/api/reports/custom", methods: ["GET"], access: "crm.read" },
  { path: "/api/reports/custom", methods: ["POST", "DELETE"], access: "crm.write" },
  { path: "/api/targets", methods: ["GET"], access: "crm.read" },
  { path: "/api/targets", methods: ["POST", "DELETE"], access: "users.manage" },
  { path: "/api/import", methods: ["POST"], access: "import.run" },
  { path: "/api/export", methods: ["GET"], access: "export.run" },

  // Background jobs
  { path: "/api/cron/outbox", methods: ["GET", "POST"], access: "cron" },
] as const;

function routePattern(path: string): RegExp {
  const escaped = path
    .split("/")
    .map((segment) => {
      if (segment.startsWith("[...") && segment.endsWith("]")) return ".*";
      if (segment.startsWith("[") && segment.endsWith("]")) return "[^/]+";
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return new RegExp(`^${escaped}/?$`);
}

const ROUTE_MATCHERS = ROUTE_ACCESS_MATRIX.map((rule) => ({
  rule,
  pattern: routePattern(rule.path),
}));

/** Policy for an actual request pathname + method, or null when undeclared. */
export function routeAccessFor(pathname: string, method: string): RouteAccess | null {
  const upper = method.toUpperCase();
  for (const entry of ROUTE_MATCHERS) {
    if (!entry.rule.methods.includes(upper)) continue;
    if (entry.pattern.test(pathname)) return entry.rule.access;
  }
  return null;
}

/** Fields hidden from callers lacking `cost.view` / `margin.view`. */
export const COST_RESTRICTED_FIELDS = new Set([
  "unitPrice",
  "internalMaterial",
  "internalMaterialUnit",
  "internalMaterialTotal",
  "internalLabor",
  "internalLaborUnit",
  "internalLaborTotal",
  "internalTotal",
  "vendorDiscount",
  "vendorDiscountBps",
  "priceBookEntryId",
  "appliedDiscount",
  "margin",
  "marginPct",
]);

/**
 * Server-side FLS projection: recursively removes cost/margin/vendor-discount
 * keys when the caller lacks `cost.view`. Returns a clean deep copy.
 */
export function projectForCapabilities<T>(
  data: T,
  caps: ReadonlySet<Capability> | null | undefined
): T {
  if (hasCapability(caps, "cost.view")) {
    return data;
  }
  return JSON.parse(
    JSON.stringify(data, (key, value) => (COST_RESTRICTED_FIELDS.has(key) ? undefined : value))
  ) as T;
}

/**
 * Enforce branch isolation for single-record access.
 * HEAD_ADMIN with no active branch may read across branches; all other callers
 * must match `recordBranchId === callerBranchId`.
 */
export function canAccessBranchRecord(opts: {
  role: string | null | undefined;
  callerBranchId: string | null | undefined;
  activeBranchId?: string | null | undefined;
  recordBranchId: string;
}): boolean {
  if (!isKnownRole(opts.role)) return false;
  if (opts.role === "HEAD_ADMIN" && !opts.activeBranchId) {
    return true;
  }
  const effectiveBranch = opts.activeBranchId || opts.callerBranchId;
  return Boolean(effectiveBranch && effectiveBranch === opts.recordBranchId);
}
