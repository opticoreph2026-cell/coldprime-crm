import { describe, expect, it } from "vitest";
import { classifyMailboxError } from "./mailbox-errors";

describe("classifyMailboxError", () => {
  it("classifies a missing Gmail configuration", () => {
    const failure = classifyMailboxError(
      new Error("Gmail is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD)")
    );
    expect(failure?.code).toBe("MAILBOX_NOT_CONFIGURED");
    expect(failure?.status).toBe(503);
  });

  it("classifies Gmail authentication failures", () => {
    const error = Object.assign(new Error("Command failed"), {
      responseCode: "AUTHENTICATIONFAILED",
      responseText: "Invalid credentials (Failure)",
    });
    const failure = classifyMailboxError(error);
    expect(failure?.code).toBe("MAILBOX_AUTH_FAILED");
    expect(failure?.message).toContain("GMAIL_APP_PASSWORD");
    expect(failure?.message).not.toContain("Failure");
  });

  it("classifies network failures", () => {
    const failure = classifyMailboxError(new Error("connect ETIMEDOUT 142.250.0.1:993"));
    expect(failure?.code).toBe("MAILBOX_UNREACHABLE");
  });

  it("classifies bare IMAP command failures", () => {
    const failure = classifyMailboxError(new Error("Command failed"));
    expect(failure?.code).toBe("MAILBOX_UNAVAILABLE");
    expect(failure?.status).toBe(502);
  });

  it("returns null for unrelated application errors", () => {
    expect(classifyMailboxError(new Error("Log not found"))).toBeNull();
  });
});
