import { NextResponse } from "next/server";
import { Prisma } from "@/lib/prisma/client/client";
import { prisma } from "@/lib/prisma";
import { requireBranchId } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { logAudit } from "@/lib/audit";
import { parseOr400, readJson } from "@/lib/validations";
import { branchProfileUpdateSchema } from "@/lib/validations/phase5";

async function ensureBranchProfile(branchId: string) {
  const existing = await prisma.branchProfile.findUnique({
    where: { branchId },
    include: { branch: { select: { id: true, name: true } } },
  });
  if (existing) return existing;

  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: { id: true, name: true },
  });
  if (!branch) return null;

  return prisma.branchProfile.create({
    data: {
      id: `bp_${branch.id}`,
      branchId: branch.id,
      letterheadName: `Coldprime HVAC & IAQ Solutions (${branch.name})`,
      city: branch.name,
      termsTitle: "Terms and Conditions",
      termsItems: [],
      discountApprovalEnabled: false,
      maxAutoDiscountBps: 2500,
      minAutoMarginBps: 1500,
      poApprovalThreshold: 500000,
      approverRole: "HEAD_ADMIN",
    },
    include: { branch: { select: { id: true, name: true } } },
  });
}

export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    let branchId: string;
    try {
      branchId = await requireBranchId();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (msg.startsWith("No branch assigned")) {
        return NextResponse.json({ error: msg }, { status: 409 });
      }
      throw error;
    }

    const profile = await ensureBranchProfile(branchId);
    if (!profile) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...profile,
      poApprovalThreshold: Number(profile.poApprovalThreshold),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error fetching branch profile:", error);
    return NextResponse.json({ error: "Failed to fetch company setup" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireRouteAccess(request, "PUT");
    const branchId = await requireBranchId();

    const parsed = parseOr400(branchProfileUpdateSchema, await readJson(request));
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    await ensureBranchProfile(branchId);

    const updated = await prisma.branchProfile.update({
      where: { branchId },
      data: {
        ...(body.letterheadName !== undefined && { letterheadName: body.letterheadName?.trim() || null }),
        ...(body.address !== undefined && { address: body.address?.trim() || null }),
        ...(body.city !== undefined && { city: body.city?.trim() || null }),
        ...(body.phone !== undefined && { phone: body.phone?.trim() || null }),
        ...(body.email !== undefined && { email: body.email?.trim() || null }),
        ...(body.website !== undefined && { website: body.website?.trim() || null }),
        ...(body.vatTin !== undefined && { vatTin: body.vatTin?.trim() || null }),
        ...(body.pcabLicense !== undefined && { pcabLicense: body.pcabLicense?.trim() || null }),
        ...(body.secReg !== undefined && { secReg: body.secReg?.trim() || null }),
        ...(body.bankName !== undefined && { bankName: body.bankName?.trim() || null }),
        ...(body.bankAccountName !== undefined && { bankAccountName: body.bankAccountName?.trim() || null }),
        ...(body.bankAccountNumber !== undefined && { bankAccountNumber: body.bankAccountNumber?.trim() || null }),
        ...(body.signatoryName !== undefined && { signatoryName: body.signatoryName?.trim() || null }),
        ...(body.signatoryTitle !== undefined && { signatoryTitle: body.signatoryTitle?.trim() || null }),
        ...(body.termsTitle !== undefined && { termsTitle: body.termsTitle?.trim() || null }),
        ...(body.termsItems !== undefined && {
          termsItems: body.termsItems.map((c, idx) => ({
            clauseNumber: idx + 1,
            title: c.title.trim(),
            body: c.body.trim(),
          })) as unknown as Prisma.InputJsonValue,
        }),
        ...(body.discountApprovalEnabled !== undefined && {
          discountApprovalEnabled: body.discountApprovalEnabled,
        }),
        ...(body.maxAutoDiscountBps !== undefined && { maxAutoDiscountBps: body.maxAutoDiscountBps }),
        ...(body.minAutoMarginBps !== undefined && { minAutoMarginBps: body.minAutoMarginBps }),
        ...(body.poApprovalThreshold !== undefined &&
          body.poApprovalThreshold !== null && {
            poApprovalThreshold: Number(body.poApprovalThreshold),
          }),
        ...(body.approverRole !== undefined && { approverRole: body.approverRole }),
        ...(body.eInvoicingEnabled !== undefined && { eInvoicingEnabled: body.eInvoicingEnabled }),
        ...(body.withholdingAgentEnabled !== undefined && {
          withholdingAgentEnabled: body.withholdingAgentEnabled,
        }),
      },
      include: { branch: { select: { id: true, name: true } } },
    });

    await logAudit({
      userId: session.id,
      branchId,
      action: "UPDATE",
      entity: "branch_profile",
      entityId: updated.id,
      details: {
        branchName: updated.branch.name,
        discountApprovalEnabled: updated.discountApprovalEnabled,
        maxAutoDiscountBps: updated.maxAutoDiscountBps,
        minAutoMarginBps: updated.minAutoMarginBps,
        poApprovalThreshold: Number(updated.poApprovalThreshold),
      },
    });

    return NextResponse.json({
      ...updated,
      poApprovalThreshold: Number(updated.poApprovalThreshold),
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error updating branch profile:", error);
    return NextResponse.json({ error: "Failed to save company setup" }, { status: 500 });
  }
}
