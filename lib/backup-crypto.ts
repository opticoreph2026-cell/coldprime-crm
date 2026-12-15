import crypto from "node:crypto";

const MAGIC = Buffer.from("CPBK1\0", "ascii");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const MIN_PASSPHRASE_LENGTH = 16;

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`backup passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
  return crypto.scryptSync(passphrase, salt, KEY_BYTES, { N: 16384, r: 8, p: 1 });
}

/**
 * Encrypts a logical dump with AES-256-GCM. The output layout is:
 * magic (6) | salt (16) | iv (12) | auth tag (16) | ciphertext.
 */
export function encryptBackup(plaintext: Buffer, passphrase: string): Buffer {
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptBackup(payload: Buffer, passphrase: string): Buffer {
  const headerBytes = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
  if (payload.length < headerBytes || !payload.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("not a Coldprime backup payload");
  }

  let offset = MAGIC.length;
  const salt = payload.subarray(offset, (offset += SALT_BYTES));
  const iv = payload.subarray(offset, (offset += IV_BYTES));
  const tag = payload.subarray(offset, (offset += TAG_BYTES));
  const ciphertext = payload.subarray(offset);
  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
