// Shared API/entity types — single source of truth for shapes returned by /api routes.
// Scalars are always present (Prisma returns full rows); relation fields are typed
// per what the page APIs include (list endpoints return reduced relation shapes).

export interface EntityRef {
  id: string;
  name: string;
}

export interface CompanyOption {
  id: string;
  name: string;
}

export interface ProjectOption {
  id: string;
  projectName: string;
}

export interface CompanyContactRef {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  position?: string | null;
  email?: string | null;
  mobile?: string | null;
}

export interface CompanyProjectRef {
  id: string;
  status: string;
  projectName?: string;
  projectLocation?: string | null;
  createdAt?: string;
}

export interface Company {
  id: string;
  name: string;
  registeredName?: string | null;
  tin?: string | null;
  parentCompanyId?: string | null;
  parentCompany?: EntityRef | null;
  childCompanies?: EntityRef[];
  type: string;
  industry: string;
  email: string | null;
  mobile1: string | null;
  mobile2: string | null;
  mobile3: string | null;
  landline1: string | null;
  landline2: string | null;
  landline3: string | null;
  barangay?: string | null;
  city?: string | null;
  province?: string | null;
  address: string | null;
  website: string | null;
  status: string;
  notes: string | null;
  source: string | null;
  version?: number;
  createdAt: string;
  contacts: CompanyContactRef[];
  projects: CompanyProjectRef[];
  activities: { id: string; type: string; date: string; description: string | null; performedBy: string | null }[];
  /** Opportunities (deal spine) linked to this account. */
  opportunities?: OpportunityRef[];
  /** Quotations linked to this account. */
  quotations?: {
    id: string;
    quoteNumber: string;
    title: string;
    status: string;
    validUntil?: string | null;
    updatedAt: string;
    currentRevisionNumber: number;
  }[];
  /** Lead (Inquiry) records linked to this account. */
  leads: LeadRef[];
  accountRelationshipsFrom?: AccountRelationship[];
  accountRelationshipsTo?: AccountRelationship[];
  accreditations?: Accreditation[];
  documents?: Document[];
  _count: { activities: number; opportunities?: number; leads: number; accreditations?: number };
}

/** Opportunity summary embedded on a company detail response. */
export interface OpportunityRef {
  id: string;
  type: string;
  status: string;
  priority: string;
  estimatedValue: number | null;
  manualCogs?: number | string | null;
  manualTax?: number | string | null;
  manualDiscount?: number | string | null;
  legacyAmount?: number | null;
  financialSummary?: {
    sourceType: "quotation" | "manual";
    sourceLabel: string;
    isQuoteLinked: boolean;
    quotationId?: string;
    quoteNumber?: string;
    revisionNumber?: number;
    amount: string | null;
    expectedRevenue: string | null;
    discount: string | null;
    tax: string | null;
    cogs?: string | null;
    grossProfit?: string | null;
    marginPct?: string | null;
  };
  dateAdded: string;
  semantic?: string;
  probability?: number;
}

/** True Lead (Inquiry) summary embedded on company/contact detail responses. */
export interface LeadRef {
  id: string;
  title?: string | null;
  companyName?: string | null;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  type: string;
  status: string;
  priority: string;
  dateAdded: string;
  convertedAt?: string | null;
  convertedOpportunityId?: string | null;
}

/** Opportunity (deal spine; physical successor of the legacy Lead row). */
export interface Opportunity {
  id: string;
  branchId?: string;
  source: string | null;
  industry: string | null;
  type: string;
  status: string;
  priority: string;
  estimatedValue: number | null;
  manualCogs?: number | string | null;
  manualTax?: number | string | null;
  manualDiscount?: number | string | null;
  legacyAmount?: number | null;
  financialSummary?: {
    sourceType: "quotation" | "manual";
    sourceLabel: string;
    isQuoteLinked: boolean;
    quotationId?: string;
    quoteNumber?: string;
    revisionNumber?: number;
    amount: string | null;
    expectedRevenue: string | null;
    discount: string | null;
    tax: string | null;
    cogs?: string | null;
    grossProfit?: string | null;
    marginPct?: string | null;
  };
  lastContactDate: string | null;
  nextFollowUp: string | null;
  assignedTo?: string | null;
  ownerId?: string | null;
  owner?: { id: string; name: string; email?: string } | null;
  nextStep?: string | null;
  closeDate?: string | null;
  productsOfInterest?: string[];
  teamMembers?: string[];
  competitorId?: string | null;
  competitor?: EntityRef | null;
  outcomeReason?: string | null;
  outcomeNotes?: string | null;
  outcomePriceGap?: number | string | null;
  outcomeRecordedAt?: string | null;
  outcomeRecordedById?: string | null;
  bidInvitationDate?: string | null;
  bidDeadline?: string | null;
  preBidConferenceAt?: string | null;
  siteVisitDate?: string | null;
  bidBondRequired?: boolean;
  bidBondAmount?: number | string | null;
  bidSubmissionStatus?: string | null;
  semantic?: string;
  probability?: number;
  notes: string | null;
  version?: number;
  dateAdded: string;
  company: (EntityRef & {
    type?: string;
    email?: string | null;
    industry?: string | null;
    status?: string;
    accreditations?: Array<{ id: string; status: string; decisionAt?: string | null }>;
  }) | null;
  contact: { id: string; firstName: string; lastName: string | null; email?: string | null; mobile?: string | null; position?: string | null } | null;
  contactRoles?: OpportunityContactRole[];
  documents?: Document[];
  activities?: Activity[];
  quotations?: Array<{
    id: string;
    quoteNumber: string;
    title: string;
    status: string;
    priority: string;
    dueDate?: string | null;
    currentRevisionNumber: number;
    assignee?: { id: string; name: string } | null;
  }>;
  projects?: Array<{
    id: string;
    projectName: string;
    status: string;
    quotationId?: string | null;
  }>;
  _count?: { activities: number; documents: number };
}

/** True Lead (Inquiry) object. */
export interface Lead {
  id: string;
  companyId?: string | null;
  contactId?: string | null;
  title?: string | null;
  companyName?: string | null;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
  type: string;
  status: string;
  priority: string;
  disqualificationReason?: string | null;
  disqualificationNotes?: string | null;
  notes?: string | null;
  assignedTo?: string | null;
  convertedAt?: string | null;
  convertedCompanyId?: string | null;
  convertedContactId?: string | null;
  convertedOpportunityId?: string | null;
  convertedById?: string | null;
  semantic?: string;
  probability?: number;
  version?: number;
  dateAdded: string;
  company?: (EntityRef & { type?: string; email?: string | null; mobile1?: string | null }) | null;
  contact?: {
    id: string;
    firstName: string;
    lastName: string | null;
    email?: string | null;
    mobile?: string | null;
  } | null;
  activities?: Activity[];
  convertedOpportunity?: { id: string; status: string; type: string; companyId: string | null; contactId: string | null } | null;
}

export interface Competitor {
  id: string;
  name: string;
  brandsCarried?: string | null;
  typicalPricing?: string | null;
  website?: string | null;
  notes?: string | null;
  isActive: boolean;
  version?: number;
  _count?: { opportunities: number };
}

export interface OpportunityContactRole {
  id: string;
  opportunityId: string;
  contactId: string;
  role: string;
  isPrimary: boolean;
  createdAt?: string;
  contact?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    email?: string | null;
    mobile?: string | null;
    position?: string | null;
  };
}

export interface AccountRelationship {
  id: string;
  fromCompanyId: string;
  toCompanyId: string;
  role: string;
  notes?: string | null;
  createdAt?: string;
  fromCompany?: EntityRef;
  toCompany?: EntityRef;
}

export interface Accreditation {
  id: string;
  branchId?: string;
  companyId: string;
  status: string;
  submittedAt: string | null;
  decisionAt: string | null;
  notes: string | null;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
  company?: EntityRef & { type?: string; email?: string | null; industry?: string | null; status?: string };
  activities?: Activity[];
  documents?: Document[];
  _count?: { activities: number; documents: number };
}

export interface Project {
  id: string;
  branchId?: string;
  projectName: string;
  projectLocation: string | null;
  projectType: string | null;
  status: string;
  companyId?: string;
  contactId?: string | null;
  opportunityId?: string | null;
  quotationId?: string | null;
  opportunity?: { id: string; status: string; type: string } | null;
  quotation?: { id: string; quoteNumber: string; title: string; status: string } | null;
  assignedTo?: string | null;
  source?: string | null;
  quotationDate?: string | null;
  startDate: string | null;
  targetCompletion: string | null;
  actualCompletion?: string | null;
  installationStatus: string | null;
  testingStatus: string | null;
  commissioningStatus: string | null;
  remarks: string | null;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
  company: EntityRef & { type?: string; industry?: string; status?: string; email?: string | null };
  contact?: {
    id: string;
    firstName: string;
    lastName: string | null;
    position?: string | null;
    email?: string | null;
    mobile?: string | null;
  } | null;
  activities?: Activity[];
  documents?: Document[];
  summary360?: ProjectSummary360;
  _count?: { activities?: number; documents?: number };
}

export interface Contact {
  id: string;
  firstName: string;
  lastName: string | null;
  position: string | null;
  email: string | null;
  mobile: string | null;
  landline: string | null;
  notes: string | null;
  status: string;
  version?: number;
  company: EntityRef;
}

export interface Activity {
  id: string;
  type: string;
  category?: string;
  status?: string;
  date: string;
  time: string | null;
  performedBy: string | null;
  performedById?: string | null;
  assigneeId?: string | null;
  assignee?: EntityRef | null;
  contactPerson: string | null;
  description: string | null;
  result: string | null;
  nextAction: string | null;
  nextFollowUp: string | null;
  dueDate?: string | null;
  endDate?: string | null;
  allDay?: boolean;
  completedAt?: string | null;
  recurrenceRule?: string | null;
  recurrenceUntil?: string | null;
  recurrenceInterval?: number | null;
  seriesId?: string | null;
  notes?: string | null;
  opportunityId?: string | null;
  leadId?: string | null;
  accreditationId?: string | null;
  opportunity?: { id: string; status: string; companyId?: string | null } | null;
  lead?: { id: string; title?: string | null; companyName?: string | null; status: string } | null;
  accreditation?: { id: string; status: string; companyId?: string | null } | null;
  company: EntityRef | null;
  project: { id: string; projectName: string } | null;
}

export interface ProjectSummary360 {
  milestonesTotal: number;
  milestonesInvoiced: number;
  invoicedTotal: number;
  collectedTotal: number;
  openPoCount: number;
  poTotalAmount?: number | null;
  tasksTotal: number;
  tasksCompleted: number;
  avgTaskProgress: number;
  openTicketCount: number;
}

export interface Document {
  id: string;
  category: string;
  fileName: string;
  fileUrl: string;
  createdAt: string;
  accreditationId?: string | null;
  quotationId?: string | null;
  designRequestId?: string | null;
  invoiceId?: string | null;
  serviceTicketId?: string | null;
}

export interface VendorContact {
  id: string;
  firstName: string;
  lastName?: string;
  position?: string;
  email?: string;
  mobile?: string;
  landline?: string;
  contactPreference?: string;
  notes?: string;
}

export interface VendorMaterial {
  id: string;
  itemName: string;
  category?: string;
  brand?: string;
  model?: string;
  unit?: string;
  unitPrice?: number;
  currency: string;
  priceValidUntil?: string;
  leadTimeDays?: number | null;
  notes?: string;
}

export interface Product {
  id: string;
  name: string;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  unit?: string | null;
  sellPrice?: number | string | null;
  currency: string;
  isActive: boolean;
  priceValidUntil?: string | null;
  leadTimeDays?: number | null;
  notes?: string | null;
  createdAt?: string;
}

export interface Vendor {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  website: string | null;
  email: string | null;
  mobile1: string | null;
  mobile2: string | null;
  landline1: string | null;
  landline2: string | null;
  status: string;
  notes: string | null;
  branch: { id: string; name: string };
  createdAt: string;
  contacts: VendorContact[];
  materials: VendorMaterial[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  branch: { id: string; name: string; slug: string } | null;
  permissionSets?: PermissionSetSummary[];
  createdAt: string;
}

export interface PermissionSetSummary {
  id: string;
  name: string;
}

export interface PermissionSet extends PermissionSetSummary {
  description: string | null;
  isActive: boolean;
  capabilities: string[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  name: string;
  slug: string;
}

export interface DashboardStats {
  totalCompanies: number;
  totalContacts: number;
  totalLeads: number;
  totalOpportunities?: number;
  activeOpportunities?: number;
  totalInquiries?: number;
  activeInquiries?: number;
  newInquiriesThisMonth?: number;
  newInquiriesThisWeek?: number;
  newOpportunitiesThisMonth?: number;
  newOpportunitiesThisWeek?: number;
  totalProjects: number;
  activeLeads: number;
  activeProjects: number;
  upcomingFollowUps: number;
  overdueFollowUps: number;
  followUpsDueToday: number;
  activitiesThisMonth: number;
  activitiesThisWeek: number;
  newLeadsThisMonth: number;
  newLeadsThisWeek: number;
  accreditationsPending: number;
  totalActivities: number;
  totalVendors: number;
  totalAccreditations?: number;
  pipelineTotal: number;
  weightedPipeline?: number;
  pipelineByStatus: { status: string; count: number; value: number; weightedValue?: number; probability?: number }[];
  recentActivities: {
    id: string;
    type: string;
    date: string;
    time: string | null;
    description: string | null;
    nextFollowUp: string | null;
    company: { id: string; name: string } | null;
    project: { id: string; projectName: string } | null;
  }[];
  projectsByStatus: { status: string; count: number }[];
}

export interface ImportPreview {
  filename: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  sheets: {
    name: string;
    headers: string[];
    totalRows: number;
    duplicates: number[];
    errors: { row: number; reason: string }[];
    rows: { rowIndex: number; company?: string; sheetName: string }[];
  }[];
}
