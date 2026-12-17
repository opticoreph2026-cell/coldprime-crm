import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { statusDefinitionUpdateSchema } from "@/lib/validations/status-definition";

async function requireAdmin(request: Request, method: string) {
  try {
    const session = await requireRouteAccess(request, method);
    return { session, error: null };
  } catch (e) {
    const denied = accessErrorResponse(e);
    if (denied) return { session: null, error: denied };
    throw e;
  }
}

// Where each status type's records keep their value (branch-scoped cascade on rename)
const RENAME_TARGETS: Record<string, [string, string]> = {
  company: ["companies", "status"],
  opportunity: ["opportunities", "status"],
  lead: ["leads", "status"],
  project: ["projects", "status"],
  activity: ["activities", "type"],
  industry: ["companies", "industry"],
};

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error: authError } = await requireAdmin(request, "PUT");
  if (authError || !session) return authError ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const branchId = await requireBranchId();
    const { id } = await params;

    const parsed = parseOr400(statusDefinitionUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, isActive, semantic, probability, sortOrder } = parsed.data;
    if (
      name === undefined &&
      isActive === undefined &&
      semantic === undefined &&
      probability === undefined &&
      sortOrder === undefined
    ) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const existing = await prisma.statusDefinition.findUnique({ where: { id } });
    if (!existing || existing.branchId !== branchId) {
      return NextResponse.json({ error: "Status not found" }, { status: 404 });
    }

    if (name !== undefined && name !== existing.name) {
      const clash = await prisma.statusDefinition.findFirst({
        where: {
          branchId,
          type: existing.type,
          name: { equals: name, mode: Prisma.QueryMode.insensitive },
          NOT: { id: existing.id },
        },
      });
      if (clash) {
        return NextResponse.json({ error: `"${clash.name}" already exists in this group` }, { status: 409 });
      }
      const target = RENAME_TARGETS[existing.type];
      if (target) {
        const [table, column] = target;
        await prisma.$executeRawUnsafe(
          `UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2 AND branch_id = $3`,
          name, existing.name, branchId
        );
      }
    }

    const updated = await prisma.statusDefinition.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(isActive !== undefined && { isActive }),
        ...(semantic !== undefined && { semantic }),
        ...(probability !== undefined && { probability }),
        ...(sortOrder !== undefined && { sortOrder }),
      },
    });
    await logAudit({
      userId: session.id,
      branchId,
      action: "UPDATE",
      entity: "status_definition",
      entityId: id,
      details: {
        type: existing.type,
        previousName: existing.name,
        name: updated.name,
        isActive: updated.isActive,
        semantic: updated.semantic,
        probability: updated.probability,
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating status definition:", error);
    return NextResponse.json({ error: "Failed to update status" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error: authError } = await requireAdmin(request, "DELETE");
  if (authError || !session) return authError ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const branchId = await requireBranchId();
    const { id } = await params;

    const existing = await prisma.statusDefinition.findUnique({ where: { id } });
    if (!existing || existing.branchId !== branchId) {
      return NextResponse.json({ error: "Status not found" }, { status: 404 });
    }

    const updated = await prisma.statusDefinition.update({ where: { id }, data: { isActive: false } });
    await logAudit({
      userId: session.id,
      branchId,
      action: "DEACTIVATE",
      entity: "status_definition",
      entityId: id,
      details: { type: existing.type, name: existing.name },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error deactivating status definition:", error);
    return NextResponse.json({ error: "Failed to deactivate status" }, { status: 500 });
  }
}
