import { NextResponse } from "next/server";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { parseOr400, readJson } from "@/lib/validations";
import { branchSwitchSchema } from "@/lib/validations/user";

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");

    const parsed = parseOr400(branchSwitchSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const branchId = parsed.data.branchId || null;

    if (branchId) {
      const branch = await prisma.branch.findUnique({ where: { id: branchId } });
      if (!branch) {
        return NextResponse.json({ error: "Branch not found" }, { status: 404 });
      }
    }

    const updated = await prisma.user.update({
      where: { id: session.id },
      data: { activeBranchId: branchId || null },
      select: { branchId: true },
    });

    const auditBranchId = branchId || updated.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.id,
        branchId: auditBranchId,
        action: "SWITCH_BRANCH",
        entity: "user",
        entityId: session.id,
        details: { activeBranchId: branchId },
      });
    }

    return NextResponse.json({
      success: true,
      activeBranchId: branchId || null,
      message: branchId ? "Branch switched" : "Showing all branches",
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error switching branch:", error);
    return NextResponse.json({ error: "Failed to switch branch" }, { status: 500 });
  }
}
