// Core CRM object registry (Phase 1a, extended Phase 2 deal spine).
// Defines canonical object metadata, routes, and search/list properties for
// the primary platform entities.

export type CrmObjectKey =
  | "company"
  | "contact"
  | "opportunity"
  | "accreditation"
  | "lead"
  | "competitor"
  | "quotation"
  | "item-master"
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
  lead: {
    key: "lead",
    label: "Lead",
    pluralLabel: "Leads",
    listHref: "/leads",
    detailHrefPrefix: "/leads/",
    createHref: "/leads?new=1",
    apiBase: "/api/leads",
    branchScoped: true,
  },
  opportunity: {
    key: "opportunity",
    label: "Opportunity",
    pluralLabel: "Opportunities",
    listHref: "/opportunities",
    detailHrefPrefix: "/opportunities/",
    createHref: "/opportunities?new=1",
    apiBase: "/api/opportunities",
    branchScoped: true,
  },
  accreditation: {
    key: "accreditation",
    label: "Accreditation",
    pluralLabel: "Accreditations",
    listHref: "/accreditations",
    detailHrefPrefix: "/accreditations/",
    createHref: "/accreditations?new=1",
    apiBase: "/api/accreditations",
    branchScoped: true,
  },
  competitor: {
    key: "competitor",
    label: "Competitor",
    pluralLabel: "Competitors",
    listHref: "/competitors",
    createHref: "/competitors?new=1",
    apiBase: "/api/competitors",
    branchScoped: true,
  },
  quotation: {
    key: "quotation",
    label: "Quotation",
    pluralLabel: "Quotations",
    listHref: "/quotations",
    detailHrefPrefix: "/quotations/",
    createHref: "/quotations?new=1",
    apiBase: "/api/quotations",
    branchScoped: true,
    hasCostFields: true,
  },
  "item-master": {
    key: "item-master",
    label: "Item Master",
    pluralLabel: "Item Master",
    listHref: "/item-master",
    createHref: "/item-master",
    apiBase: "/api/item-master",
    branchScoped: true,
    hasCostFields: true,
  },
  project: {
    key: "project",
    label: "Project",
    pluralLabel: "Projects",
    listHref: "/projects",
    detailHrefPrefix: "/projects/",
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
  if (pathname === "/price-book") return "Price Book";
  if (pathname === "/reports") return "Reports";
  if (pathname === "/users") return "Users";
  if (pathname === "/permission-sets") return "Permission Sets";
  if (pathname === "/admin/statuses") return "Statuses";
  if (pathname === "/admin/sequences") return "Number Sequences";
  if (pathname === "/import-export") return "Import & Export";
  if (pathname.startsWith("/planned/")) {
    const slug = pathname.split("/").filter(Boolean).pop() || "Planned";
    return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return "Workspace";
}
