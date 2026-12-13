import { NextResponse } from "next/server";
import { requireAuth, getBranchFilter } from "@/lib/branch";
import { checkReplies } from "@/lib/reply-check";
import { isValidCronAuth } from "@/lib/cron-auth";
import { logAudit } from "@/lib/audit";

export const maxDuration = 60;

async function handle(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const isCron = isValidCronAuth(authHeader, process.env.CRON_SECRET);
  let branchId: string | undefined;
  let userId: string | undefined;
  if (!isCron) {
    try {
      const session = await requireAuth();
      userId = session.user.id as string;
      // Manual triggers only update companies in the caller's branch;
      // cron (no session) runs across all branches.
      const branchFilter = await getBranchFilter();
      branchId = branchFilter.branchId;
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const result = await checkReplies(branchId ? { branchId } : undefined);
    if (branchId) {
      await logAudit({
        userId,
        branchId,
        action: "CHECK_REPLIES",
        entity: "email",
        details: { checked: result.checked, repliesFound: result.repliesFound, isCron },
      });
    }
    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Reply check failed";
    console.error("Reply check error:", error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
