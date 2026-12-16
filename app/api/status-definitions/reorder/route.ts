import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { statusReorderSchema } from "@/lib/validations/status-definition";

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchId = await requireBranchId();

    const parsed = parseOr400(statusReorderSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { type, ids } = parsed.data;

    const rows = await prisma.statusDefinition.findMany({
      where: { branchId, type },
      select: { id: true },
    });
    const valid = new Set(rows.map((r) => r.id));
    if (ids.length !== rows.length || ids.some((id) => !valid.has(id))) {
      return NextResponse.json({ error: "Order does not match current statuses" }, { status: 409 });
    }

    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.statusDefinition.update({ where: { id }, data: { sortOrder: index } })
      )
    );
    await logAudit({
      userId: session.id,
      branchId,
      action: "REORDER",
      entity: "status_definition",
      details: { type, count: ids.length },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error reordering status definitions:", error);
    return NextResponse.json({ error: "Failed to reorder statuses" }, { status: 500 });
  }
}
