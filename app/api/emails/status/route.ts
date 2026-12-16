// GET /api/emails/status - sender/limit info for the Emails page banners
// (free-mail domain warning, daily cap progress, owner action checklist).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dailyEmailCap } from "@/lib/email/guard";
import { freeMailWarning } from "@/lib/email/guard";
import { startOfDayPH, todayPH } from "@/lib/dates";
import { bulkSendEnabled } from "@/lib/flags";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export async function GET(request: Request) {
  try {
    const session = await requireRouteAccess(request, "GET");

    const senderEmail = process.env.GMAIL_USER || null;
    const todayStart = startOfDayPH(todayPH());
    const sentToday = await prisma.emailLog.count({
      where: { fromUserId: session.id!, status: "SENT", sentAt: { gte: todayStart } },
    });
    const cap = dailyEmailCap();

    return NextResponse.json({
      senderEmail,
      freeMailWarning: freeMailWarning(senderEmail),
      dailyCap: cap,
      sentToday,
      remaining: Math.max(0, cap - sentToday),
      bulkSendEnabled: bulkSendEnabled(),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching email status:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
