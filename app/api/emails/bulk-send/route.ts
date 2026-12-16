import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { sendEmail, logEmail } from "@/lib/email";
import { dailyEmailCap, ensureOptOutLine, findUnknownTags } from "@/lib/email/guard";
import { addDaysISO, startOfDayPH, todayPH } from "@/lib/dates";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { emailBulkSendSchema } from "@/lib/validations/email";
import { bulkSendEnabled } from "@/lib/flags";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

export const maxDuration = 30;

const MAX_PER_REQUEST = 10;
const DELAY_MS = 300;

function personalize(text: string, companyName: string): string {
  return text
    .split("[Company Name]").join(companyName)
    .split("{{companyName}}").join(companyName);
}

export async function POST(request: Request) {
  let session;
  let branchFilter;
  try {
    session = await requireRouteAccess(request, "POST");
    if (!bulkSendEnabled()) {
      return NextResponse.json(
        { error: "Bulk sending is disabled. Use the email composer on a company record." },
        { status: 403 }
      );
    }
    branchFilter = await getBranchFilter();

    const parsed = parseOr400(emailBulkSendSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const subject: string = parsed.data.subject;
    const bodyContent: string = parsed.data.body;
    const companyIds: string[] = parsed.data.companyIds;
    const skipAlreadySent: boolean = parsed.data.skipAlreadySent ?? false;
    const senderName: string = parsed.data.senderName ?? "";
    const cc: string | undefined = parsed.data.cc || undefined;
    const ccName: string | undefined = parsed.data.ccName || undefined;

    // Unknown merge tags must block sending (bulk sends only fill {{companyName}}).
    const unknownTags = findUnknownTags(subject, bodyContent);
    if (unknownTags.length > 0) {
      return NextResponse.json(
        { error: `Unknown merge tag${unknownTags.length > 1 ? "s" : ""}: ${unknownTags.map((t) => `{{${t}}}`).join(", ")}` },
        { status: 400 }
      );
    }

    const companies = await prisma.company.findMany({
      where: { id: { in: companyIds }, ...branchFilter, deletedAt: null, email: { not: null } },
      select: { id: true, name: true, email: true, branchId: true, outreachStatus: true },
    });

    if (companies.length === 0) {
      return NextResponse.json({ error: "No matching companies with email addresses" }, { status: 404 });
    }

    let targets = companies;
    let skipped = 0;
    if (skipAlreadySent) {
      const already = await prisma.emailLog.findMany({
        where: {
          subject,
          status: "SENT",
          toEmail: { in: companies.map((c) => c.email!).map((e) => e) },
        },
        select: { toEmail: true },
      });
      // Case-insensitive compare (emails in logs may differ in case)
      const sentSet = new Set(already.map((l) => l.toEmail.toLowerCase()));
      const before = targets.length;
      targets = targets.filter((c) => c.email && !sentSet.has(c.email.toLowerCase()));
      skipped = before - targets.length;
    }

    // Rule 1: never email an opted-out contact (matched by recipient address).
    const optedOut = await prisma.contact.findMany({
      where: { ...branchFilter, emailOptOut: true, email: { in: companies.map((c) => c.email!) } },
      select: { email: true },
    });
    const optOutSet = new Set(optedOut.map((c) => (c.email || "").toLowerCase()));
    if (optOutSet.size > 0) {
      const before = targets.length;
      targets = targets.filter((c) => c.email && !optOutSet.has(c.email.toLowerCase()));
      skipped += before - targets.length;
    }

    // Rule 5: no second email to the same address within 7 days.
    const sevenDaysAgo = startOfDayPH(addDaysISO(todayPH(), -7));
    const recentLogs = await prisma.emailLog.findMany({
      where: { status: "SENT", sentAt: { gte: sevenDaysAgo }, toEmail: { in: targets.map((c) => c.email!) } },
      select: { toEmail: true },
    });
    const recentSet = new Set(recentLogs.map((l) => l.toEmail.toLowerCase()));
    if (recentSet.size > 0) {
      const before = targets.length;
      targets = targets.filter((c) => c.email && !recentSet.has(c.email.toLowerCase()));
      skipped += before - targets.length;
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { error: `All selected recipients were skipped (${skipped} opted out or emailed within 7 days)` },
        { status: 400 }
      );
    }

    // Rule 4: daily cap per user — never start a batch that would exceed it.
    const todayStart = startOfDayPH(todayPH());
    const sentToday = await prisma.emailLog.count({
      where: { fromUserId: session.id!, status: "SENT", sentAt: { gte: todayStart } },
    });
    const cap = dailyEmailCap();
    const remaining = cap - sentToday;
    if (remaining <= 0) {
      return NextResponse.json({ error: `Daily send limit reached (${cap} emails today). Try again tomorrow.` }, { status: 403 });
    }

    const batch = targets.slice(0, Math.min(MAX_PER_REQUEST, remaining));
    let sent = 0;
    let failed = 0;

    for (const company of batch) {
      const personalized = ensureOptOutLine(personalize(bodyContent, company.name));
      try {
        const result = await sendEmail({
          to: company.email!,
          subject,
          body: personalized,
          fromName: senderName || undefined,
          cc,
          ccName,
        });
        sent++;
        try {
          await prisma.company.update({
            where: { id: company.id },
            data: {
              lastEmailedAt: new Date(),
              ...(company.outreachStatus !== "REPLIED" && { outreachStatus: "EMAILED" }),
            },
          });
        } catch (updErr) {
          console.error("Failed to update outreach status:", updErr);
        }
        try {
          await logEmail(
            company.branchId,
            null,
            session.id!,
            company.email!,
            company.name,
            subject,
            "SENT",
            null,
            { messageId: result.id, bulk: true, cc }
          );
        } catch (logErr) {
          console.error("Email sent but logging failed:", logErr);
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Failed";
        try {
          await logEmail(company.branchId, null, session.id!, company.email!, company.name, subject, "FAILED", msg, { bulk: true });
        } catch {}
        failed++;
      }
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }

    const auditBranchId = branchFilter.branchId || batch[0]?.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.id,
        branchId: auditBranchId,
        action: "CREATE",
        entity: "email",
        details: { via: "bulk_send", subject, sent, failed, skipped, requested: companyIds.length, cc },
      });
    }

    return NextResponse.json({ success: true, sent, failed, skipped });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Bulk send failed";
    console.error("Bulk send error:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
