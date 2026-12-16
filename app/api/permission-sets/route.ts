import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { permissionSetCreateSchema } from "@/lib/validations/permission-set";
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

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");

    const sets = await prisma.permissionSet.findMany({
      include: {
        capabilities: { select: { capability: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ data: sets.map(serialize) });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching permission sets:", error);
    return NextResponse.json({ error: "Failed to fetch permission sets" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireRouteAccess(request, "POST");
    const parsed = parseOr400(permissionSetCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { name, description, isActive, capabilities } = parsed.data;

    const existing = await prisma.permissionSet.findUnique({ where: { name } });
    if (existing) {
      return NextResponse.json({ error: "A permission set with this name already exists" }, { status: 409 });
    }

    const set = await prisma.permissionSet.create({
      data: {
        name,
        description: description || null,
        isActive: isActive ?? true,
        capabilities: {
          create: sanitizeCapabilities(capabilities).map((capability) => ({ capability })),
        },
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
        action: "CREATE",
        entity: "permission_set",
        entityId: set.id,
        details: { name: set.name, capabilities: sanitizeCapabilities(capabilities) },
      });
    }

    return NextResponse.json(serialize(set), { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error creating permission set:", error);
    return NextResponse.json({ error: "Failed to create permission set" }, { status: 500 });
  }
}
