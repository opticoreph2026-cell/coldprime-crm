import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { companyMergeSchema } from "@/lib/validations/company";
import { logAudit } from "@/lib/audit";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

/**
 * Merge a duplicate account into the primary account. Contacts, projects,
 * opportunities, leads, activities, documents, relationships and child
 * accounts are re-pointed; blank fields on the primary are filled from the
 * duplicate; the duplicate is soft-deleted.
 */
export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(companyMergeSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { primaryId, duplicateId } = parsed.data;

    if (primaryId === duplicateId) {
      return NextResponse.json({ error: "Primary and duplicate must be different accounts" }, { status: 400 });
    }

    const [primary, duplicate] = await Promise.all([
      prisma.company.findFirst({ where: { id: primaryId, ...branchFilter, deletedAt: null } }),
      prisma.company.findFirst({ where: { id: duplicateId, ...branchFilter, deletedAt: null } }),
    ]);
    if (!primary || !duplicate) {
      return NextResponse.json({ error: "One or both accounts were not found" }, { status: 404 });
    }
    if (primary.branchId !== duplicate.branchId) {
      return NextResponse.json({ error: "Accounts must belong to the same branch" }, { status: 400 });
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.contact.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.project.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.opportunity.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.lead.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.quotation.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.activity.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.document.updateMany({ where: { companyId: duplicateId }, data: { companyId: primaryId } });
      await tx.company.updateMany({
        where: { parentCompanyId: duplicateId },
        data: { parentCompanyId: primaryId },
      });

      // Accreditations: keep one active accreditation on primary, migrating documents/activities if both exist.
      const [primaryAccreditation, dupAccreditations] = await Promise.all([
        tx.accreditation.findFirst({ where: { companyId: primaryId, deletedAt: null }, orderBy: { createdAt: "asc" } }),
        tx.accreditation.findMany({ where: { companyId: duplicateId, deletedAt: null }, orderBy: { createdAt: "asc" } }),
      ]);
      for (const acc of dupAccreditations) {
        if (!primaryAccreditation) {
          await tx.accreditation.update({ where: { id: acc.id }, data: { companyId: primaryId } });
        } else {
          await tx.activity.updateMany({ where: { accreditationId: acc.id }, data: { accreditationId: primaryAccreditation.id } });
          await tx.document.updateMany({ where: { accreditationId: acc.id }, data: { accreditationId: primaryAccreditation.id } });
          await tx.accreditation.update({ where: { id: acc.id }, data: { deletedAt: now, version: { increment: 1 } } });
        }
      }

      // Relationships: move unique rows, drop duplicates that already exist.
      const outbound = await tx.accountRelationship.findMany({ where: { fromCompanyId: duplicateId } });
      for (const rel of outbound) {
        if (rel.toCompanyId === primaryId) {
          await tx.accountRelationship.delete({ where: { id: rel.id } });
          continue;
        }
        const exists = await tx.accountRelationship.findUnique({
          where: {
            fromCompanyId_toCompanyId_role: {
              fromCompanyId: primaryId,
              toCompanyId: rel.toCompanyId,
              role: rel.role,
            },
          },
        });
        if (exists) await tx.accountRelationship.delete({ where: { id: rel.id } });
        else await tx.accountRelationship.update({ where: { id: rel.id }, data: { fromCompanyId: primaryId } });
      }
      const inbound = await tx.accountRelationship.findMany({ where: { toCompanyId: duplicateId } });
      for (const rel of inbound) {
        if (rel.fromCompanyId === primaryId) {
          await tx.accountRelationship.delete({ where: { id: rel.id } });
          continue;
        }
        const exists = await tx.accountRelationship.findUnique({
          where: {
            fromCompanyId_toCompanyId_role: {
              fromCompanyId: rel.fromCompanyId,
              toCompanyId: primaryId,
              role: rel.role,
            },
          },
        });
        if (exists) await tx.accountRelationship.delete({ where: { id: rel.id } });
        else await tx.accountRelationship.update({ where: { id: rel.id }, data: { toCompanyId: primaryId } });
      }

      const pick = <T>(current: T | null | undefined, fallback: T | null | undefined): T | null | undefined =>
        current !== null && current !== undefined && current !== "" ? current : fallback;

      await tx.company.update({
        where: { id: primaryId },
        data: {
          registeredName: pick(primary.registeredName, duplicate.registeredName),
          tin: pick(primary.tin, duplicate.tin),
          parentCompanyId: pick(primary.parentCompanyId, duplicate.parentCompanyId),
          barangay: pick(primary.barangay, duplicate.barangay),
          city: pick(primary.city, duplicate.city),
          province: pick(primary.province, duplicate.province),
          address: pick(primary.address, duplicate.address),
          website: pick(primary.website, duplicate.website),
          email: pick(primary.email, duplicate.email),
          mobile1: pick(primary.mobile1, duplicate.mobile1),
          mobile2: pick(primary.mobile2, duplicate.mobile2),
          mobile3: pick(primary.mobile3, duplicate.mobile3),
          landline1: pick(primary.landline1, duplicate.landline1),
          landline2: pick(primary.landline2, duplicate.landline2),
          landline3: pick(primary.landline3, duplicate.landline3),
          notes: pick(primary.notes, duplicate.notes),
          source: pick(primary.source, duplicate.source),
          ...(duplicate.status === "Active" && (primary.status === "Prospect" || primary.status === "Pending")
            ? { status: "Active" }
            : {}),
          version: { increment: 1 },
        },
      });
      await tx.company.update({
        where: { id: duplicateId },
        data: { deletedAt: now, version: { increment: 1 } },
      });
      await tx.auditLog.create({
        data: {
          userId: session.id,
          branchId: primary.branchId,
          action: "MERGE",
          entity: "company",
          entityId: primaryId,
          details: {
            primaryId,
            mergedId: duplicateId,
            companyId: primaryId,
            companyName: primary.name,
            label: primary.name,
            mergedName: duplicate.name,
          },
        },
      });
    });

    const merged = await prisma.company.findUniqueOrThrow({ where: { id: primaryId } });
    await logAudit({
      userId: session.id,
      branchId: primary.branchId,
      action: "UPDATE",
      entity: "company",
      entityId: primaryId,
      details: { companyId: primaryId, companyName: merged.name, label: merged.name, version: merged.version },
    });
    return NextResponse.json({ success: true, company: merged });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error merging companies:", error);
    return NextResponse.json({ error: "Failed to merge accounts" }, { status: 500 });
  }
}
