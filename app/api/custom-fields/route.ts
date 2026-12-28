import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";

const customFieldSchema = z.object({
  entity: z.enum(["company", "contact", "opportunity", "lead", "project", "quotation"]),
  fieldKey: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_]+$/, "Key must be lowercase alphanumeric and underscores"),
  label: z.string().trim().min(1).max(120),
  fieldType: z.enum(["text", "number", "date", "select", "checkbox"]).default("text"),
  options: z.array(z.string().trim().min(1)).optional().default([]),
  required: z.boolean().optional().default(false),
});

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const entity = searchParams.get("entity") || undefined;

    const defs = await prisma.customFieldDefinition.findMany({
      where: { ...branchFilter, ...(entity ? { entity } : {}) },
      orderBy: [{ entity: "asc" }, { sortOrder: "asc" }],
    });
    return NextResponse.json({ data: defs });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load custom fields" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const parsed = parseOr400(customFieldSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const dup = await prisma.customFieldDefinition.findFirst({
      where: { branchId, entity: body.entity, fieldKey: body.fieldKey },
      select: { id: true },
    });
    if (dup) {
      return NextResponse.json({ error: `Field "${body.fieldKey}" already exists on ${body.entity}.` }, { status: 409 });
    }

    const created = await prisma.customFieldDefinition.create({
      data: {
        branchId,
        entity: body.entity,
        fieldKey: body.fieldKey,
        label: body.label,
        fieldType: body.fieldType,
        options: body.options as unknown as Prisma.InputJsonValue,
        required: body.required,
      },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to create custom field" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const existing = await prisma.customFieldDefinition.findFirst({
      where: { id, ...branchFilter },
    });
    if (!existing) return NextResponse.json({ error: "Custom field not found" }, { status: 404 });
    await prisma.customFieldDefinition.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete custom field" }, { status: 500 });
  }
}
