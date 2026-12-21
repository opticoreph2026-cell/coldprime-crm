import ExcelJS from "exceljs";

export interface BoqRowInput {
  section: string;
  category: string;
  subcategory?: string | null;
  area?: string | null;
  description: string;
  quantity: string | number;
  unit: string;
  equipmentType?: string | null;
  internalMaterialUnitCost: string | number;
  internalLaborUnitCost: string | number;
  supplier?: string | null;
  leadTimeDays?: number | null;
  clientUnitPrice?: string | number;
  clientLineTotal?: string | number;
}

export interface ParsedBoqResult {
  rows: BoqRowInput[];
  errors: { row: number; reason: string }[];
}

function normHeader(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const BOQ_ALIASES: Record<string, keyof BoqRowInput> = {
  section: "section",
  category: "category",
  subcategory: "subcategory",
  area: "area",
  description: "description",
  item: "description",
  itemname: "description",
  qty: "quantity",
  quantity: "quantity",
  unit: "unit",
  uom: "unit",
  equipmenttype: "equipmentType",
  equiptype: "equipmentType",
  materialcost: "internalMaterialUnitCost",
  internalmaterialcost: "internalMaterialUnitCost",
  internalmaterialunitcost: "internalMaterialUnitCost",
  laborcost: "internalLaborUnitCost",
  internallaborcost: "internalLaborUnitCost",
  internallaborunitcost: "internalLaborUnitCost",
  supplier: "supplier",
  vendor: "supplier",
  leadtime: "leadTimeDays",
  leadtimedays: "leadTimeDays",
};

function numStr(val: unknown, fallback = "0"): string {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "number") {
    return Number.isFinite(val) && val >= 0 ? String(val) : fallback;
  }
  const cleaned = String(val).replace(/[₱$,\s]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? cleaned : fallback;
}

export async function buildBoqWorkbookBuffer(input: {
  quoteNumber: string;
  title: string;
  revisionNumber: number;
  rows: BoqRowInput[];
  includeCost: boolean;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("BOQ");

  const headers = [
    "Section",
    "Category",
    "Subcategory",
    "Area",
    "Description",
    "Qty",
    "Unit",
    "Equip Type",
    ...(input.includeCost ? ["Material Cost", "Labor Cost"] : []),
    "Supplier",
    "Lead Time Days",
    "Client Unit Price",
    "Client Total",
  ];

  ws.addRow([`${input.quoteNumber} Rev ${input.revisionNumber} — ${input.title}`]);
  ws.addRow(headers);
  const headerRow = ws.getRow(2);
  headerRow.font = { bold: true };

  for (const row of input.rows) {
    ws.addRow([
      row.section,
      row.category,
      row.subcategory ?? "",
      row.area ?? "",
      row.description,
      Number(row.quantity) || 0,
      row.unit,
      row.equipmentType ?? "",
      ...(input.includeCost
        ? [
            Number(row.internalMaterialUnitCost) || 0,
            Number(row.internalLaborUnitCost) || 0,
          ]
        : []),
      row.supplier ?? "",
      row.leadTimeDays ?? "",
      Number(row.clientUnitPrice ?? 0),
      Number(row.clientLineTotal ?? 0),
    ]);
  }

  ws.columns.forEach((col) => {
    col.width = 18;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function parseBoqWorkbookBuffer(buffer: Buffer | ArrayBuffer): Promise<ParsedBoqResult> {
  const wb = new ExcelJS.Workbook();
  const nodeBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  await wb.xlsx.load(nodeBuf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const ws = wb.worksheets[0];
  if (!ws) {
    return { rows: [], errors: [{ row: 0, reason: "Workbook contains no worksheets" }] };
  }

  let headerRowIdx = -1;
  const colMap = new Map<number, keyof BoqRowInput>();

  ws.eachRow((row, rowNumber) => {
    if (headerRowIdx !== -1) return;
    const candidateMap = new Map<number, keyof BoqRowInput>();
    row.eachCell((cell, colNumber) => {
      const mapped = BOQ_ALIASES[normHeader(cell.value)];
      if (mapped) candidateMap.set(colNumber, mapped);
    });
    if (candidateMap.has([...candidateMap.entries()].find(([, v]) => v === "description")?.[0] ?? -1)) {
      headerRowIdx = rowNumber;
      for (const [col, field] of candidateMap.entries()) colMap.set(col, field);
    }
  });

  if (headerRowIdx === -1) {
    return {
      rows: [],
      errors: [{ row: 1, reason: "Could not locate header row with Description column" }],
    };
  }

  const rows: BoqRowInput[] = [];
  const errors: { row: number; reason: string }[] = [];

  ws.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowIdx) return;
    const record: Record<string, unknown> = {};
    row.eachCell((cell, colNumber) => {
      const field = colMap.get(colNumber);
      if (!field) return;
      const val =
        cell.value && typeof cell.value === "object" && "result" in cell.value
          ? (cell.value as { result: unknown }).result
          : cell.value;
      record[field] = val;
    });

    const description = String(record.description ?? "").trim();
    if (!description) return; // skip blank spacer rows

    const quantity = numStr(record.quantity, "");
    if (!quantity) {
      errors.push({ row: rowNumber, reason: `Invalid quantity on row ${rowNumber}` });
      return;
    }

    const leadRaw = record.leadTimeDays;
    const leadNum =
      leadRaw !== undefined && leadRaw !== null && leadRaw !== ""
        ? Number.parseInt(String(leadRaw), 10)
        : null;

    rows.push({
      section: String(record.section ?? "").trim() || "General Requirements",
      category: String(record.category ?? "").trim() || "General Requirements",
      subcategory: String(record.subcategory ?? "").trim() || null,
      area: String(record.area ?? "").trim() || null,
      description,
      quantity,
      unit: String(record.unit ?? "").trim() || "lot",
      equipmentType: String(record.equipmentType ?? "").trim() || null,
      internalMaterialUnitCost: numStr(record.internalMaterialUnitCost, "0"),
      internalLaborUnitCost: numStr(record.internalLaborUnitCost, "0"),
      supplier: String(record.supplier ?? "").trim() || null,
      leadTimeDays: Number.isInteger(leadNum) && leadNum! >= 0 ? leadNum : null,
    });
  });

  return { rows, errors };
}
