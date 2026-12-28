import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBranchFilter, requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { parseOr400, readJson } from "@/lib/validations";

const customReportCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  entity: z.enum(["opportunity", "quotation", "project", "invoice", "company", "service_ticket"]),
  groupBy: z.string().trim().max(60).nullable().optional(),
  metric: z.enum(["count", "sum_value"]).default("count"),
  isShared: z.boolean().optional().default(true),
});

async function runReportPreview(
  branchFilter: { branchId?: string },
  entity: string,
  groupBy: string | null | undefined,
  metric: string
) {
  if (entity === "opportunity") {
    const opps = await prisma.opportunity.findMany({
      where: { ...branchFilter, deletedAt: null },
      select: { status: true, type: true, priority: true, estimatedValue: true },
    });
    const buckets = new Map<string, { label: string; count: number; totalValue: number }>();
    for (const o of opps) {
      const key =
        groupBy === "type" ? o.type : groupBy === "priority" ? o.priority : o.status;
      const cur = buckets.get(key) ?? { label: key, count: 0, totalValue: 0 };
      cur.count += 1;
      cur.totalValue += Number(o.estimatedValue ?? 0);
      buckets.set(key, cur);
    }
    return [...buckets.values()];
  }

  if (entity === "quotation") {
    const quotes = await prisma.quotation.findMany({
      where: { ...branchFilter, deletedAt: null },
      select: { status: true, priority: true, currentRevisionNumber: true, revisions: { select: { revisionNumber: true, netExclusive: true } } },
    });
    const buckets = new Map<string, { label: string; count: number; totalValue: number }>();
    for (const q of quotes) {
      const key = groupBy === "priority" ? q.priority : q.status;
      const rev = q.revisions.find((r) => r.revisionNumber === q.currentRevisionNumber);
      const cur = buckets.get(key) ?? { label: key, count: 0, totalValue: 0 };
      cur.count += 1;
      cur.totalValue += rev ? Number(rev.netExclusive) : 0;
      buckets.set(key, cur);
    }
    return [...buckets.values()];
  }

  if (entity === "invoice") {
    const invs = await prisma.invoice.findMany({
      where: { ...branchFilter, deletedAt: null },
      select: { status: true, grossAmount: true },
    });
    const buckets = new Map<string, { label: string; count: number; totalValue: number }>();
    for (const inv of invs) {
      const key = inv.status;
      const cur = buckets.get(key) ?? { label: key, count: 0, totalValue: 0 };
      cur.count += 1;
      cur.totalValue += Number(inv.grossAmount);
      buckets.set(key, cur);
    }
    return [...buckets.values()];
  }

  if (entity === "project") {
    const projs = await prisma.project.findMany({
      where: { ...branchFilter, deletedAt: null },
      select: { status: true },
    });
    const buckets = new Map<string, { label: string; count: number; totalValue: number }>();
    for (const p of projs) {
      const cur = buckets.get(p.status) ?? { label: p.status, count: 0, totalValue: 0 };
      cur.count += 1;
      buckets.set(p.status, cur);
    }
    return [...buckets.values()];
  }

  const count =
    entity === "service_ticket"
      ? await prisma.serviceTicket.count({ where: branchFilter })
      : await prisma.company.count({ where: { ...branchFilter, deletedAt: null } });
  void metric;
  return [{ label: "Total", count, totalValue: 0 }];
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const previewEntity = searchParams.get("previewEntity");
    if (previewEntity) {
      const rows = await runReportPreview(
        branchFilter,
        previewEntity,
        searchParams.get("groupBy"),
        searchParams.get("metric") || "count"
      );
      return NextResponse.json({ rows });
    }

    const reports = await prisma.customReport.findMany({
      where: branchFilter,
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: [{ createdAt: "desc" }],
    });
    return NextResponse.json({ data: reports });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to load custom reports" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRouteAccess(request, "POST");
    const branchId = await requireBranchId();
    const parsed = parseOr400(customReportCreateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const created = await prisma.customReport.create({
      data: {
        branchId,
        createdById: session.id,
        name: body.name,
        entity: body.entity,
        groupBy: body.groupBy || null,
        metric: body.metric,
        isShared: body.isShared,
      },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to save custom report" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await requireRouteAccess(request, "DELETE");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const existing = await prisma.customReport.findFirst({ where: { id, ...branchFilter } });
    if (!existing) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    await prisma.customReport.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    return NextResponse.json({ error: "Failed to delete report" }, { status: 500 });
  }
}
