import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireBranchId, requireRole } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { statusDefinitionCreateSchema } from "@/lib/validations/status-definition";

export async function GET(request: Request) {
  try {
    let branchId: string;
    try {
      await requireAuth();
      branchId = await requireBranchId();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.startsWith("No branch assigned")) {
        return NextResponse.json({ error: message }, { status: 409 });
      }
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    console.error("Error fetching status definitions:", error);
    return NextResponse.json(
      { error: "Failed to fetch status definitions" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    let session;
    try { session = await requireRole(["HEAD_ADMIN", "BRANCH_ADMIN"]); } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg === "Forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const branchId = await requireBranchId();

    const parsed = parseOr400(statusDefinitionCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, type } = parsed.data;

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

    const status = existing
      ? await prisma.statusDefinition.update({
          where: { id: existing.id },
          data: { isActive: true },
        })
      : await prisma.statusDefinition.create({
          data: { branchId, name, type, isActive: true },
        });

    await logAudit({
      userId: session.user.id as string,
      branchId,
      action: "CREATE",
      entity: "status_definition",
      entityId: status.id,
      details: { name: status.name, type: status.type },
    });

    return NextResponse.json(status, { status: 201 });
  } catch (error) {
    console.error("Error creating status definition:", error);
    return NextResponse.json(
      { error: "Failed to create status definition" },
      { status: 500 }
    );
  }
}
