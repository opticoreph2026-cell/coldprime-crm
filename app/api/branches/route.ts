import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/branch";

export async function GET() {
  try {
    let session;
    try {
      session = await requireAuth();
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const caller = await prisma.user.findUnique({
      where: { id: session.user.id as string },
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
  } catch (error: unknown) {
    console.error("Error fetching branches:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
