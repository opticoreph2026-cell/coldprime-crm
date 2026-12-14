// Central access policy and field-level security (FLS) layer (Phase 1a).
//
// Single source of truth for role capabilities, route-level access policies,
// and server-side field projection. No React or Next imports so it can be used
// safely in route handlers, server helpers, and unit tests.

export type Role = "HEAD_ADMIN" | "BRANCH_ADMIN" | "STAFF";

export type Capability =
  | "crm.read"
  | "crm.write"
  | "cost.view"
  | "margin.view"
  | "users.manage"
  | "statuses.manage"
  | "branch.switch"
  | "mailbox.shared"
  | "emails.purge"
  | "sequence.configure"
  | "audit.view"
  | "import.run"
  | "export.run";

const ROLE_CAPABILITIES: Record<Role, ReadonlySet<Capability>> = {
  HEAD_ADMIN: new Set<Capability>([
    "crm.read",
    "crm.write",
    "cost.view",
    "margin.view",
    "users.manage",
    "statuses.manage",
    "branch.switch",
    "mailbox.shared",
    "emails.purge",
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
    "mailbox.shared",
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

export function capabilitiesForRole(role: string | null | undefined): Capability[] {
  if (!isKnownRole(role)) return [];
  return [...ROLE_CAPABILITIES[role]];
}

export function hasCapability(role: string | null | undefined, cap: Capability): boolean {
  if (!isKnownRole(role)) return false;
  return ROLE_CAPABILITIES[role].has(cap);
}

/**
 * Route-to-capability policy matrix used by both API guards and tests to ensure
 * sensitive endpoints never drift from documented role rules.
 */
export const ROUTE_ACCESS_MATRIX: readonly {
  path: string;
  methods: readonly string[];
  requiredCapability: Capability;
}[] = [
  { path: "/api/users", methods: ["GET", "POST"], requiredCapability: "users.manage" },
  { path: "/api/users/[id]", methods: ["GET", "PUT"], requiredCapability: "users.manage" },
  { path: "/api/status-definitions", methods: ["POST"], requiredCapability: "statuses.manage" },
  { path: "/api/status-definitions/[id]", methods: ["PUT", "DELETE"], requiredCapability: "statuses.manage" },
  { path: "/api/status-definitions/reorder", methods: ["PUT"], requiredCapability: "statuses.manage" },
  { path: "/api/auth/switch-branch", methods: ["POST"], requiredCapability: "branch.switch" },
  { path: "/api/emails/mailbox", methods: ["GET"], requiredCapability: "mailbox.shared" },
  { path: "/api/admin/sequences", methods: ["GET", "PUT"], requiredCapability: "sequence.configure" },
  { path: "/api/vendors/[id]/materials", methods: ["GET", "POST"], requiredCapability: "crm.read" },
] as const;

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
export function projectForRole<T>(data: T, role: string | null | undefined): T {
  if (hasCapability(role, "cost.view")) {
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
