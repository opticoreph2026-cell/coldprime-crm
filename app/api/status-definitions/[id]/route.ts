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
// Tuple: [table, column, hasSoftDelete]
const RENAME_TARGETS: Record<string, [string, string, boolean]> = {
  company: ["companies", "status", true],
  opportunity: ["opportunities", "status", true],
  lead: ["leads", "status", true],
  project: ["projects", "status", true],
  activity: ["activities", "type", false],
  industry: ["companies", "industry", true],
};

const REQUIRED_SEMANTICS_BY_TYPE: Record<string, readonly string[]> = {
  opportunity: ["open", "won", "lost"],
  lead: ["open", "converted", "disqualified"],
};

async function guardStatusChange(
  existing: { id: string; branchId: string; type: string; semantic: string | null; isActive: boolean },
  nextIsActive: boolean | undefined,
  nextSemantic: string | null | undefined
): Promise<string | null> {
  const effectiveActive = nextIsActive ?? existing.isActive;
  const effectiveSemantic = nextSemantic === undefined ? existing.semantic : nextSemantic;

  // Check if deactivating removes the last active status in this group
  if (existing.isActive && !effectiveActive) {
    const remainingActive = await prisma.statusDefinition.count({
      where: {
        branchId: existing.branchId,
        type: existing.type,
        isActive: true,
        NOT: { id: existing.id },
      },
    });
    if (remainingActive === 0) {
      return `At least one active status must remain in "${existing.type}".`;
    }
  }

  // Check if deactivating or changing semantic removes a required lifecycle stage
  const required = REQUIRED_SEMANTICS_BY_TYPE[existing.type];
  if (
    required &&
    existing.isActive &&
    existing.semantic &&
    required.includes(existing.semantic) &&
    (!effectiveActive || effectiveSemantic !== existing.semantic)
  ) {
    const remainingWithSemantic = await prisma.statusDefinition.count({
      where: {
        branchId: existing.branchId,
        type: existing.type,
        semantic: existing.semantic,
        isActive: true,
        NOT: { id: existing.id },
      },
    });
    if (remainingWithSemantic === 0) {
      return `At least one active "${existing.semantic}" stage is required for ${existing.type} automation and closing flows.`;
    }
  }

  return null;
}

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

    const guardError = await guardStatusChange(existing, isActive, semantic);
    if (guardError) {
      return NextResponse.json({ error: guardError, code: "REQUIRED_STAGE" }, { status: 409 });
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
        const [table, column, hasSoftDelete] = target;
        const softDeleteSql = hasSoftDelete ? " AND deleted_at IS NULL" : "";
        await prisma.$executeRawUnsafe(
          `UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2 AND branch_id = $3${softDeleteSql}`,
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

    const guardError = await guardStatusChange(existing, false, existing.semantic);
    if (guardError) {
      return NextResponse.json({ error: guardError, code: "REQUIRED_STAGE" }, { status: 409 });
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
