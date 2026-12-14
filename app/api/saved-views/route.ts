import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { savedViewCreateSchema } from "@/lib/validations/saved-view";

export async function GET(request: Request) {
  try {
    let session;
    try {
      session = await requireAuth();
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const listKey = searchParams.get("listKey")?.trim();
    const activeBranchId = session.user.activeBranchId || session.user.branchId || null;

    const views = await prisma.savedView.findMany({
      where: {
        ...(listKey ? { listKey } : {}),
        OR: [
          { userId: session.user.id },
          ...(activeBranchId ? [{ isShared: true, branchId: activeBranchId }] : []),
        ],
      },
      orderBy: [{ createdAt: "asc" }],
    });

    return NextResponse.json({ data: views });
  } catch (error) {
    console.error("Error fetching saved views:", error);
    return NextResponse.json({ error: "Failed to fetch saved views" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    let session;
    try {
      session = await requireAuth();
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = parseOr400(savedViewCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const body = parsed.data;
    const isAdmin = session.user.role === "HEAD_ADMIN" || session.user.role === "BRANCH_ADMIN";
    const branchId = session.user.activeBranchId || session.user.branchId || null;

    const created = await prisma.savedView.create({
      data: {
        userId: session.user.id as string,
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
        userId: session.user.id as string,
        branchId,
        action: "CREATE",
        entity: "saved_view",
        entityId: created.id,
        details: { listKey: created.listKey, name: created.name, isShared: created.isShared },
      });
    }

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Error creating saved view:", error);
    return NextResponse.json({ error: "Failed to create saved view" }, { status: 500 });
  }
}
