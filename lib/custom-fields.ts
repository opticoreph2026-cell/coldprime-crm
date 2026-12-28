import { prisma } from "@/lib/prisma";

export const CUSTOM_FIELD_ENTITIES = [
  "company",
  "contact",
  "opportunity",
  "lead",
  "project",
  "quotation",
] as const;

export type CustomFieldEntity = (typeof CUSTOM_FIELD_ENTITIES)[number];

export interface CustomFieldDefLike {
  fieldKey: string;
  label: string;
  fieldType: string;
  options: unknown;
  required: boolean;
}

export type CustomFieldValidationResult =
  | { ok: true; values: Record<string, string | number | boolean> }
  | { ok: false; error: string };

/**
 * Validate and normalize user-submitted custom field values against active
 * definitions for the branch & entity. Unknown keys are ignored so retired
 * or unauthorized keys cannot bloat JSONB storage.
 */
export function normalizeCustomFieldValues(
  definitions: readonly CustomFieldDefLike[],
  rawInput: Record<string, unknown>
): CustomFieldValidationResult {
  const normalized: Record<string, string | number | boolean> = {};

  for (const def of definitions) {
    const raw = rawInput[def.fieldKey];

    if (def.fieldType === "checkbox") {
      const checked = raw === true || raw === "true" || raw === 1 || raw === "1";
      if (def.required && !checked) {
        return { ok: false, error: `${def.label} is required.` };
      }
      if (raw !== undefined && raw !== null) {
        normalized[def.fieldKey] = checked;
      }
      continue;
    }

    const isBlank =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "");

    if (isBlank) {
      if (def.required) {
        return { ok: false, error: `${def.label} is required.` };
      }
      continue;
    }

    if (def.fieldType === "number") {
      const cleaned = typeof raw === "string" ? raw.replace(/,/g, "").trim() : raw;
      const num = typeof cleaned === "number" ? cleaned : Number(cleaned);
      if (!Number.isFinite(num)) {
        return { ok: false, error: `${def.label} must be a valid number.` };
      }
      normalized[def.fieldKey] = num;
      continue;
    }

    if (def.fieldType === "date") {
      const str = String(raw).trim();
      const parsed = new Date(str);
      if (!/^\d{4}-\d{2}-\d{2}/.test(str) || Number.isNaN(parsed.getTime())) {
        return { ok: false, error: `${def.label} must be a valid YYYY-MM-DD date.` };
      }
      normalized[def.fieldKey] = str.slice(0, 10);
      continue;
    }

    if (def.fieldType === "select") {
      const str = String(raw).trim();
      const options = Array.isArray(def.options) ? def.options.map(String) : [];
      if (options.length > 0 && !options.includes(str)) {
        return { ok: false, error: `${def.label} must be one of: ${options.join(", ")}.` };
      }
      normalized[def.fieldKey] = str;
      continue;
    }

    const text = String(raw).trim();
    if (text.length > 2000) {
      return { ok: false, error: `${def.label} exceeds maximum length (2000).` };
    }
    normalized[def.fieldKey] = text;
  }

  return { ok: true, values: normalized };
}

/**
 * Verify that the target CRM record exists in the caller's visible branch
 * scope and return its authoritative `branchId`.
 */
export async function resolveCustomFieldRecordBranch(
  branchFilter: { branchId?: string },
  entity: CustomFieldEntity,
  recordId: string
): Promise<string | null> {
  const where = { id: recordId, ...branchFilter, deletedAt: null };
  switch (entity) {
    case "company": {
      const row = await prisma.company.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
    case "contact": {
      const row = await prisma.contact.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
    case "opportunity": {
      const row = await prisma.opportunity.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
    case "lead": {
      const row = await prisma.lead.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
    case "project": {
      const row = await prisma.project.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
    case "quotation": {
      const row = await prisma.quotation.findFirst({ where, select: { branchId: true } });
      return row?.branchId ?? null;
    }
  }
}
