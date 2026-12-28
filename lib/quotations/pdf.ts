import fs from "node:fs";
import path from "node:path";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { ClientQuoteDTO } from "@/lib/pricing/dto";

export interface TermClause {
  clauseNumber: number;
  title: string;
  body: string;
}

export interface PdfBranchIdentity {
  letterheadName?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  vatTin?: string | null;
  pcabLicense?: string | null;
  secReg?: string | null;
  bankName?: string | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
  termsTitle?: string | null;
  termsItems?: TermClause[] | null;
}

export interface ProposalPdfInput {
  quoteNumber: string;
  revisionNumber: number;
  revisionLabel?: string | null;
  title: string;
  status: string;
  validUntil?: Date | string | null;
  issuedAt?: Date | string | null;
  customerPoNumber?: string | null;
  customerPoDate?: Date | string | null;
  notes?: string | null;
  company?: {
    name: string;
    registeredName?: string | null;
    address?: string | null;
    city?: string | null;
    province?: string | null;
    email?: string | null;
    mobile1?: string | null;
    tin?: string | null;
  } | null;
  opportunity?: {
    type?: string;
    contact?: {
      firstName?: string | null;
      lastName?: string | null;
      position?: string | null;
      email?: string | null;
      mobile?: string | null;
    } | null;
  } | null;
  clientDto: ClientQuoteDTO;
  branchIdentity: PdfBranchIdentity;
}

const NAVY: [number, number, number] = [27, 54, 93];
const SLATE: [number, number, number] = [75, 85, 99];
const BORDER: [number, number, number] = [215, 220, 228];

function fmtPeso(value: string | number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "PHP 0.00";
  return `PHP ${num.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(val?: Date | string | null): string {
  if (!val) return "—";
  const d = typeof val === "string" ? new Date(val) : val;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

function loadLogoDataUri(): string | null {
  try {
    const p = path.join(process.cwd(), "public", "brand", "coldprime-logo.png");
    if (!fs.existsSync(p)) return null;
    const buf = fs.readFileSync(p);
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function lastY(doc: jsPDF): number {
  const anyDoc = doc as unknown as { lastAutoTable?: { finalY: number } };
  return anyDoc.lastAutoTable?.finalY ?? 120;
}

/**
 * Generates a strictly client-facing PDF quotation. Consumes ClientQuoteDTO so no
 * internal costs, vendor discounts, or margins ever reach client documents.
 */
export function buildQuotationPdfBuffer(input: ProposalPdfInput): Buffer {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;

  const { branchIdentity: org, clientDto } = input;
  const logoUri = loadLogoDataUri();

  let cursorY = 34;

  // Header band: logo + company letterhead left, Quote reference right
  if (logoUri) {
    try {
      doc.addImage(logoUri, "PNG", marginX, cursorY, 44, 44);
    } catch {
      // Fallback safely if PNG reader rejects environment buffer
    }
  }

  const infoX = logoUri ? marginX + 54 : marginX;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text(org.letterheadName || "Coldprime HVAC & IAQ Solutions", infoX, cursorY + 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  const subLines: string[] = [];
  const addrLine = [org.address, org.city].filter(Boolean).join(", ");
  if (addrLine) subLines.push(addrLine);
  const contactLine = [org.phone, org.email, org.website].filter(Boolean).join(" · ");
  if (contactLine) subLines.push(contactLine);
  const regLine = [
    org.vatTin ? `VAT TIN: ${org.vatTin}` : "",
    org.pcabLicense ? `PCAB: ${org.pcabLicense}` : "",
    org.secReg ? `SEC: ${org.secReg}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (regLine) subLines.push(regLine);

  let orgY = cursorY + 25;
  for (const line of subLines.slice(0, 3)) {
    doc.text(line, infoX, orgY);
    orgY += 10.5;
  }

  // Right-aligned Proposal title & number
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...NAVY);
  doc.text("COMMERCIAL QUOTATION", pageWidth - marginX, cursorY + 14, { align: "right" });

  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `${input.quoteNumber} · Rev ${input.revisionNumber}${input.revisionLabel ? ` (${input.revisionLabel})` : ""}`,
    pageWidth - marginX,
    cursorY + 30,
    { align: "right" }
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text(`Status: ${input.status}`, pageWidth - marginX, cursorY + 42, { align: "right" });

  cursorY = Math.max(orgY + 8, cursorY + 58);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(1.2);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 14;

  // Client & Quote Metadata block
  const clientAddress = [
    input.company?.address,
    input.company?.city,
    input.company?.province,
  ]
    .filter(Boolean)
    .join(", ");

  const contactName = input.opportunity?.contact
    ? `${input.opportunity.contact.firstName || ""} ${input.opportunity.contact.lastName || ""}`.trim()
    : "";

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 5, lineColor: BORDER },
    body: [
      [
        {
          content:
            `CLIENT\n` +
            `${input.company?.registeredName || input.company?.name || "—"}` +
            (clientAddress ? `\n${clientAddress}` : "") +
            (input.company?.tin ? `\nTIN: ${input.company.tin}` : "") +
            (contactName ? `\nAttention: ${contactName}${input.opportunity?.contact?.position ? ` (${input.opportunity.contact.position})` : ""}` : ""),
          styles: { fontStyle: "normal", cellWidth: contentWidth * 0.56 },
        },
        {
          content:
            `PROJECT: ${input.title}\n` +
            `Quote No.: ${input.quoteNumber} (Rev ${input.revisionNumber})\n` +
            `Issued Date: ${fmtDate(input.issuedAt ?? new Date())}\n` +
            `Valid Until: ${fmtDate(input.validUntil)}\n` +
            `VAT Mode: ${clientDto.vatDisplayMode.toUpperCase()}` +
            (input.customerPoNumber
              ? `\nCustomer PO: ${input.customerPoNumber}${input.customerPoDate ? ` (${fmtDate(input.customerPoDate)})` : ""}`
              : ""),
          styles: { fontStyle: "normal" },
        },
      ],
    ],
  });

  cursorY = lastY(doc) + 14;

  // BOQ Table grouped in client order
  const tableRows: Array<(string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[]> = [];
  let currentSection = "";
  let currentCategory = "";
  let itemNum = 1;

  for (const line of clientDto.lines) {
    if (line.section !== currentSection) {
      currentSection = line.section;
      currentCategory = "";
      tableRows.push([
        {
          content: currentSection.toUpperCase(),
          colSpan: 7,
          styles: { fillColor: [232, 238, 246], textColor: NAVY, fontStyle: "bold" },
        },
      ]);
    }
    if (line.category !== currentCategory) {
      currentCategory = line.category;
      tableRows.push([
        {
          content: currentCategory,
          colSpan: 7,
          styles: { fillColor: [248, 250, 252], textColor: [51, 65, 85], fontStyle: "bold" },
        },
      ]);
    }

    const desc = [line.area ? `[${line.area}]` : "", line.description]
      .filter(Boolean)
      .join(" ");

    tableRows.push([
      String(itemNum++),
      desc,
      line.quantity,
      line.unit,
      fmtPeso(line.materialUnitPrice),
      fmtPeso(line.laborUnitPrice),
      fmtPeso(line.total),
    ]);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [["#", "Description", "Qty", "Unit", "Material Unit", "Labor Unit", "Total"]],
    body: tableRows.length > 0 ? tableRows : [[{ content: "No selected BOQ items", colSpan: 7 }]],
    styles: { font: "helvetica", fontSize: 8, cellPadding: 4, overflow: "linebreak", lineColor: BORDER },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 24, halign: "center" },
      1: { cellWidth: "auto" },
      2: { cellWidth: 38, halign: "right" },
      3: { cellWidth: 34, halign: "center" },
      4: { cellWidth: 74, halign: "right" },
      5: { cellWidth: 68, halign: "right" },
      6: { cellWidth: 82, halign: "right", fontStyle: "bold" },
    },
  });

  cursorY = lastY(doc) + 14;
  if (cursorY > pageHeight - 170) {
    doc.addPage();
    cursorY = 40;
  }

  // Summary totals block
  const summaryRows: [string, string][] = [
    ["Subtotal (Before Discount)", fmtPeso(clientDto.totals.clientBeforeDiscount)],
  ];
  if (Number(clientDto.totals.discount) > 0) {
    summaryRows.push(["LESS: Client Discount", `-${fmtPeso(clientDto.totals.discount)}`]);
  }
  if (clientDto.vatDisplayMode === "exclusive" || clientDto.vatDisplayMode === "both") {
    summaryRows.push(["Net Total (VAT Exclusive)", fmtPeso(clientDto.totals.netExclusive)]);
  }
  summaryRows.push(["12% VAT", fmtPeso(clientDto.totals.vat)]);
  if (clientDto.vatDisplayMode === "inclusive" || clientDto.vatDisplayMode === "both") {
    summaryRows.push(["GRAND TOTAL (VAT Inclusive)", fmtPeso(clientDto.totals.grossInclusive)]);
  } else {
    summaryRows.push(["Grand Total (VAT Inclusive Ref.)", fmtPeso(clientDto.totals.grossInclusive)]);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: pageWidth - marginX - 270, right: marginX },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 4.5, lineColor: BORDER },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252] },
      1: { halign: "right", fontStyle: "bold" },
    },
    body: summaryRows,
  });

  cursorY = lastY(doc) + 10;
  const words =
    clientDto.vatDisplayMode === "inclusive"
      ? clientDto.totals.amountInWordsInclusive
      : clientDto.totals.amountInWordsExclusive;
  if (words) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(...SLATE);
    doc.text(`Amount in Words: ${words}`, marginX, cursorY, { maxContentWidth: contentWidth } as never);
    cursorY += 16;
  }

  if (input.notes) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    const wrapped = doc.splitTextToSize(`Notes: ${input.notes}`, contentWidth);
    doc.text(wrapped, marginX, cursorY);
    cursorY += wrapped.length * 10 + 10;
  }

  // Terms & Conditions (only rendered when Setup terms or frozen snapshot are populated)
  const terms = Array.isArray(org.termsItems) ? org.termsItems : [];
  if (terms.length > 0) {
    if (cursorY > pageHeight - 130) {
      doc.addPage();
      cursorY = 40;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY);
    doc.text(org.termsTitle || "Terms and Conditions", marginX, cursorY);
    cursorY += 12;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    for (const clause of terms) {
      const line = `${clause.clauseNumber}. ${clause.title}: ${clause.body}`;
      const wrapped = doc.splitTextToSize(line, contentWidth);
      if (cursorY + wrapped.length * 10 > pageHeight - 50) {
        doc.addPage();
        cursorY = 40;
      }
      doc.text(wrapped, marginX, cursorY);
      cursorY += wrapped.length * 10 + 4;
    }
  }

  // Bank Details & Signatories footer when configured in Setup
  if (org.bankName || org.signatoryName) {
    if (cursorY > pageHeight - 110) {
      doc.addPage();
      cursorY = 40;
    }
    cursorY += 10;
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 4 },
      body: [
        [
          {
            content: org.bankName
              ? `BANK REMITTANCE DETAILS\nBank: ${org.bankName}\nAccount Name: ${org.bankAccountName || "—"}\nAccount No.: ${org.bankAccountNumber || "—"}`
              : "",
            styles: { cellWidth: contentWidth * 0.55 },
          },
          {
            content: org.signatoryName
              ? `PREPARED / APPROVED BY\n\n______________________________\n${org.signatoryName}\n${org.signatoryTitle || "Authorized Signatory"}`
              : "",
          },
        ],
      ],
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(120, 130, 145);
    doc.text(
      `${input.quoteNumber} Rev ${input.revisionNumber} · Confidential Commercial Proposal`,
      marginX,
      pageHeight - 20
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 20, { align: "right" });
  }

  return Buffer.from(doc.output("arraybuffer"));
}
