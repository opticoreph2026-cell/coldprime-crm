import { NextResponse } from "next/server";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { listMail, getMailDetail, getMailByLogId } from "@/lib/mailbox";
import { classifyMailboxError } from "@/lib/mailbox-errors";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    // Shared Gmail mailbox — requires mailbox.shared.
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const branchId: string | undefined = branchFilter.branchId;

    const { searchParams } = new URL(request.url);
    const folder = searchParams.get("folder") === "sent" ? "sent" : "inbox";

    const logId = searchParams.get("logId");
    if (logId) {
      const detail = await getMailByLogId(logId, branchId);
      return NextResponse.json({ data: detail });
    }

    const uid = searchParams.get("uid");
    if (uid) {
      const detail = await getMailDetail({ folder, uid: parseInt(uid, 10) });
      return NextResponse.json({ data: detail });
    }

    const days = parseInt(searchParams.get("days") || "30", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const messages = await listMail({ folder, days, limit });
    return NextResponse.json({ data: messages, folder });
  } catch (error: unknown) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const failure = classifyMailboxError(error);
    if (failure) {
      console.error(`Mailbox error (${failure.code}):`, error);
      return NextResponse.json(
        { error: failure.message, code: failure.code },
        { status: failure.status }
      );
    }
    const msg = error instanceof Error ? error.message : "Mailbox request failed";
    console.error("Mailbox error:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
