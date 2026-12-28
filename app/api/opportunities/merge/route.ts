import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { parseOr400, readJson } from "@/lib/validations";
import { opportunityMergeSchema } from "@/lib/validations/opportunity";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchFilter = await getBranchFilter();

    const parsed = parseOr400(opportunityMergeSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { primaryId, duplicateId } = parsed.data;

    if (primaryId === duplicateId) {
      return NextResponse.json({ error: "Primary and duplicate must be different records" }, { status: 400 });
    }

    const [primary, duplicate] = await Promise.all([
      prisma.opportunity.findFirst({
        where: { id: primaryId, ...branchFilter, deletedAt: null },
        include: { company: { select: { name: true } } },
      }),
      prisma.opportunity.findFirst({
        where: { id: duplicateId, ...branchFilter, deletedAt: null },
        include: { company: { select: { name: true } } },
      }),
    ]);
    if (!primary || !duplicate) {
      return NextResponse.json({ error: "One or both opportunities were not found" }, { status: 404 });
    }
    if (primary.branchId !== duplicate.branchId) {
      return NextResponse.json({ error: "Opportunities must belong to the same branch" }, { status: 400 });
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      // Move documents, activities, quotations, and projects to the surviving record.
      await tx.document.updateMany({
        where: { opportunityId: duplicateId },
        data: { opportunityId: primaryId },
      });
      await tx.activity.updateMany({
        where: { opportunityId: duplicateId },
        data: { opportunityId: primaryId },
      });
      await tx.quotation.updateMany({
        where: { opportunityId: duplicateId },
        data: { opportunityId: primaryId },
      });
      await tx.project.updateMany({
        where: { opportunityId: duplicateId },
        data: { opportunityId: primaryId },
      });

      // Move contact roles without violating the unique (opp, contact, role) key.
      const roles = await tx.opportunityContactRole.findMany({ where: { opportunityId: duplicateId } });
      for (const role of roles) {
        const exists = await tx.opportunityContactRole.findUnique({
          where: {
            opportunityId_contactId_role: {
              opportunityId: primaryId,
              contactId: role.contactId,
              role: role.role,
            },
          },
        });
        if (exists) {
          if (role.isPrimary && !exists.isPrimary) {
            await tx.opportunityContactRole.update({ where: { id: exists.id }, data: { isPrimary: true } });
          }
          await tx.opportunityContactRole.delete({ where: { id: role.id } });
        } else {
          await tx.opportunityContactRole.update({
            where: { id: role.id },
            data: { opportunityId: primaryId },
          });
        }
      }

      // Fill gaps on the primary from the duplicate without overwriting data.
      const primaryData = {
        ...(primary.companyId ? {} : { companyId: duplicate.companyId }),
        ...(primary.contactId ? {} : { contactId: duplicate.contactId }),
        ...(primary.ownerId ? {} : { ownerId: duplicate.ownerId }),
        ...(primary.assignedTo ? {} : { assignedTo: duplicate.assignedTo }),
        ...(primary.competitorId ? {} : { competitorId: duplicate.competitorId }),
        ...(primary.estimatedValue !== null ? {} : { estimatedValue: duplicate.estimatedValue }),
        ...(primary.legacyAmount !== null ? {} : { legacyAmount: duplicate.legacyAmount }),
        ...(primary.nextStep ? {} : { nextStep: duplicate.nextStep }),
        ...(primary.closeDate ? {} : { closeDate: duplicate.closeDate }),
        ...(primary.nextFollowUp ? {} : { nextFollowUp: duplicate.nextFollowUp }),
        ...(primary.notes ? {} : { notes: duplicate.notes }),
        ...(primary.outcomeReason ? {} : { outcomeReason: duplicate.outcomeReason }),
        ...(primary.outcomeNotes ? {} : { outcomeNotes: duplicate.outcomeNotes }),
        ...(primary.outcomePriceGap !== null ? {} : { outcomePriceGap: duplicate.outcomePriceGap }),
        ...(primary.outcomeRecordedAt ? {} : { outcomeRecordedAt: duplicate.outcomeRecordedAt }),
        ...(primary.outcomeRecordedById ? {} : { outcomeRecordedById: duplicate.outcomeRecordedById }),
        productsOfInterest: [...new Set([...primary.productsOfInterest, ...duplicate.productsOfInterest])],
        teamMembers: [...new Set([...primary.teamMembers, ...duplicate.teamMembers])],
        version: { increment: 1 },
      };

      await tx.opportunity.update({
        where: { id: primaryId },
        data: primaryData,
      });
      await tx.opportunity.update({
        where: { id: duplicateId },
        data: { deletedAt: now, version: { increment: 1 } },
      });
      await tx.auditLog.create({
        data: {
          userId: session.id,
          branchId: primary.branchId,
          action: "MERGE",
          entity: "opportunity",
          entityId: primaryId,
          details: {
            primaryId,
            mergedId: duplicateId,
            companyId: primary.companyId,
            companyName: primary.company?.name || duplicate.company?.name || null,
            label: primary.company?.name || duplicate.company?.name || "Opportunity",
            moved: { documents: true, activities: true, contactRoles: roles.length },
          },
        },
      });
    });

    const merged = await prisma.opportunity.findUniqueOrThrow({ where: { id: primaryId } });
    return NextResponse.json({ success: true, opportunity: merged });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error merging opportunities:", error);
    return NextResponse.json({ error: "Failed to merge opportunities" }, { status: 500 });
  }
}
