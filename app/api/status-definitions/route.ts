import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { statusDefinitionCreateSchema } from "@/lib/validations/status-definition";

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    let branchId: string;
    try {
      branchId = await requireBranchId();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.startsWith("No branch assigned")) {
        return NextResponse.json({ error: message }, { status: 409 });
      }
      throw error;
    }

    const url = new URL(request.url);
    const type = url.searchParams.get("type") || undefined;
    const includeInactive = url.searchParams.get("all") === "1";
    const statuses = await prisma.statusDefinition.findMany({
      where: { branchId, ...(includeInactive ? {} : { isActive: true }), ...(type && { type }) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    return NextResponse.json(statuses);
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching status definitions:", error);
    return NextResponse.json(
      { error: "Failed to fetch status definitions" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();

    const parsed = parseOr400(statusDefinitionCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, type, semantic, probability, sortOrder } = parsed.data;

    // Exact names reactivate the existing row (preserving id/sortOrder);
    // case-only variants are duplicates and must not be created.
    const existing = await prisma.statusDefinition.findFirst({
      where: { branchId, type, name: { equals: name, mode: Prisma.QueryMode.insensitive } },
    });
    if (existing && existing.name !== name) {
      return NextResponse.json(
        { error: `"${existing.name}" already exists in this group` },
        { status: 409 }
      );
    }

    const maxSort = await prisma.statusDefinition.aggregate({
      where: { branchId, type },
      _max: { sortOrder: true },
    });
    const nextSortOrder = (maxSort._max.sortOrder ?? 0) + 10;

    const status = existing
      ? await prisma.statusDefinition.update({
          where: { id: existing.id },
          data: {
            isActive: true,
            ...(semantic !== undefined && { semantic }),
            ...(probability !== undefined && { probability }),
            ...(sortOrder !== undefined && { sortOrder }),
          },
        })
      : await prisma.statusDefinition.create({
          data: {
            branchId,
            name,
            type,
            isActive: true,
            sortOrder: sortOrder ?? nextSortOrder,
            ...(semantic !== undefined && { semantic }),
            ...(probability !== undefined && { probability }),
          },
        });

    await logAudit({
      userId: session.id,
      branchId,
      action: "CREATE",
      entity: "status_definition",
      entityId: status.id,
      details: {
        name: status.name,
        type: status.type,
        semantic: status.semantic,
        probability: status.probability,
      },
    });

    return NextResponse.json(status, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating status definition:", error);
    return NextResponse.json(
      { error: "Failed to create status definition" },
      { status: 500 }
    );
  }
}
