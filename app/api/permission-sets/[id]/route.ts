import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { permissionSetUpdateSchema } from "@/lib/validations/permission-set";
import { sanitizeCapabilities } from "@/lib/access";

function serialize(set: {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  capabilities: { capability: string }[];
  _count?: { users: number };
}) {
  return {
    id: set.id,
    name: set.name,
    description: set.description,
    isActive: set.isActive,
    capabilities: sanitizeCapabilities(set.capabilities.map((entry) => entry.capability)),
    userCount: set._count?.users ?? 0,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const { id } = await params;

    const set = await prisma.permissionSet.findUnique({
      where: { id },
      include: {
        capabilities: { select: { capability: true } },
        _count: { select: { users: true } },
      },
    });
    if (!set) return NextResponse.json({ error: "Permission set not found" }, { status: 404 });

    return NextResponse.json(serialize(set));
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching permission set:", error);
    return NextResponse.json({ error: "Failed to fetch permission set" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "PUT");
    const { id } = await params;

    const existing = await prisma.permissionSet.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Permission set not found" }, { status: 404 });

    const parsed = parseOr400(permissionSetUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, description, isActive, capabilities } = parsed.data;

    if (name && name !== existing.name) {
      const duplicate = await prisma.permissionSet.findUnique({ where: { name } });
      if (duplicate) {
        return NextResponse.json({ error: "A permission set with this name already exists" }, { status: 409 });
      }
    }

    const set = await prisma.permissionSet.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description: description || null }),
        ...(isActive !== undefined && { isActive }),
        ...(capabilities !== undefined && {
          capabilities: {
            deleteMany: {},
            create: sanitizeCapabilities(capabilities).map((capability) => ({ capability })),
          },
        }),
      },
      include: {
        capabilities: { select: { capability: true } },
        _count: { select: { users: true } },
      },
    });

    const auditBranchId = viewer.branchId || viewer.activeBranchId;
    if (auditBranchId) {
      await logAudit({
        userId: viewer.id,
        branchId: auditBranchId,
        action: "UPDATE",
        entity: "permission_set",
        entityId: id,
        details: {
          name: set.name,
          isActive: set.isActive,
          capabilities: sanitizeCapabilities(set.capabilities.map((entry) => entry.capability)),
        },
      });
    }

    return NextResponse.json(serialize(set));
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating permission set:", error);
    return NextResponse.json({ error: "Failed to update permission set" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const viewer = await requireRouteAccess(request, "DELETE");
    const { id } = await params;

    const existing = await prisma.permissionSet.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Permission set not found" }, { status: 404 });

    await prisma.permissionSet.delete({ where: { id } });

    const auditBranchId = viewer.branchId || viewer.activeBranchId;
    if (auditBranchId) {
      await logAudit({
        userId: viewer.id,
        branchId: auditBranchId,
        action: "DELETE",
        entity: "permission_set",
        entityId: id,
        details: { name: existing.name },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error deleting permission set:", error);
    return NextResponse.json({ error: "Failed to delete permission set" }, { status: 500 });
  }
}
