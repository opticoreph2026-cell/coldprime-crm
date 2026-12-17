import { prisma } from "@/lib/prisma";

export type DuplicateReason = "name" | "tin" | "email" | "phone";

export interface CompanyMatchInput {
  name?: string | null;
  registeredName?: string | null;
  tin?: string | null;
  email?: string | null;
  phones?: Array<string | null | undefined>;
}

export interface CompanyDuplicateRecord {
  id: string;
  name: string;
  registeredName?: string | null;
  tin?: string | null;
  email?: string | null;
  mobile1?: string | null;
  mobile2?: string | null;
  mobile3?: string | null;
  landline1?: string | null;
  landline2?: string | null;
  landline3?: string | null;
  contacts?: Array<{
    id?: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    mobile?: string | null;
  }>;
}

export interface CompanyDuplicateMatch {
  id: string;
  name: string;
  email: string | null;
  tin: string | null;
  mobile1: string | null;
  landline1: string | null;
  reasons: DuplicateReason[];
  matchedValues: string[];
}

export function normalizeText(value?: string | null): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeEmail(value?: string | null): string {
  return (value || "").trim().toLowerCase();
}

export function normalizeTin(value?: string | null): string {
  return (value || "").replace(/\D/g, "");
}

export function normalizePhone(value?: string | null): string {
  let digits = (value || "").replace(/\D/g, "");
  if (!digits) return "";
  // Normalize PH numbers to the local 11-digit 09XXXXXXXXX form.
  if (digits.startsWith("63") && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.startsWith("9") && digits.length === 10) {
    digits = `0${digits}`;
  }
  return digits;
}

export function phoneVariants(value?: string | null): string[] {
  const trimmed = (value || "").trim();
  const normalized = normalizePhone(trimmed);
  if (!normalized) return [];
  const variants = new Set<string>([trimmed, normalized]);
  if (normalized.startsWith("0")) {
    variants.add(`+63${normalized.slice(1)}`);
    variants.add(`63${normalized.slice(1)}`);
  }
  if (normalized.startsWith("09") && normalized.length === 11) {
    variants.add(normalized.slice(1));
  }
  return [...variants];
}

function recordPhones(record: CompanyDuplicateRecord): string[] {
  return [
    record.mobile1,
    record.mobile2,
    record.mobile3,
    record.landline1,
    record.landline2,
    record.landline3,
    ...(record.contacts || []).map((contact) => contact.mobile),
  ].filter((value): value is string => Boolean(value));
}

function recordEmails(record: CompanyDuplicateRecord): string[] {
  return [record.email, ...(record.contacts || []).map((contact) => contact.email)].filter(
    (value): value is string => Boolean(value)
  );
}

/**
 * Pure duplicate matcher on account name / registered name / TIN / email /
 * phone (company phones and contact emails/phones). Used by both account
 * creation and lead conversion so matching rules are identical.
 */
export function matchCompanyDuplicate(
  record: CompanyDuplicateRecord,
  input: CompanyMatchInput
): CompanyDuplicateMatch | null {
  const reasons = new Set<DuplicateReason>();
  const matchedValues = new Set<string>();

  const inputNames = [normalizeText(input.name), normalizeText(input.registeredName)].filter(Boolean);
  const recordNames = [normalizeText(record.name), normalizeText(record.registeredName)].filter(Boolean);
  if (inputNames.some((name) => recordNames.includes(name))) {
    reasons.add("name");
    matchedValues.add(input.name || input.registeredName || "");
  }

  const inputTin = normalizeTin(input.tin);
  if (inputTin && inputTin === normalizeTin(record.tin)) {
    reasons.add("tin");
    matchedValues.add(input.tin || "");
  }

  const inputEmail = normalizeEmail(input.email);
  if (inputEmail && recordEmails(record).some((email) => normalizeEmail(email) === inputEmail)) {
    reasons.add("email");
    matchedValues.add(input.email || "");
  }

  const inputPhones = (input.phones || []).map(normalizePhone).filter(Boolean);
  if (inputPhones.length > 0) {
    const existing = recordPhones(record).map(normalizePhone).filter(Boolean);
    const matchedPhone = inputPhones.find((phone) => existing.includes(phone));
    if (matchedPhone) {
      reasons.add("phone");
      const raw = (input.phones || []).find((phone) => normalizePhone(phone) === matchedPhone) || matchedPhone;
      matchedValues.add(raw);
    }
  }

  if (reasons.size === 0) return null;
  return {
    id: record.id,
    name: record.name,
    email: record.email ?? null,
    tin: record.tin ?? null,
    mobile1: record.mobile1 ?? null,
    landline1: record.landline1 ?? null,
    reasons: [...reasons],
    matchedValues: [...matchedValues].filter(Boolean),
  };
}

interface CompanyQueryClient {
  company: {
    findMany(args: Record<string, unknown>): Promise<unknown[]>;
  };
}

export async function findCompanyDuplicates(
  branchId: string,
  input: CompanyMatchInput,
  options: { excludeCompanyId?: string; client?: CompanyQueryClient } = {}
): Promise<CompanyDuplicateMatch[]> {
  const source = options.client ?? (prisma as unknown as CompanyQueryClient);
  const name = input.name?.trim();
  const registeredName = input.registeredName?.trim();
  const tin = input.tin?.trim();
  const email = input.email?.trim();
  const phones = (input.phones || []).map((phone) => phone?.trim()).filter((phone): phone is string => Boolean(phone));

  const phoneSearch = phones.flatMap((phone) => phoneVariants(phone));
  const or: Record<string, unknown>[] = [];
  const addNameClauses = (value: string) => {
    // Prefilter on the longest token (or exact value for short names) so
    // stored names differing only in casing/spacing still reach the JS
    // normalized matcher below.
    const tokens = normalizeText(value)
      .split(" ")
      .filter((token) => token.length >= 3)
      .sort((a, b) => b.length - a.length);
    if (tokens[0]) {
      or.push({ name: { contains: tokens[0], mode: "insensitive" } });
      or.push({ registeredName: { contains: tokens[0], mode: "insensitive" } });
    } else {
      or.push({ name: { equals: value, mode: "insensitive" } });
      or.push({ registeredName: { equals: value, mode: "insensitive" } });
    }
  };
  if (name) addNameClauses(name);
  if (registeredName) addNameClauses(registeredName);
  if (tin) {
    or.push({ tin: { equals: tin } });
    // Stored TINs may keep dashes/spaces, so contiguous digit fragments can
    // differ from the normalized input. Prefilter on the leading/trailing
    // digit runs and let matchCompanyDuplicate confirm normalized equality.
    const tinDigits = normalizeTin(tin);
    if (tinDigits.length >= 3) {
      or.push({ tin: { contains: tinDigits.slice(0, 3) } });
      or.push({ tin: { contains: tinDigits.slice(-3) } });
    }
  }
  if (email) {
    or.push({ email: { equals: email, mode: "insensitive" } });
    or.push({ contacts: { some: { email: { equals: email, mode: "insensitive" }, deletedAt: null } } });
  }
  if (phoneSearch.length > 0) {
    for (const variant of [...new Set(phoneSearch)]) {
      or.push({ mobile1: variant }, { mobile2: variant }, { mobile3: variant }, { landline1: variant }, { landline2: variant }, { landline3: variant });
      or.push({ contacts: { some: { mobile: variant, deletedAt: null } } });
      // Stored numbers may keep formatting/spaces; prefilter on the last four
      // digits and let matchCompanyDuplicate confirm normalized equality.
      const tail = variant.replace(/\D/g, "").slice(-4);
      if (tail.length === 4) {
        or.push(
          { mobile1: { contains: tail } },
          { mobile2: { contains: tail } },
          { mobile3: { contains: tail } },
          { landline1: { contains: tail } },
          { landline2: { contains: tail } },
          { landline3: { contains: tail } },
          { contacts: { some: { mobile: { contains: tail }, deletedAt: null } } }
        );
      }
    }
  }
  if (or.length === 0) return [];

  const rows = (await source.company.findMany({
    where: {
      branchId,
      deletedAt: null,
      ...(options.excludeCompanyId ? { id: { not: options.excludeCompanyId } } : {}),
      OR: or,
    },
    select: {
      id: true,
      name: true,
      registeredName: true,
      tin: true,
      email: true,
      mobile1: true,
      mobile2: true,
      mobile3: true,
      landline1: true,
      landline2: true,
      landline3: true,
      contacts: {
        where: { deletedAt: null },
        select: { id: true, firstName: true, lastName: true, email: true, mobile: true },
      },
    },
    take: 25,
  })) as CompanyDuplicateRecord[];

  const matches: CompanyDuplicateMatch[] = [];
  for (const row of rows) {
    const match = matchCompanyDuplicate(row, input);
    if (match) matches.push(match);
  }
  return matches;
}

/** Match a lead's account fields against existing accounts before conversion. */
export function leadCompanyMatchInput(input: {
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  title?: string | null;
}): CompanyMatchInput {
  return {
    name: input.companyName?.trim() || undefined,
    email: input.email?.trim() || undefined,
    phones: input.phone ? [input.phone] : undefined,
  };
}

export function splitContactName(fullName?: string | null): { firstName: string; lastName: string | null } {
  const trimmed = (fullName || "").trim();
  if (!trimmed) return { firstName: "Unknown", lastName: null };
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: null };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}
