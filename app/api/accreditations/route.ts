import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma, AccreditationStatus } from "@/lib/prisma/client/client";
import { getBranchFilter, resolveBranchForParents } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { isAccreditationStatus } from "@/lib/enums";
import { parseOr400, readJson } from "@/lib/validations";
import { accreditationCreateSchema } from "@/lib/validations/accreditation";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { notifyRecordUpdate } from "@/lib/notifications";
import { onAccreditationUpdated } from "@/lib/sales-automation";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const companyId = searchParams.get("companyId") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") || "50") || 50));
    const offset = (page - 1) * limit;

    const where: Prisma.AccreditationWhereInput = {
      ...branchFilter,
      deletedAt: null,
      ...(status && isAccreditationStatus(status) && {
        status: status as AccreditationStatus,
      }),
      ...(companyId && { companyId }),
    };

    if (search) {
      where.OR = [
        { company: { name: { contains: search, mode: Prisma.QueryMode.insensitive } } },
        { company: { registeredName: { contains: search, mode: Prisma.QueryMode.insensitive } } },
        { notes: { contains: search, mode: Prisma.QueryMode.insensitive } },
      ];
    }

    const [accreditations, total] = await Promise.all([
      prisma.accreditation.findMany({
        where,
        include: {
          company: {
            select: { id: true, name: true, type: true, industry: true, status: true, email: true },
          },
          _count: { select: { activities: true, documents: true } },
        },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        skip: offset,
        take: limit,
      }),
      prisma.accreditation.count({ where }),
    ]);

    return NextResponse.json({
      data: accreditations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching accreditations:", error);
    return NextResponse.json({ error: "Failed to fetch accreditations" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(accreditationCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const company = await prisma.company.findFirst({
      where: { id: body.companyId, deletedAt: null },
      select: { id: true, name: true, branchId: true },
    });
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const branchId = await resolveBranchForParents(session, [company.branchId]);

    const existingAccreditation = await prisma.accreditation.findFirst({
      where: { branchId, companyId: company.id, deletedAt: null },
      select: { id: true, status: true },
    });
    if (existingAccreditation) {
      return NextResponse.json(
        {
          error: `An accreditation record already exists for ${company.name} (${existingAccreditation.status}).`,
          code: "DUPLICATE_ACCREDITATION",
          existingId: existingAccreditation.id,
        },
        { status: 409 }
      );
    }

    const status = body.status || "NOT_STARTED";
    if (!isAccreditationStatus(status)) {
      return NextResponse.json({ error: `Invalid accreditation status: ${status}` }, { status: 400 });
    }
    const now = new Date();
    const submittedAt = body.submittedAt
      ? new Date(body.submittedAt)
      : status === "DOCUMENTS_SUBMITTED" || status === "UNDER_REVIEW"
        ? now
        : null;
    const decisionAt = body.decisionAt
      ? new Date(body.decisionAt)
      : status === "ACCREDITED" || status === "REJECTED"
        ? now
        : null;

    const txResult = await prisma.$transaction(async (tx) => {
      const created = await tx.accreditation.create({
        data: {
          branchId,
          companyId: company.id,
          status,
          submittedAt,
          decisionAt,
          notes: body.notes?.trim() || null,
        },
        include: {
          company: { select: { id: true, name: true, type: true, industry: true, status: true } },
        },
      });

      const auto =
        status === "ACCREDITED"
          ? await onAccreditationUpdated({
              tx,
              branchId,
              actorId: session.id,
              actorName: session.name,
              companyId: company.id,
              companyName: company.name,
              newStatus: status,
              previousStatus: "NOT_STARTED",
            })
          : { companyPromoted: false, notifyQueue: [] };

      return {
        accreditation: created,
        companyPromoted: auto.companyPromoted,
        notifyQueue: auto.notifyQueue,
      };
    });

    const { accreditation, companyPromoted, notifyQueue } = txResult;

    for (const notice of notifyQueue) {
      await notifyRecordUpdate({
        branchId,
        actorId: session.id,
        actorName: session.name,
        ...notice,
      });
    }

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "accreditation",
      entityId: accreditation.id,
      details: {
        companyId: company.id,
        companyName: company.name,
        status,
        label: `Accreditation — ${company.name}`,
      },
    });

    if (status !== "NOT_STARTED") {
      await logAudit({
        userId: session.id,
        branchId,
        action: "STATUS_CHANGE",
        entity: "accreditation",
        entityId: accreditation.id,
        details: {
          from: "NOT_STARTED",
          to: status,
          companyId: company.id,
          companyName: company.name,
          label: `Accreditation — ${company.name}`,
        },
      });
    }

    return NextResponse.json({ ...accreditation, companyPromoted }, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating accreditation:", error);
    return NextResponse.json({ error: "Failed to create accreditation" }, { status: 500 });
  }
}
