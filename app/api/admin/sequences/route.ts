import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { formatDocumentNumber, updateDocumentSequence } from "@/lib/sequence";

const sequenceUpdateSchema = z.object({
  key: z.string().trim().min(1).max(60),
  lastNumber: z.number().int().min(0).max(9999999),
  prefix: z.string().trim().min(1).max(16).optional(),
  padWidth: z.number().int().min(1).max(8).optional(),
});

export async function GET() {
  try {
    try {
      await requireRole(["HEAD_ADMIN"]);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      if (msg === "Forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sequences = await prisma.documentSequence.findMany({
      include: { branch: { select: { id: true, name: true } } },
      orderBy: { key: "asc" },
    });

    return NextResponse.json({
      data: sequences.map((seq) => ({
        ...seq,
        nextNumber: formatDocumentNumber(seq.prefix, seq.lastNumber + 1, seq.padWidth),
      })),
    });
  } catch (error) {
    console.error("Error fetching document sequences:", error);
    return NextResponse.json({ error: "Failed to fetch document sequences" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    let session;
    try {
      session = await requireRole(["HEAD_ADMIN"]);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      if (msg === "Forbidden") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = parseOr400(sequenceUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const updated = await updateDocumentSequence(parsed.data);

    const auditBranchId = updated.branchId || session.user.activeBranchId || session.user.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.user.id as string,
        branchId: auditBranchId,
        action: "UPDATE",
        entity: "document_sequence",
        entityId: updated.id,
        details: {
          key: updated.key,
          prefix: updated.prefix,
          lastNumber: updated.lastNumber,
          padWidth: updated.padWidth,
        },
      });
    }

    return NextResponse.json({
      ...updated,
      nextNumber: formatDocumentNumber(updated.prefix, updated.lastNumber + 1, updated.padWidth),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update sequence";
    if (msg.includes("not found")) return NextResponse.json({ error: msg }, { status: 404 });
    if (msg.includes("Cannot move")) return NextResponse.json({ error: msg }, { status: 400 });
    console.error("Error updating document sequence:", error);
    return NextResponse.json({ error: "Failed to update document sequence" }, { status: 500 });
  }
}
