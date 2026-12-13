import { NextResponse } from "next/server";
import { requireRole } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { parseOr400, readJson } from "@/lib/validations";
import { branchSwitchSchema } from "@/lib/validations/user";

export async function POST(request: Request) {
  try {
    let session;
    try {
      session = await requireRole(["HEAD_ADMIN"]);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      if (msg === "Forbidden") {
        return NextResponse.json({ error: "Only Head Admin can switch branches" }, { status: 403 });
      }
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
      where: { id: session.user.id as string },
      data: { activeBranchId: branchId || null },
      select: { branchId: true },
    });

    const auditBranchId = branchId || updated.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.user.id as string,
        branchId: auditBranchId,
        action: "SWITCH_BRANCH",
        entity: "user",
        entityId: session.user.id as string,
        details: { activeBranchId: branchId },
      });
    }

    return NextResponse.json({
      success: true,
      activeBranchId: branchId || null,
      message: branchId ? "Branch switched" : "Showing all branches",
    });
  } catch (error) {
    console.error("Error switching branch:", error);
    return NextResponse.json({ error: "Failed to switch branch" }, { status: 500 });
  }
}
