// PUT /api/reports/notes - save the signed-in user's weekly narrative
// (highlights / blockers) for a single week (master instructions 1.9).

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { reportNoteSchema } from "@/lib/validations/report";
import { mondayOf, startOfDayPH, toISODate } from "@/lib/dates";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");

    const parsed = parseOr400(reportNoteSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const { weekStart, highlights, blockers } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { id: session.id as string },
      select: { branchId: true, activeBranchId: true },
    });
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const branchId = user.activeBranchId || user.branchId;
    if (!branchId) {
      return NextResponse.json({ error: "No branch assigned - please select a branch first" }, { status: 400 });
    }

    // Notes are always stored against Monday 00:00 Asia/Manila.
    const weekStartAt = startOfDayPH(mondayOf(weekStart));
    const data = {
      highlights: highlights?.trim() || null,
      blockers: blockers?.trim() || null,
    };

    const note = await prisma.weeklyReportNote.upsert({
      where: { userId_weekStart: { userId: session.id as string, weekStart: weekStartAt } },
      create: {
        userId: session.id as string,
        branchId,
        weekStart: weekStartAt,
        ...data,
      },
      update: data,
    });

    await logAudit({
      userId: session.id as string,
      branchId,
      action: "UPSERT",
      entity: "weekly_report_note",
      entityId: note.id,
      details: { weekStart: toISODate(weekStartAt) },
    });

    return NextResponse.json({
      ...note,
      weekStart: toISODate(weekStartAt),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error saving report note:", error);
    return NextResponse.json({ error: "Failed to save note" }, { status: 500 });
  }
}
