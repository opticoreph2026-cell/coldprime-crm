import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { checkReplies } from "@/lib/reply-check";
import { classifyMailboxError } from "@/lib/mailbox-errors";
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
      // Manual triggers only update companies in the caller's branch;
      // cron (no session) runs across all branches.
      const viewer = await requireViewer();
      userId = viewer.id;
      if (!(viewer.role === "HEAD_ADMIN" && !viewer.activeBranchId)) {
        const effectiveBranch = viewer.activeBranchId || viewer.branchId;
        if (!effectiveBranch) {
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        branchId = effectiveBranch;
      }
    } catch (error) {
      const denied = accessErrorResponse(error);
      if (denied) return denied;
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
    const failure = classifyMailboxError(error);
    if (failure) {
      console.error(`Reply check error (${failure.code}):`, error);
      return NextResponse.json(
        { error: failure.message, code: failure.code },
        { status: failure.status }
      );
    }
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
