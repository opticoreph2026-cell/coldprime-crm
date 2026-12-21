import { NextResponse } from "next/server";
import { isValidCronAuth } from "@/lib/cron-auth";
import { runOutboxCycle } from "@/lib/outbox-consumers";
import { syncDeadlineNotifications } from "@/lib/notifications";

export const maxDuration = 60;

async function handle(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (!isValidCronAuth(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runOutboxCycle();
    const deadlineNotifications = await syncDeadlineNotifications();
    return NextResponse.json({ success: true, ...result, deadlineNotifications });
  } catch (error) {
    console.error("Outbox cycle failed:", error);
    return NextResponse.json({ error: "Outbox cycle failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
