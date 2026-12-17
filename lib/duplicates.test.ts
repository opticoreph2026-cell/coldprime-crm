import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import {
  findCompanyDuplicates,
  leadCompanyMatchInput,
  matchCompanyDuplicate,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  normalizeTin,
  phoneVariants,
  splitContactName,
  type CompanyDuplicateRecord,
} from "./duplicates";

function record(overrides: Partial<CompanyDuplicateRecord> = {}): CompanyDuplicateRecord {
  return {
    id: "co_1",
    name: "Cebu Grand Hotel",
    registeredName: "Cebu Grand Hotel Corporation",
    tin: "123-456-789-000",
    email: "facilities@cebugrand.com",
    mobile1: "+63 917 123 4501",
    mobile2: null,
    mobile3: null,
    landline1: "(032) 123-4567",
    landline2: null,
    landline3: null,
    contacts: [
      {
        id: "ct_1",
        firstName: "Ana",
        lastName: "Garcia",
        email: "ana.garcia@cebugrand.com",
        mobile: "0917 123 4501",
      },
    ],
    ...overrides,
  };
}

describe("normalization helpers", () => {
  it("normalizes names and emails", () => {
    expect(normalizeText("  Cebu   Grand HOTEL ")).toBe("cebu grand hotel");
    expect(normalizeText(null)).toBe("");
    expect(normalizeEmail("  Facilities@CebuGrand.com ")).toBe("facilities@cebugrand.com");
    expect(normalizeEmail(undefined)).toBe("");
  });

  it("strips non-digits from TINs", () => {
    expect(normalizeTin("123-456-789-000")).toBe("123456789000");
    expect(normalizeTin(" 000 111 222 ")).toBe("000111222");
    expect(normalizeTin(null)).toBe("");
  });

  it("normalizes PH phone formats to the 11-digit 09 form", () => {
    expect(normalizePhone("+63 917 123 4501")).toBe("09171234501");
    expect(normalizePhone("639171234501")).toBe("09171234501");
    expect(normalizePhone("9171234501")).toBe("09171234501");
    expect(normalizePhone("0917-123-4501")).toBe("09171234501");
    expect(normalizePhone("(032) 123-4567")).toBe("0321234567");
    expect(normalizePhone(null)).toBe("");
    expect(normalizePhone("n/a")).toBe("");
  });

  it("generates searchable phone variants", () => {
    const variants = phoneVariants("+63 917 123 4501");
    expect(variants).toContain("+63 917 123 4501");
    expect(variants).toContain("09171234501");
    expect(variants).toContain("+639171234501");
    expect(variants).toContain("639171234501");
    expect(variants).toContain("9171234501");
    expect(phoneVariants("")).toEqual([]);
  });
});

describe("matchCompanyDuplicate", () => {
  it("matches account names case- and whitespace-insensitively", () => {
    const match = matchCompanyDuplicate(record(), { name: "  cebu   grand hotel " });
    expect(match).not.toBeNull();
    expect(match?.reasons).toEqual(["name"]);
    expect(match?.id).toBe("co_1");
  });

  it("matches registered name in either direction", () => {
    const byRegistered = matchCompanyDuplicate(record(), {
      registeredName: "cebu grand hotel corporation",
    });
    expect(byRegistered?.reasons).toContain("name");

    const byInputName = matchCompanyDuplicate(record(), {
      name: "CEBU GRAND HOTEL CORPORATION",
    });
    expect(byInputName?.reasons).toEqual(["name"]);

    const byInputRegisteredName = matchCompanyDuplicate(record(), {
      registeredName: "Cebu Grand Hotel",
    });
    expect(byInputRegisteredName?.reasons).toEqual(["name"]);
  });

  it("matches TIN digits regardless of punctuation", () => {
    const match = matchCompanyDuplicate(record(), { tin: "123456789000" });
    expect(match?.reasons).toEqual(["tin"]);
    expect(match?.matchedValues).toContain("123456789000");
  });

  it("matches contact email and phone via normalized values", () => {
    const emailMatch = matchCompanyDuplicate(record(), {
      email: "ANA.GARCIA@CEBUGRAND.COM",
    });
    expect(emailMatch?.reasons).toEqual(["email"]);

    const phoneMatch = matchCompanyDuplicate(record(), {
      phones: ["+63 917 123 4501"],
    });
    expect(phoneMatch?.reasons).toEqual(["phone"]);
    expect(phoneMatch?.matchedValues).toContain("+63 917 123 4501");
  });

  it("collects multiple reasons and ignores empty input fields", () => {
    const match = matchCompanyDuplicate(record(), {
      name: "Cebu Grand Hotel",
      tin: "123 456 789 000",
      email: "facilities@cebugrand.com",
      phones: [null, "", "032-123-4567"],
    });
    expect(match?.reasons).toEqual(["name", "tin", "email", "phone"]);
  });

  it("returns null when nothing matches or input is empty", () => {
    expect(
      matchCompanyDuplicate(record(), {
        name: "Different Hotel",
        tin: "999999999999",
        email: "other@example.com",
        phones: ["09170000000"],
      })
    ).toBeNull();
    expect(matchCompanyDuplicate(record(), {})).toBeNull();
  });
});

describe("findCompanyDuplicates", () => {
  function fakeClient(rows: CompanyDuplicateRecord[]) {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      company: {
        findMany: async (args: Record<string, unknown>) => {
          calls.push(args);
          return rows;
        },
      },
    };
  }

  it("queries by branch, excludes the given account, and returns matched rows only", async () => {
    const client = fakeClient([
      record({ id: "co_match" }),
      record({ id: "co_other", name: "Other", registeredName: null, tin: "000", email: "x@y.z", mobile1: null, landline1: null, contacts: [] }),
    ]);
    const matches = await findCompanyDuplicates(
      "branch_cebu",
      { name: "Cebu Grand Hotel", phones: ["09171234501"] },
      { excludeCompanyId: "co_self", client }
    );

    expect(client.calls).toHaveLength(1);
    const args = client.calls[0] as {
      where: Record<string, unknown>;
      take: number;
    };
    expect(args.where.branchId).toBe("branch_cebu");
    expect(args.where.deletedAt).toBeNull();
    expect(args.where.id).toEqual({ not: "co_self" });
    expect(Array.isArray(args.where.OR)).toBe(true);
    expect(args.where.OR).toContainEqual({ name: { contains: "grand", mode: "insensitive" } });
    expect(args.where.OR).toContainEqual({ mobile1: { contains: "4501" } });
    expect(args.take).toBe(25);

    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe("co_match");
    expect(matches[0].reasons).toContain("name");
    expect(matches[0].mobile1).toBe("+63 917 123 4501");
  });

  it("returns an empty list without querying when no match fields are provided", async () => {
    const client = fakeClient([record()]);
    const matches = await findCompanyDuplicates("branch_cebu", { name: "   " }, { client });
    expect(matches).toEqual([]);
    expect(client.calls).toHaveLength(0);
  });
});

describe("lead and contact helpers", () => {
  it("builds duplicate-match input from lead intake fields", () => {
    expect(
      leadCompanyMatchInput({
        companyName: "  Cebu Grand Hotel ",
        email: " facilities@cebugrand.com ",
        phone: "09171234501",
        title: "Chiller inquiry",
      })
    ).toEqual({
      name: "Cebu Grand Hotel",
      email: "facilities@cebugrand.com",
      phones: ["09171234501"],
    });

    expect(leadCompanyMatchInput({ companyName: "  ", email: "", phone: "" })).toEqual({
      name: undefined,
      email: undefined,
      phones: undefined,
    });
  });

  it("splits contact names into first and last name", () => {
    expect(splitContactName("Ana Garcia")).toEqual({ firstName: "Ana", lastName: "Garcia" });
    expect(splitContactName("Ana Maria Dela Cruz")).toEqual({
      firstName: "Ana",
      lastName: "Maria Dela Cruz",
    });
    expect(splitContactName("Ana")).toEqual({ firstName: "Ana", lastName: null });
    expect(splitContactName("   ")).toEqual({ firstName: "Unknown", lastName: null });
    expect(splitContactName(null)).toEqual({ firstName: "Unknown", lastName: null });
  });
});
