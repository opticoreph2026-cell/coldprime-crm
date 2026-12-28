import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";
import { logAudit } from "@/lib/audit";
import {
  CUSTOM_FIELD_ENTITIES,
  normalizeCustomFieldValues,
  resolveCustomFieldRecordBranch,
  type CustomFieldEntity,
} from "@/lib/custom-fields";

const entityEnum = z.enum(CUSTOM_FIELD_ENTITIES);

const updateValuesSchema = z.object({
  entity: entityEnum,
  recordId: z.string().trim().min(1),
  values: z.record(z.string(), z.unknown()).default({}),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const entityParsed = entityEnum.safeParse(searchParams.get("entity"));
    const recordId = (searchParams.get("recordId") || "").trim();

    if (!entityParsed.success || !recordId) {
      return NextResponse.json(
        { error: "Valid entity and recordId query parameters are required." },
        { status: 400 }
      );
    }

    const entity: CustomFieldEntity = entityParsed.data;
    const recordBranchId = await resolveCustomFieldRecordBranch(branchFilter, entity, recordId);
    if (!recordBranchId) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }

    const [definitions, row] = await Promise.all([
      prisma.customFieldDefinition.findMany({
        where: { branchId: recordBranchId, entity, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.customFieldValue.findUnique({
        where: { entity_recordId: { entity, recordId } },
      }),
    ]);

    return NextResponse.json({
      definitions,
      values: (row?.values as Record<string, unknown> | undefined) ?? {},
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load custom field values" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchFilter = await getBranchFilter();
    const parsed = parseOr400(updateValuesSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const { entity, recordId, values } = parsed.data;
    const recordBranchId = await resolveCustomFieldRecordBranch(branchFilter, entity, recordId);
    if (!recordBranchId) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }

    const definitions = await prisma.customFieldDefinition.findMany({
      where: { branchId: recordBranchId, entity, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });

    const normalized = normalizeCustomFieldValues(definitions, values);
    if (!normalized.ok) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    const saved = await prisma.customFieldValue.upsert({
      where: { entity_recordId: { entity, recordId } },
      update: {
        branchId: recordBranchId,
        values: normalized.values as unknown as Prisma.InputJsonValue,
      },
      create: {
        branchId: recordBranchId,
        entity,
        recordId,
        values: normalized.values as unknown as Prisma.InputJsonValue,
      },
    });

    await logAudit({
      userId: session.id,
      branchId: recordBranchId,
      action: "UPDATE",
      entity,
      entityId: recordId,
      details: { customFieldsUpdated: Object.keys(normalized.values) },
    });

    return NextResponse.json({
      definitions,
      values: saved.values,
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to save custom field values" }, { status: 500 });
  }
}
