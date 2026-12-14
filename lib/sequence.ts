import { prisma } from "@/lib/prisma";
import type { PrismaClient } from "@/lib/prisma/client/client";

type QueryClient = Pick<PrismaClient, "$queryRaw" | "documentSequence">;

export function formatDocumentNumber(prefix: string, num: number, padWidth = 4): string {
  if (!Number.isInteger(num) || num < 0) {
    throw new Error("Sequence number must be a non-negative integer");
  }
  const padded = String(num).padStart(padWidth, "0");
  return `${prefix}${padded}`;
}

export function formatRevisionNumber(baseNumber: string, revision: number): string {
  if (!Number.isInteger(revision) || revision < 0) {
    throw new Error("Revision must be a non-negative integer");
  }
  return revision === 0 ? baseNumber : `${baseNumber} Rev ${revision}`;
}

/**
 * Atomically increment `last_number` for `key` and return the formatted
 * document number (e.g. `CEC0758`). Safe under concurrent requests and inside
 * an active Prisma transaction (`tx`).
 */
export async function allocateDocumentNumber(
  key = "quote:CEC",
  client: QueryClient = prisma
): Promise<{ number: string; sequenceValue: number; prefix: string }> {
  const rows = await client.$queryRaw<
    { prefix: string; last_number: number; pad_width: number }[]
  >`
    UPDATE "document_sequences"
    SET "last_number" = "last_number" + 1,
        "updated_at" = NOW()
    WHERE "key" = ${key}
    RETURNING "prefix", "last_number", "pad_width"
  `;

  const row = rows[0];
  if (!row) {
    throw new Error(`Document sequence "${key}" not found`);
  }

  const sequenceValue = Number(row.last_number);
  const padWidth = Number(row.pad_width || 4);
  return {
    number: formatDocumentNumber(row.prefix, sequenceValue, padWidth),
    sequenceValue,
    prefix: row.prefix,
  };
}

/**
 * Configure a sequence's `lastNumber` (or `prefix`/`padWidth`).
 * Enforces the Phase 1a / I-11 rule that an admin cannot move `lastNumber`
 * below an already-issued number.
 */
export async function updateDocumentSequence(input: {
  key: string;
  lastNumber: number;
  prefix?: string;
  padWidth?: number;
}) {
  const existing = await prisma.documentSequence.findUnique({
    where: { key: input.key },
  });
  if (!existing) {
    throw new Error(`Document sequence "${input.key}" not found`);
  }
  if (!Number.isInteger(input.lastNumber) || input.lastNumber < existing.lastNumber) {
    throw new Error(
      `Cannot move lastNumber (${input.lastNumber}) below already-issued value (${existing.lastNumber})`
    );
  }

  return prisma.documentSequence.update({
    where: { key: input.key },
    data: {
      lastNumber: input.lastNumber,
      ...(input.prefix !== undefined && { prefix: input.prefix.trim().toUpperCase() }),
      ...(input.padWidth !== undefined && { padWidth: input.padWidth }),
    },
  });
}
