import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarPlus,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderPlus,
  Home,
  Inbox,
  PencilRuler,
  Settings,
  ShoppingCart,
  Target,
  Award,
  UserPlus,
  Wrench,
} from "lucide-react";
import type { Capability } from "./access";

/** A capability, or an "any of" capability list. */
export type CapabilityRequirement = Capability | readonly Capability[];

export type AppTab = {
  id: string;
  label: string;
  href: string;
  /** Module is on the roadmap but has no implementation yet. */
  planned?: boolean;
  /** Tab is only visible when the viewer holds this capability (or any listed). */
  capability?: CapabilityRequirement;
};

export type AppDefinition = {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Tile colour used by the app launcher. */
  color: string;
  defaultHref: string;
  tabs: AppTab[];
  /**
   * App-level visibility gate. Tabs are filtered independently, so an app is
   * also hidden when the viewer cannot see any of its live tabs.
   */
  capability?: CapabilityRequirement;
  /** App is entirely on the roadmap (no live object yet). */
  planned?: boolean;
};

export function plannedHref(appId: string, moduleId?: string): string {
  return moduleId ? `/planned/${appId}/${moduleId}` : `/planned/${appId}`;
}

function meetsRequirement(
  caps: ReadonlySet<Capability> | null | undefined,
  requirement?: CapabilityRequirement
): boolean {
  if (!requirement) return true;
  if (!caps) return false;
  const required = typeof requirement === "string" ? [requirement] : [...requirement];
  return required.some((capability) => caps.has(capability));
}

export function canSeeApp(
  caps: ReadonlySet<Capability> | null | undefined,
  app: AppDefinition
): boolean {
  if (!meetsRequirement(caps, app.capability)) return false;
  return app.tabs.some((tab) => meetsRequirement(caps, tab.capability));
}

export const APPS: AppDefinition[] = [
  {
    id: "home",
    label: "Home",
    description: "Your day, tasks, and recent records",
    icon: Home,
    color: "#0176d3",
    defaultHref: "/dashboard",
    tabs: [{ id: "home", label: "Home", href: "/dashboard" }],
  },
  {
    id: "sales",
    label: "Sales",
    description: "Companies, contacts, opportunities, and accreditations",
    icon: Briefcase,
    color: "#2e844a",
    defaultHref: "/companies",
    capability: "crm.read",
    tabs: [
      { id: "leads", label: "Leads", href: "/leads", capability: "crm.read" },
      { id: "companies", label: "Companies", href: "/companies", capability: "crm.read" },
      { id: "contacts", label: "Contacts", href: "/contacts", capability: "crm.read" },
      {
        id: "opportunities",
        label: "Opportunities",
        href: "/opportunities",
        capability: "crm.read",
      },
      {
        id: "accreditations",
        label: "Accreditations",
        href: "/accreditations",
        capability: "crm.read",
      },
      { id: "activities", label: "Activities", href: "/activities", capability: "crm.read" },
      { id: "competitors", label: "Competitors", href: "/competitors", capability: "crm.read" },
    ],
  },
  {
    id: "design",
    label: "Design",
    description: "Quotations, drawings, and take-off",
    icon: PencilRuler,
    color: "#7526e3",
    defaultHref: "/quotations",
    capability: "crm.read",
    tabs: [
      { id: "quotations", label: "Quotations", href: "/quotations", capability: "crm.read" },
      { id: "drawings", label: "Drawings & Take-Off", href: "/design/drawings", capability: "crm.read" },
      { id: "costing", label: "Costing & VE", href: "/design/costing", capability: "cost.view" },
    ],
  },
  {
    id: "purchasing",
    label: "Purchasing",
    description: "Vendors, item master, products, and price book",
    icon: ShoppingCart,
    color: "#a96404",
    defaultHref: "/vendors",
    capability: "crm.read",
    tabs: [
      { id: "vendors", label: "Vendors", href: "/vendors", capability: "crm.read" },
      { id: "item-master", label: "Item Master", href: "/item-master", capability: "crm.read" },
      { id: "price-book", label: "Price Book", href: "/price-book", capability: "cost.view" },
      { id: "purchase-orders", label: "Purchase Orders", href: "/purchasing/purchase-orders", capability: "cost.view" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    description: "Warehouses, crews, and service delivery",
    icon: Wrench,
    color: "#0b827c",
    defaultHref: "/operations/warehouses",
    capability: "crm.read",
    tabs: [
      { id: "warehouses", label: "Warehouses", href: "/operations/warehouses", capability: "crm.read" },
      { id: "inventory", label: "Inventory", href: "/operations/inventory", capability: "crm.read" },
      { id: "crews", label: "Crews", href: "/operations/crews", capability: "crm.read" },
      { id: "service", label: "Service Tickets", href: "/operations/service", capability: "crm.read" },
    ],
  },
  {
    id: "projects",
    label: "Projects",
    description: "Delivery schedule, reports, and billing",
    icon: FolderKanban,
    color: "#3a49da",
    defaultHref: "/projects",
    capability: "crm.read",
    tabs: [
      { id: "projects", label: "Projects", href: "/projects", capability: "crm.read" },
      { id: "schedule", label: "Schedule", href: "/projects/schedule", capability: "crm.read" },
      { id: "reports", label: "Reports", href: "/reports", capability: "crm.read" },
      { id: "report-builder", label: "Report Builder", href: "/reports/builder", capability: "crm.read" },
      { id: "billing", label: "Billing", href: "/projects/billing", capability: "crm.read" },
    ],
  },
  {
    id: "admin",
    label: "Setup",
    description: "Users, permission sets, statuses, numbering, and data tools",
    icon: Settings,
    color: "#5c5c5c",
    defaultHref: "/users",
    capability: [
      "permission-sets.manage",
      "users.manage",
      "statuses.manage",
      "sequence.configure",
      "import.run",
      "export.run",
    ],
    tabs: [
      { id: "users", label: "Users", href: "/users", capability: "users.manage" },
      {
        id: "permission-sets",
        label: "Permission Sets",
        href: "/permission-sets",
        capability: "permission-sets.manage",
      },
      { id: "statuses", label: "Statuses", href: "/admin/statuses", capability: "statuses.manage" },
      {
        id: "company-setup",
        label: "Company & Approvals",
        href: "/admin/company-setup",
        capability: "statuses.manage",
      },
      {
        id: "automations",
        label: "Automations",
        href: "/admin/automations",
        capability: "statuses.manage",
      },
      {
        id: "custom-fields",
        label: "Custom Fields",
        href: "/admin/custom-fields",
        capability: "statuses.manage",
      },
      {
        id: "targets",
        label: "Targets & Quotas",
        href: "/admin/targets",
        capability: "users.manage",
      },
      {
        id: "sequences",
        label: "Numbering",
        href: "/admin/sequences",
        capability: "sequence.configure",
      },
      {
        id: "import-export",
        label: "Import & Export",
        href: "/import-export",
        capability: ["import.run", "export.run"],
      },
    ],
  },
];

export type QuickCreateAction = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  keywords?: string;
  capability?: CapabilityRequirement;
};

export const QUICK_CREATE: QuickCreateAction[] = [
  { id: "lead", label: "New Lead", href: "/leads?new=1", icon: Inbox, keywords: "inquiry referral itb walk-in", capability: "crm.write" },
  { id: "company", label: "New Company", href: "/companies?new=1", icon: Building2, keywords: "account client customer", capability: "crm.write" },
  { id: "contact", label: "New Contact", href: "/contacts?new=1", icon: UserPlus, keywords: "person", capability: "crm.write" },
  { id: "opportunity", label: "New Opportunity", href: "/opportunities?new=1", icon: Target, keywords: "prospect deal", capability: "crm.write" },
  { id: "quotation", label: "New Quotation", href: "/quotations?new=1", icon: PencilRuler, keywords: "quote boq estimate", capability: "crm.write" },
  { id: "accreditation", label: "New Accreditation", href: "/accreditations?new=1", icon: BadgeCheck, keywords: "certificate compliance", capability: "crm.write" },
  { id: "competitor", label: "New Competitor", href: "/competitors?new=1", icon: Award, keywords: "rival brand loss", capability: "crm.write" },
  { id: "project", label: "New Project", href: "/projects?new=1", icon: FolderPlus, keywords: "job site", capability: "crm.write" },
  { id: "activity", label: "Log Activity", href: "/activities?new=1", icon: CalendarPlus, keywords: "call meeting task follow-up", capability: "crm.write" },
  { id: "design-request", label: "New Design Request", href: "/design/drawings?new=1", icon: FileSpreadsheet, keywords: "cad tr heat load drawing", capability: "crm.write" },
  { id: "purchase-order", label: "New Purchase Order", href: "/purchasing/purchase-orders?new=1", icon: ClipboardList, keywords: "po supplier procurement", capability: "cost.view" },
  { id: "invoice", label: "New Invoice", href: "/projects/billing?new=1", icon: FileText, keywords: "billing si collection 2307", capability: "crm.write" },
  { id: "project-task", label: "New Schedule Task", href: "/projects/schedule?new=1", icon: FolderKanban, keywords: "wbs milestone timeline", capability: "crm.write" },
  { id: "service-ticket", label: "New Service Ticket", href: "/operations/service?new=1", icon: Wrench, keywords: "warranty pms repair dispatch", capability: "crm.write" },
];

/** Apps whose app-level and tab-level capability requirements are satisfied. */
export function appsForCapabilities(
  caps: ReadonlySet<Capability> | null | undefined
): AppDefinition[] {
  const visible: AppDefinition[] = [];
  for (const app of APPS) {
    if (!meetsRequirement(caps, app.capability)) continue;
    const tabs = app.tabs.filter((tab) => meetsRequirement(caps, tab.capability));
    if (tabs.length === 0) continue;
    visible.push({ ...app, tabs });
  }
  return visible;
}

export function quickCreateForCapabilities(
  caps: ReadonlySet<Capability> | null | undefined
): QuickCreateAction[] {
  return QUICK_CREATE.filter((action) => meetsRequirement(caps, action.capability));
}

/** Longest-prefix match of a pathname to an app (falls back to Home). */
export function findApp(pathname: string): AppDefinition {
  let match: AppDefinition | undefined;
  let matchLength = -1;

  for (const app of APPS) {
    const candidates = [app.defaultHref, ...app.tabs.map((tab) => tab.href)];
    for (const href of candidates) {
      const path = href.split("?")[0];
      if ((pathname === path || pathname.startsWith(`${path}/`)) && path.length > matchLength) {
        match = app;
        matchLength = path.length;
      }
    }
  }

  if (match) return match;

  if (pathname === "/products" || pathname.startsWith("/products/")) {
    return APPS.find((app) => app.id === "purchasing") ?? APPS[0];
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return APPS.find((app) => app.id === "admin") ?? APPS[0];
  }

  return APPS[0];
}

/** True when `href` is the active tab for `pathname`. */
export function isTabActive(href: string, pathname: string): boolean {
  const path = href.split("?")[0];
  return pathname === path || pathname.startsWith(`${path}/`);
}

