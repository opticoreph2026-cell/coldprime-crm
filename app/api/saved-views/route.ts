import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { savedViewCreateSchema } from "@/lib/validations/saved-view";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    const session = await requireRouteAccess(request, "GET");

    const { searchParams } = new URL(request.url);
    const listKey = searchParams.get("listKey")?.trim();
    const activeBranchId = session.activeBranchId || session.branchId || null;

    const views = await prisma.savedView.findMany({
      where: {
        ...(listKey ? { listKey } : {}),
        OR: [
          { userId: session.id },
          ...(activeBranchId ? [{ isShared: true, branchId: activeBranchId }] : []),
        ],
      },
      orderBy: [{ createdAt: "asc" }],
    });

    return NextResponse.json({ data: views });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching saved views:", error);
    return NextResponse.json({ error: "Failed to fetch saved views" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");

    const parsed = parseOr400(savedViewCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const body = parsed.data;
    const isAdmin = session.role === "HEAD_ADMIN" || session.role === "BRANCH_ADMIN";
    const branchId = session.activeBranchId || session.branchId || null;

    const created = await prisma.savedView.create({
      data: {
        userId: session.id as string,
        branchId,
        listKey: body.listKey,
        name: body.name,
        filters: body.filters,
        sortBy: body.sortBy ?? null,
        sortDir: body.sortDir,
        visibleColumns: body.visibleColumns,
        viewMode: body.viewMode,
        isShared: isAdmin ? body.isShared : false,
      },
    });

    if (branchId) {
      await logAudit({
        userId: session.id as string,
        branchId,
        action: "CREATE",
        entity: "saved_view",
        entityId: created.id,
        details: { listKey: created.listKey, name: created.name, isShared: created.isShared },
      });
    }

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating saved view:", error);
    return NextResponse.json({ error: "Failed to create saved view" }, { status: 500 });
  }
}
