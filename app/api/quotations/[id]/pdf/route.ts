import {
  dbLineToQuoteLine,
  loadActivePriceBookEntries,
  type RawQuotationRevision,
} from "@/lib/quotations/project";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";
import { projectClientQuote } from "@/lib/pricing/dto";
import { normalizeStoredProfile, runQuotationPricing } from "@/lib/quotations/defaults";
import { buildQuotationPdfBuffer, type TermClause } from "@/lib/quotations/pdf";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { id } = await params;

    const { searchParams } = new URL(request.url);
    const revParam = searchParams.get("revision");

    const quotation = await prisma.quotation.findFirst({
      where: { id, ...branchFilter, deletedAt: null },
      include: {
        company: {
          select: {
            name: true,
            registeredName: true,
            address: true,
            city: true,
            province: true,
            email: true,
            mobile1: true,
            tin: true,
          },
        },
        opportunity: {
          select: {
            type: true,
            contact: {
              select: {
                firstName: true,
                lastName: true,
                position: true,
                email: true,
                mobile: true,
              },
            },
          },
        },
        revisions: {
          orderBy: [{ revisionNumber: "desc" }],
          include: {
            optionGroups: { orderBy: [{ sortOrder: "asc" }] },
            lines: { orderBy: [{ sortOrder: "asc" }] },
          },
        },
      },
    });

    if (!quotation) {
      return NextResponse.json({ error: "Quotation not found" }, { status: 404 });
    }

    const targetRevNumber = revParam
      ? parseInt(revParam, 10) || quotation.currentRevisionNumber
      : quotation.currentRevisionNumber;

    const revision =
      quotation.revisions.find((r) => r.revisionNumber === targetRevNumber) ??
      quotation.revisions[0];

    if (!revision) {
      return NextResponse.json({ error: "Quotation revision not found" }, { status: 404 });
    }

    const rawRev = revision as unknown as RawQuotationRevision;
    const unselectedIds = new Set(
      (rawRev.optionGroups ?? []).filter((g) => !g.isSelected).map((g) => g.id)
    );
    const selectedLines = (rawRev.lines ?? []).filter(
      (l) => !l.optionGroupId || !unselectedIds.has(l.optionGroupId)
    );

    const profile = normalizeStoredProfile(rawRev.pricingProfile);
    profile.vatDisplayMode =
      quotation.vatDisplayMode === "inclusive" || quotation.vatDisplayMode === "both"
        ? quotation.vatDisplayMode
        : "exclusive";

    const priceBookEntries = await prisma.$transaction((tx) =>
      loadActivePriceBookEntries(tx, quotation.branchId)
    );
    const { pricing } = runQuotationPricing({
      lines: selectedLines.map((l, idx) => dbLineToQuoteLine(l, idx)),
      profile,
      priceBookEntries,
    });
    const clientDto = projectClientQuote(pricing);

    const branchProfile = await prisma.branchProfile.findUnique({
      where: { branchId: quotation.branchId },
    });

    const snap = revision.termsSnapshot as {
      termsTitle?: string | null;
      termsItems?: TermClause[] | null;
    } | null;

    const termsItems = Array.isArray(snap?.termsItems)
      ? snap.termsItems
      : Array.isArray(branchProfile?.termsItems)
        ? (branchProfile.termsItems as unknown as TermClause[])
        : [];

    const buffer = buildQuotationPdfBuffer({
      quoteNumber: quotation.quoteNumber,
      revisionNumber: revision.revisionNumber,
      revisionLabel: revision.label,
      title: quotation.title,
      status: quotation.status,
      validUntil: quotation.validUntil,
      issuedAt: quotation.issuedAt,
      customerPoNumber: quotation.customerPoNumber,
      customerPoDate: quotation.customerPoDate,
      notes: quotation.notes,
      company: quotation.company,
      opportunity: quotation.opportunity,
      clientDto,
      branchIdentity: {
        letterheadName: branchProfile?.letterheadName,
        address: branchProfile?.address,
        city: branchProfile?.city,
        phone: branchProfile?.phone,
        email: branchProfile?.email,
        website: branchProfile?.website,
        vatTin: branchProfile?.vatTin,
        pcabLicense: branchProfile?.pcabLicense,
        secReg: branchProfile?.secReg,
        bankName: branchProfile?.bankName,
        bankAccountName: branchProfile?.bankAccountName,
        bankAccountNumber: branchProfile?.bankAccountNumber,
        signatoryName: branchProfile?.signatoryName,
        signatoryTitle: branchProfile?.signatoryTitle,
        termsTitle: snap?.termsTitle ?? branchProfile?.termsTitle,
        termsItems,
      },
    });

    const filename = `${quotation.quoteNumber}-rev${revision.revisionNumber}.pdf`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error generating quotation PDF:", error);
    return NextResponse.json({ error: "Failed to generate quotation PDF" }, { status: 500 });
  }
}
