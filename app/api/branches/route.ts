import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    const session = await requireRouteAccess(request, "GET");

    const caller = await prisma.user.findUnique({
      where: { id: session.id as string },
      select: { role: true, branchId: true },
    });
    if (!caller) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const branches = await prisma.branch.findMany({
      where: {
        isActive: true,
        ...(caller.role === "HEAD_ADMIN" ? {} : { id: caller.branchId ?? "" }),
      },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ data: branches });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching branches:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
