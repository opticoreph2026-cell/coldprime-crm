import { timingSafeEqual } from "crypto";

/**
 * Constant-time check for `Authorization: Bearer <CRON_SECRET>`.
 * Returns false if secret is unset/empty or lengths differ.
 */
export function isValidCronAuth(authHeader: string, cronSecret?: string): boolean {
  if (!cronSecret) return false;
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
