/**
 * Turn raw IMAP/SMTP failures into safe, actionable messages.
 *
 * Gmail reports bad app passwords as "Command failed" with an
 * AUTHENTICATIONFAILED response code. Those raw errors are unhelpful in the
 * UI and can look like an outage, so classify the common cases here and never
 * include credentials in the response.
 */

export interface MailboxFailure {
  status: number;
  code:
    | "MAILBOX_NOT_CONFIGURED"
    | "MAILBOX_AUTH_FAILED"
    | "MAILBOX_UNREACHABLE"
    | "MAILBOX_UNAVAILABLE";
  message: string;
}

const AUTH_HINTS =
  /invalid credentials|authenticationfailed|username and password not accepted|invalid login|auth(?:entication)? failed|application-specific password/i;
const NETWORK_HINTS =
  /timeout|timed out|etimedout|econnrefused|econnreset|enotfound|network error|failed to fetch|socket hang up/i;

export function classifyMailboxError(error: unknown): MailboxFailure | null {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const details = error as {
    code?: string;
    responseCode?: string;
    responseText?: string;
    authenticationFailed?: boolean;
  };
  const combined = [
    message,
    details?.code,
    details?.responseCode,
    details?.responseText,
  ]
    .filter(Boolean)
    .join(" ");

  if (/gmail is not configured|set GMAIL_USER and GMAIL_APP_PASSWORD/i.test(message)) {
    return {
      status: 503,
      code: "MAILBOX_NOT_CONFIGURED",
      message:
        "Mailbox is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in the deployment environment, then try again.",
    };
  }

  if (details?.authenticationFailed || AUTH_HINTS.test(combined)) {
    return {
      status: 503,
      code: "MAILBOX_AUTH_FAILED",
      message:
        "Mailbox sign-in failed. The Gmail app password is missing, expired, or revoked. Update GMAIL_APP_PASSWORD in the deployment environment, then try again.",
    };
  }

  if (NETWORK_HINTS.test(combined)) {
    return {
      status: 502,
      code: "MAILBOX_UNREACHABLE",
      message:
        "The mailbox service could not be reached. Check the connection and try again in a moment.",
    };
  }

  // IMAP flows surface many failures as a bare "Command failed". Treat that
  // as a mailbox-service problem rather than an application crash.
  if (/command failed/i.test(combined)) {
    return {
      status: 502,
      code: "MAILBOX_UNAVAILABLE",
      message:
        "The mailbox service is temporarily unavailable. Please try again in a moment.",
    };
  }

  return null;
}
