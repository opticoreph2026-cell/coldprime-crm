import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getBranchFilter } from "@/lib/branch";
import { requireRouteAccess } from "@/lib/access-server";
import { accessErrorResponse } from "@/lib/api-errors";

function fmtDateISO(d?: Date | null): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

/**
 * Documented accounting ledger export (I-7 default format): supports ?format=xlsx|csv
 * exporting Sales Invoices, Collections, and BIR Form 2307 CWT credits.
 */
export async function GET(request: Request) {
  try {
    await requireRouteAccess(request, "GET");
    const branchFilter = await getBranchFilter();
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

    const invoices = await prisma.invoice.findMany({
      where: { ...branchFilter, deletedAt: null },
      include: {
        company: { select: { name: true, tin: true } },
        project: { select: { projectName: true } },
        collections: true,
        withholdingRecords: true,
      },
      orderBy: [{ issueDate: "desc" }],
    });

    const headers = [
      "Invoice No.",
      "Type",
      "Status",
      "Issue Date",
      "Due Date",
      "Customer",
      "Customer TIN",
      "Project",
      "Net Excl. VAT",
      "VAT (12%)",
      "Gross Amount",
      "Cash Collected",
      "CWT 2307 Credited",
      "Balance Due",
      "e-Invoice Status",
      "e-Invoice Ref",
    ];

    const rows = invoices.map((inv) => {
      const gross = Number(inv.grossAmount);
      const collected = Number(inv.amountCollected);
      const cwt = Number(inv.cwtCollected);
      const balance = Math.max(0, Math.round((gross - collected - cwt) * 100) / 100);
      return [
        inv.invoiceNumber,
        inv.invoiceType,
        inv.status,
        fmtDateISO(inv.issueDate),
        fmtDateISO(inv.dueDate),
        inv.company.name,
        inv.company.tin || "",
        inv.project.projectName,
        Number(inv.subtotalNet).toFixed(2),
        Number(inv.vatAmount).toFixed(2),
        gross.toFixed(2),
        collected.toFixed(2),
        cwt.toFixed(2),
        balance.toFixed(2),
        inv.eInvoiceStatus,
        inv.eInvoiceRef || "",
      ];
    });

    if (format === "csv") {
      // Build RFC-4180 CSV cleanly without calling browser download
      const csvRows = [headers, ...rows].map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? "");
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(",")
      );
      return new NextResponse(csvRows.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="coldprime-accounting-ledger.csv"',
        },
      });
    }

    const wb = new ExcelJS.Workbook();
    const invSheet = wb.addWorksheet("Sales Invoices");
    invSheet.addRow(headers);
    invSheet.getRow(1).font = { bold: true };
    for (const row of rows) invSheet.addRow(row);

    const colSheet = wb.addWorksheet("Collections & 2307 CWT");
    colSheet.addRow([
      "Entry Type",
      "Invoice No.",
      "Customer",
      "Date",
      "Reference / OR / Cert No.",
      "Method / ATC",
      "Amount",
      "Status",
    ]);
    colSheet.getRow(1).font = { bold: true };
    for (const inv of invoices) {
      for (const col of inv.collections) {
        colSheet.addRow([
          "Collection Receipt",
          inv.invoiceNumber,
          inv.company.name,
          fmtDateISO(col.collectedDate),
          col.receiptNumber,
          col.paymentMethod,
          Number(col.amountPaid).toFixed(2),
          "CLEARED",
        ]);
      }
      for (const cwt of inv.withholdingRecords) {
        colSheet.addRow([
          "BIR Form 2307 CWT",
          inv.invoiceNumber,
          inv.company.name,
          fmtDateISO(cwt.receivedDate),
          cwt.certificateNumber || "",
          `${cwt.atcCode} (${(cwt.rateBps / 100).toFixed(2)}%)`,
          Number(cwt.taxWithheld).toFixed(2),
          cwt.status,
        ]);
      }
    }

    const arrayBuffer = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(arrayBuffer as ArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="coldprime-accounting-ledger.xlsx"',
      },
    });
  } catch (error) {
    const denied = accessErrorResponse(error);
    if (denied) return denied;
    console.error("Error exporting accounting ledger:", error);
    return NextResponse.json({ error: "Failed to export accounting ledger" }, { status: 500 });
  }
}
