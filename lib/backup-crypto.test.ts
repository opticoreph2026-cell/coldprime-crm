import { describe, expect, it } from "vitest";
import { decryptBackup, encryptBackup } from "./backup-crypto";

const PASSPHRASE = "test-only-passphrase-0123456789";

describe("backup crypto", () => {
  it("round-trips a binary dump", () => {
    const plaintext = Buffer.from("CREATE TABLE example (id text);\n\0binary\0", "utf8");
    const encrypted = encryptBackup(plaintext, PASSPHRASE);

    expect(encrypted.subarray(0, 5).toString("ascii")).toBe("CPBK1");
    expect(encrypted.equals(plaintext)).toBe(false);
    expect(decryptBackup(encrypted, PASSPHRASE).equals(plaintext)).toBe(true);
  });

  it("rejects a wrong passphrase", () => {
    const encrypted = encryptBackup(Buffer.from("payload"), PASSPHRASE);
    expect(() => decryptBackup(encrypted, "wrong-passphrase-0123456789")).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptBackup(Buffer.from("payload"), PASSPHRASE);
    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => decryptBackup(tampered, PASSPHRASE)).toThrow();
  });

  it("rejects short passphrases and unknown payloads", () => {
    expect(() => encryptBackup(Buffer.from("payload"), "short")).toThrow(/at least 16/);
    expect(() => decryptBackup(Buffer.from("not-a-backup"), PASSPHRASE)).toThrow(/not a Coldprime/);
  });
});
