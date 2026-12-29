import type { Prisma } from "@/lib/prisma/client/client";
import type { LeadConvertInput } from "@/lib/validations/lead";
import { selectDefaultStatusName } from "@/lib/status";
import {
  findCompanyDuplicates,
  leadCompanyMatchInput,
  splitContactName,
  phoneVariants,
  type CompanyDuplicateMatch,
} from "@/lib/duplicates";

export class LeadConversionError extends Error {
  readonly status: number;
  readonly code: string;
  readonly duplicates?: CompanyDuplicateMatch[];

  constructor(
    message: string,
    status = 400,
    code = "CONVERSION_ERROR",
    duplicates?: CompanyDuplicateMatch[]
  ) {
    super(message);
    this.name = "LeadConversionError";
    this.status = status;
    this.code = code;
    this.duplicates = duplicates;
  }
}

/** Steps after which an optional hook runs (used to prove transaction rollback). */
export type ConvertStep = "company" | "contact" | "opportunity" | "lead" | "outbox";

export interface ConvertLeadParams {
  leadId: string;
  branchId: string;
  userId: string;
  input: LeadConvertInput;
  now?: Date;
  /** Test-only hook invoked after each step inside the transaction. */
  onStep?: (step: ConvertStep) => void | Promise<void>;
}

export interface ConvertLeadResult {
  leadId: string;
  company: { id: string; name: string; created: boolean };
  contact: { id: string; firstName: string; lastName: string | null; created: boolean } | null;
  opportunity: { id: string; status: string; type: string };
}

function toNullableNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asAuditJson(details: Record<string, unknown>): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue;
}

async function auditTx(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    branchId: string;
    action: string;
    entity: string;
    entityId?: string;
    details: Record<string, unknown>;
  }
) {
  await tx.auditLog.create({
    data: {
      userId: params.userId,
      branchId: params.branchId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId ?? null,
      details: asAuditJson(params.details),
    },
  });
}

/**
 * Convert a Lead (Inquiry) into Account + Contact + Opportunity inside the
 * caller's transaction. Every write happens through `tx` so a failure at any
 * step rolls back the whole conversion.
 */
export async function convertLeadInTransaction(
  tx: Prisma.TransactionClient,
  params: ConvertLeadParams
): Promise<ConvertLeadResult> {
  const { leadId, branchId, userId, input } = params;
  const now = params.now ?? new Date();

  const lead = await tx.lead.findFirst({
    where: { id: leadId, branchId, deletedAt: null },
  });
  if (!lead) {
    throw new LeadConversionError("Lead not found", 404, "NOT_FOUND");
  }
  if (lead.convertedAt || lead.convertedOpportunityId) {
    throw new LeadConversionError("Lead has already been converted", 409, "ALREADY_CONVERTED");
  }

  const companyNameInput =
    input.companyName?.trim() ||
    lead.companyName?.trim() ||
    input.contactName?.trim() ||
    lead.contactName?.trim() ||
    input.title?.trim() ||
    lead.title?.trim() ||
    "Unnamed Account";
  const emailInput = input.email?.trim() || lead.email?.trim() || null;
  const phoneInput = input.phone?.trim() || lead.phone?.trim() || null;

  // ---- 1. Account --------------------------------------------------------
  let company: { id: string; name: string };
  let companyCreated = false;

  const existingCompanyId = input.companyId || lead.companyId || null;
  if (existingCompanyId) {
    const existing = await tx.company.findFirst({
      where: { id: existingCompanyId, branchId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new LeadConversionError("Selected account was not found in your branch", 400, "INVALID_COMPANY");
    }
    company = existing;
  } else {
    if (!input.confirmDuplicate) {
      const duplicates = await findCompanyDuplicates(
        branchId,
        leadCompanyMatchInput({
          companyName: companyNameInput,
          email: emailInput,
          phone: phoneInput,
          title: input.title || lead.title,
        }),
        {
          client: tx as unknown as {
            company: { findMany(args: Record<string, unknown>): Promise<unknown[]> };
          },
        }
      );
      if (duplicates.length > 0) {
        throw new LeadConversionError(
          "Possible duplicate account found. Link an existing account or confirm creating a new one.",
          409,
          "DUPLICATE_ACCOUNT",
          duplicates
        );
      }
    }
    const companyDefs = await tx.statusDefinition.findMany({
      where: { branchId, type: "company", isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, semantic: true, probability: true, sortOrder: true },
    });
    const prospectStatus =
      companyDefs.find((d) => d.name === "Prospect")?.name ??
      "Prospect";

    const created = await tx.company.create({
      data: {
        branchId,
        name: companyNameInput,
        email: emailInput,
        mobile1: phoneInput,
        source: lead.source,
        status: prospectStatus,
      },
      select: { id: true, name: true },
    });
    company = created;
    companyCreated = true;
    await auditTx(tx, {
      userId,
      branchId,
      action: "CREATE",
      entity: "company",
      entityId: created.id,
      details: { companyId: created.id, companyName: created.name, label: created.name, sourceLeadId: lead.id },
    });
  }
  await params.onStep?.("company");

  // ---- 2. Contact --------------------------------------------------------
  let contact: { id: string; firstName: string; lastName: string | null } | null = null;
  let contactCreated = false;

  const existingContactId = input.contactId || lead.contactId || null;
  if (existingContactId) {
    const existing = await tx.contact.findFirst({
      where: { id: existingContactId, branchId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, companyId: true },
    });
    if (!existing) {
      throw new LeadConversionError("Selected contact was not found in your branch", 400, "INVALID_CONTACT");
    }
    if (existing.companyId !== company.id) {
      throw new LeadConversionError(
        "Selected contact does not belong to the selected account",
        400,
        "CONTACT_COMPANY_MISMATCH"
      );
    }
    contact = { id: existing.id, firstName: existing.firstName, lastName: existing.lastName };
  } else {
    const contactName = input.contactName?.trim() || lead.contactName?.trim() || "";
    const contactEmail = emailInput;
    const contactPhone = phoneInput;
    if (contactName || contactEmail || contactPhone) {
      if (contactEmail || contactPhone) {
        const or: Record<string, unknown>[] = [];
        if (contactEmail) or.push({ email: { equals: contactEmail, mode: "insensitive" } });
        if (contactPhone) {
          for (const variant of phoneVariants(contactPhone)) {
            or.push({ mobile: variant }, { landline: variant });
          }
        }
        if (or.length > 0) {
          const duplicateContact = await tx.contact.findFirst({
            where: { branchId, companyId: company.id, deletedAt: null, OR: or },
            select: { id: true, firstName: true, lastName: true },
          });
          if (duplicateContact) {
            contact = duplicateContact;
          }
        }
      }
      if (!contact) {
        const nameParts = splitContactName(contactName || (contactEmail ? contactEmail.split("@")[0] : "Unknown"));
        const created = await tx.contact.create({
          data: {
            branchId,
            companyId: company.id,
            firstName: nameParts.firstName,
            lastName: nameParts.lastName,
            email: contactEmail,
            mobile: contactPhone,
          },
          select: { id: true, firstName: true, lastName: true },
        });
        contact = created;
        contactCreated = true;
        await auditTx(tx, {
          userId,
          branchId,
          action: "CREATE",
          entity: "contact",
          entityId: created.id,
          details: {
            companyId: company.id,
            companyName: company.name,
            label: `${created.firstName}${created.lastName ? " " + created.lastName : ""}`,
            sourceLeadId: lead.id,
          },
        });
      }
    }
  }
  await params.onStep?.("contact");

  // ---- 3. Opportunity ----------------------------------------------------
  const oppInput = input.opportunity ?? {};
  let opportunityStatus: string | undefined;
  if (oppInput.status) {
    const statusRow = await tx.statusDefinition.findFirst({
      where: { branchId, type: "opportunity", name: oppInput.status, isActive: true },
      select: { name: true },
    });
    if (!statusRow) {
      throw new LeadConversionError(`Invalid opportunity status: ${oppInput.status}`, 400, "INVALID_STATUS");
    }
    opportunityStatus = statusRow.name;
  } else {
    const oppStatusDefs = await tx.statusDefinition.findMany({
      where: { branchId, type: "opportunity", isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, semantic: true, probability: true, sortOrder: true },
    });
    opportunityStatus = selectDefaultStatusName(oppStatusDefs);
  }

  const estimatedValue = toNullableNumber(oppInput.estimatedValue);
  const legacyRaw = toNullableNumber(oppInput.legacyAmount);
  const legacyAmount = legacyRaw ?? estimatedValue;

  const opportunityData: Prisma.OpportunityUncheckedCreateInput = {
    branchId,
    companyId: company.id,
    contactId: contact?.id ?? null,
    type: oppInput.type ?? lead.type,
    ...(opportunityStatus ? { status: opportunityStatus } : {}),
    priority: oppInput.priority ?? lead.priority,
    source: oppInput.source?.trim() || lead.source || null,
    estimatedValue: estimatedValue ?? legacyAmount,
    legacyAmount,
    ownerId: oppInput.ownerId || userId,
    assignedTo: oppInput.assignedTo?.trim() || lead.assignedTo || null,
    nextStep: oppInput.nextStep?.trim() || null,
    closeDate: oppInput.closeDate ? new Date(oppInput.closeDate) : null,
    nextFollowUp: oppInput.nextFollowUp ? new Date(oppInput.nextFollowUp) : null,
    notes: oppInput.notes?.trim() || lead.notes || null,
  };

  const opportunity = await tx.opportunity.create({
    data: opportunityData,
    select: { id: true, status: true, type: true },
  });

  await auditTx(tx, {
    userId,
    branchId,
    action: "CREATE",
    entity: "opportunity",
    entityId: opportunity.id,
    details: {
      companyId: company.id,
      companyName: company.name,
      label: company.name,
      sourceLeadId: lead.id,
      legacyAmount: legacyAmount ?? null,
    },
  });
  await params.onStep?.("opportunity");

  // ---- 4. Update Lead + move its activity provenance ---------------------
  const convertedStatus = await tx.statusDefinition.findFirst({
    where: { branchId, type: "lead", semantic: "converted", isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true },
  });
  const nextLeadStatus = convertedStatus?.name || lead.status;

  await tx.lead.update({
    where: { id: lead.id },
    data: {
      convertedAt: now,
      convertedCompanyId: company.id,
      convertedContactId: contact?.id ?? null,
      convertedOpportunityId: opportunity.id,
      convertedById: userId,
      status: nextLeadStatus,
      version: { increment: 1 },
    },
  });

  await tx.activity.updateMany({
    where: { leadId: lead.id, branchId },
    data: {
      opportunityId: opportunity.id,
      companyId: company.id,
      ...(contact ? { contactId: contact.id } : {}),
    },
  });

  await auditTx(tx, {
    userId,
    branchId,
    action: "CONVERT",
    entity: "lead",
    entityId: lead.id,
    details: {
      opportunityId: opportunity.id,
      companyId: company.id,
      contactId: contact?.id ?? null,
      companyName: company.name,
      label: input.title?.trim() || lead.title || lead.companyName || lead.contactName || "Lead",
    },
  });
  if (nextLeadStatus !== lead.status) {
    await auditTx(tx, {
      userId,
      branchId,
      action: "STATUS_CHANGE",
      entity: "lead",
      entityId: lead.id,
      details: {
        statusType: "lead",
        from: lead.status,
        to: nextLeadStatus,
        label: lead.title || lead.companyName || lead.contactName || "Lead",
        companyName: company.name,
      },
    });
  }
  await params.onStep?.("lead");

  await tx.eventOutbox.create({
    data: {
      branchId,
      eventType: "lead.converted",
      payload: asAuditJson({
        leadId: lead.id,
        opportunityId: opportunity.id,
        companyId: company.id,
        contactId: contact?.id ?? null,
      }),
      dedupeKey: `lead:${lead.id}:converted`,
      status: "pending",
    },
  });
  await params.onStep?.("outbox");

  return {
    leadId: lead.id,
    company: { id: company.id, name: company.name, created: companyCreated },
    contact: contact ? { ...contact, created: contactCreated } : null,
    opportunity: { id: opportunity.id, status: opportunity.status, type: opportunity.type },
  };
}
