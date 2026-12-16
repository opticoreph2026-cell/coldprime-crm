import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();

    const { searchParams } = new URL(request.url);
    const wantDeleted = searchParams.get("deleted") === "true";
    const status = searchParams.get("status") || "";
    const search = searchParams.get("search") || "";
    const to = searchParams.get("to") || "";

    // "Deleted emails" filter is admin-only (Phase 3).
    if (wantDeleted && !viewer.capabilities.has("emails.manage")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const where: Record<string, unknown> = { ...branchFilter };
    where.deletedAt = wantDeleted ? { not: null } : null;
    if (status) where.status = status;
    if (to) {
      const emails = to.split(",").map((e) => e.trim()).filter(Boolean);
      if (emails.length === 0) return NextResponse.json({ data: [], deletedFilter: wantDeleted });
      where.toEmail = { in: emails };
    } else if (search) {
      where.OR = [
        { toEmail: { contains: search, mode: "insensitive" } },
        { subject: { contains: search, mode: "insensitive" } },
      ];
    }

    const logs = await prisma.emailLog.findMany({
      where,
      include: { template: { select: { name: true, subject: true } }, fromUser: { select: { name: true } } },
      orderBy: { sentAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ data: logs, deletedFilter: wantDeleted });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Unknown error";
    if (msg === "No branch assigned") return NextResponse.json({ error: "No branch assigned" }, { status: 400 });
    console.error("Error fetching logs:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
