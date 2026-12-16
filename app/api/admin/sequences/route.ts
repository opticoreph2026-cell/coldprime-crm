import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse, routeAccessResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { formatDocumentNumber, updateDocumentSequence } from "@/lib/sequence";

const sequenceUpdateSchema = z.object({
  key: z.string().trim().min(1).max(60),
  lastNumber: z.number().int().min(0).max(9999999),
  prefix: z.string().trim().min(1).max(16).optional(),
  padWidth: z.number().int().min(1).max(8).optional(),
});

export async function GET(request: Request) {
  try {
    const denied = await routeAccessResponse(request);
    if (denied) return denied;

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
    const session = await requireRouteAccess(request, "PUT");

    const parsed = parseOr400(sequenceUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;

    const updated = await updateDocumentSequence(parsed.data);

    const auditBranchId = updated.branchId || session.activeBranchId || session.branchId;
    if (auditBranchId) {
      await logAudit({
        userId: session.id,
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
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    const msg = error instanceof Error ? error.message : "Failed to update sequence";
    if (msg.includes("not found")) return NextResponse.json({ error: msg }, { status: 404 });
    if (msg.includes("Cannot move")) return NextResponse.json({ error: msg }, { status: 400 });
    console.error("Error updating document sequence:", error);
    return NextResponse.json({ error: "Failed to update document sequence" }, { status: 500 });
  }
}
