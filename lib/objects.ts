// Core CRM object registry (Phase 1a).
// Defines canonical object metadata, routes, and search/list properties for
// the primary platform entities.

export type CrmObjectKey =
  | "company"
  | "contact"
  | "opportunity"
  | "project"
  | "activity"
  | "vendor"
  | "product";

export interface CrmObjectDefinition {
  key: CrmObjectKey;
  label: string;
  pluralLabel: string;
  listHref: string;
  detailHrefPrefix?: string;
  createHref: string;
  apiBase: string;
  branchScoped: boolean;
  hasCostFields?: boolean;
}

export const CRM_OBJECTS: Record<CrmObjectKey, CrmObjectDefinition> = {
  company: {
    key: "company",
    label: "Company",
    pluralLabel: "Companies",
    listHref: "/companies",
    detailHrefPrefix: "/companies/",
    createHref: "/companies?new=1",
    apiBase: "/api/companies",
    branchScoped: true,
  },
  contact: {
    key: "contact",
    label: "Contact",
    pluralLabel: "Contacts",
    listHref: "/contacts",
    detailHrefPrefix: "/contacts/",
    createHref: "/contacts?new=1",
    apiBase: "/api/contacts",
    branchScoped: true,
  },
  // Interim adapter (C-16): opportunities are backed by existing Lead rows.
  // The physical rename to Opportunity lands in Phase 2.
  opportunity: {
    key: "opportunity",
    label: "Opportunity",
    pluralLabel: "Opportunities",
    listHref: "/opportunities",
    detailHrefPrefix: "/opportunities/",
    createHref: "/opportunities?new=1",
    apiBase: "/api/leads",
    branchScoped: true,
  },
  project: {
    key: "project",
    label: "Project",
    pluralLabel: "Projects",
    listHref: "/projects",
    createHref: "/projects?new=1",
    apiBase: "/api/projects",
    branchScoped: true,
  },
  activity: {
    key: "activity",
    label: "Activity",
    pluralLabel: "Activities",
    listHref: "/activities",
    createHref: "/activities?new=1",
    apiBase: "/api/activities",
    branchScoped: true,
  },
  vendor: {
    key: "vendor",
    label: "Vendor",
    pluralLabel: "Vendors",
    listHref: "/vendors",
    detailHrefPrefix: "/vendors/",
    createHref: "/vendors",
    apiBase: "/api/vendors",
    branchScoped: true,
    hasCostFields: true,
  },
  product: {
    key: "product",
    label: "Product",
    pluralLabel: "Products",
    listHref: "/products",
    createHref: "/products",
    apiBase: "/api/products",
    branchScoped: true,
  },
};

export const CRM_OBJECT_LIST = Object.values(CRM_OBJECTS);

export function resolveRouteLabel(pathname: string): string {
  for (const obj of CRM_OBJECT_LIST) {
    if (obj.detailHrefPrefix && pathname.startsWith(obj.detailHrefPrefix)) {
      return `${obj.label} Record`;
    }
    if (pathname === obj.listHref) {
      return obj.pluralLabel;
    }
  }
  if (pathname === "/dashboard") return "Home";
  // Compatibility alias: /leads redirects to /opportunities (C-16).
  if (pathname === "/leads") return "Opportunities";
  if (pathname === "/emails") return "Emails";
  if (pathname === "/emails/compose") return "Compose Email";
  if (pathname === "/emails/sent") return "Sent Emails";
  if (pathname === "/reports") return "Reports";
  if (pathname === "/users") return "Users";
  if (pathname === "/permission-sets") return "Permission Sets";
  if (pathname === "/admin/statuses") return "Statuses";
  if (pathname === "/admin/sequences") return "Number Sequences";
  if (pathname === "/email-templates") return "Email Templates";
  if (pathname === "/import-export") return "Import & Export";
  if (pathname.startsWith("/planned/")) {
    const slug = pathname.split("/").filter(Boolean).pop() || "Planned";
    return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return "Workspace";
}
