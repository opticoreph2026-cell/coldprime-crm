/* Live probe for Phase 4 (audit defects).
   - lead status definitions include On Hold + Nurture
   - companies accreditation filter (valid + invalid value no 500)
   - dashboard: new week stats + activeLeads matches DB (excludes Won/Lost)
   - cross-branch guards: lead PUT companyId, vendors import vendorId
   - GET /api/users follows getBranchFilter (active branch switch)
   - import preview: headers + rawData from actual cells
   Usage: npx tsx scripts/test-live-phase4.ts [baseUrl] */
import "dotenv/config";
import ExcelJS from "exceljs";

const BASE = process.argv[2] || "https://coldprime-crm.vercel.app";
const STAMP = Date.now();

let passed = 0;
let failed = 0;

function ok(cond: boolean, label: string, extra = "") {
  if (cond) {
    passed++;
    console.log(`OK   ${label}${extra ? ` (${extra})` : ""}`);
  } else {
    failed++;
    console.log(`FAIL ${label}${extra ? ` (${extra})` : ""}`);
  }
}

async function login(email: string, password: string): Promise<string | null> {
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrf = (await csrfRes.json()) as { csrfToken: string };
  const csrfCookies = csrfRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: csrfCookies },
    body: new URLSearchParams({ csrfToken: csrf.csrfToken, email, password, callbackUrl: "/", json: "true" }),
    redirect: "manual",
  });
  const session = loginRes.headers
    .getSetCookie()
    .filter((c) => c.startsWith("authjs.session-token=") || c.startsWith("__Secure-authjs.session-token="))
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!session || loginRes.status !== 302) return null;
  return [csrfCookies, session].join("; ");
}

async function loginWithFallback(email: string): Promise<string> {
  const candidates = [
    process.env.ADMIN_PASSWORD,
    (process.env.AUTH_ADMIN_PASSWORD || "").replace(/^"|"$/g, ""),
  ].filter((p): p is string => !!p);
  for (const pw of candidates) {
    const cookie = await login(email, pw);
    if (cookie) return cookie;
  }
  throw new Error(`login failed for ${email}`);
}

async function j(cookie: string, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      cookie,
      ...(init?.headers || {}),
    },
  });
  let body: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { body = await res.json(); } catch { /* non-json */ }
  return { status: res.status, body };
}

async function main() {
  const admin = await loginWithFallback(process.env.AUTH_ADMIN_EMAIL || "");
  console.log("admin login ok");

  const { prisma } = await import("../lib/prisma");

  try {
    // --- P4.3 status definitions (Phase 2: opportunity semantics) ----------
    const statuses = await j(admin, "/api/status-definitions?type=opportunity");
    const definitions: { name: string; semantic?: string | null }[] = Array.isArray(statuses.body)
      ? statuses.body
      : statuses.body?.data || [];
    const names = definitions.map((s) => s.name);
    ok(statuses.status === 200 && names.includes("On Hold") && names.includes("Nurture"),
      "opportunity status definitions include On Hold + Nurture", `total ${names.length}`);
    ok(definitions.every((s) => Boolean(s.semantic)),
      "opportunity status definitions all carry a semantic");
    const leadStatuses = await j(admin, "/api/status-definitions?type=lead");
    const leadDefs: { semantic?: string | null }[] = Array.isArray(leadStatuses.body)
      ? leadStatuses.body
      : leadStatuses.body?.data || [];
    ok(leadStatuses.status === 200 && leadDefs.some((s) => s.semantic === "converted"),
      "lead (inquiry) status definitions carry semantics");

    // --- P4.7 accreditation filter ----------------------------------------
    const accrOk = await j(admin, "/api/companies?accreditation=UNDER_REVIEW");
    ok(accrOk.status === 200, "GET /api/companies?accreditation=UNDER_REVIEW 200", `status ${accrOk.status}`);
    const accrBad = await j(admin, "/api/companies?accreditation=NOT_A_STATUS");
    ok(accrBad.status === 200, "invalid accreditation value ignored (200, no 500)", `status ${accrBad.status}`);
    const typeBad = await j(admin, "/api/companies?type=BOGUS_TYPE");
    ok(typeBad.status === 200, "invalid type value ignored (200, no 500)", `status ${typeBad.status}`);

    // --- P4.2 dashboard ----------------------------------------------------
    const dash = await j(admin, "/api/dashboard");
    ok(dash.status === 200 && typeof dash.body?.activitiesThisWeek === "number" && typeof dash.body?.newLeadsThisWeek === "number",
      "dashboard exposes this-week stats", `activities=${dash.body?.activitiesThisWeek} leads=${dash.body?.newLeadsThisWeek}`);
    // Phase 2: active opportunities exclude terminal semantics, resolved from
    // StatusDefinition rather than matching literal status names.
    const oppDefs = await prisma.statusDefinition.findMany({
      where: { type: "opportunity", isActive: true },
      select: { name: true, semantic: true },
    });
    const terminalNames = oppDefs
      .filter((d) => ["won", "lost", "disqualified", "converted"].includes(d.semantic || ""))
      .map((d) => d.name);
    const dbActive = await prisma.opportunity.count({
      where: { deletedAt: null, ...(terminalNames.length ? { status: { notIn: terminalNames } } : {}) },
    });
    ok(dash.body?.activeOpportunities === dbActive && dash.body?.activeLeads === dbActive,
      "active opportunities exclude terminal semantics (matches DB)",
      `api=${dash.body?.activeOpportunities} db=${dbActive}`);

    // --- P4.1 cross-branch guards -----------------------------------------
    const lead = await j(admin, "/api/leads", {
      method: "POST",
      body: JSON.stringify({ type: "PROJECT_BID", source: "probe", title: "Phase 4 probe" }),
    });
    const leadId = lead.body?.id;
    ok(lead.status === 201 && !!leadId, "POST /api/leads 201 (no company)", `status ${lead.status}`);
    if (leadId) {
      const putBad = await j(admin, `/api/leads/${leadId}`, {
        method: "PUT",
        body: JSON.stringify({ companyId: "comp_does_not_exist" }),
      });
      ok(putBad.status === 400, "lead PUT unknown companyId blocked (400)", putBad.body?.error);
      await j(admin, `/api/leads/${leadId}`, { method: "DELETE" });
    }

    const csv = Buffer.from("Vendor,Brand,Model,Item\n", "utf8");
    const fd = new FormData();
    fd.append("file", new File([csv], "probe.csv", { type: "text/csv" }));
    fd.append("vendorId", "vend_does_not_exist");
    fd.append("action", "preview");
    const vendImp = await j(admin, "/api/vendors/import", { method: "POST", body: fd });
    ok(vendImp.status === 400, "vendors import unknown vendorId blocked (400)", vendImp.body?.error);

    // --- P4.6 users route follows active branch ---------------------------
    // Clear any active branch left over from an earlier session first.
    await j(admin, "/api/auth/switch-branch", { method: "POST", body: JSON.stringify({ branchId: null }) });
    const allUsers = await j(admin, "/api/users");
    const allEmails: string[] = (allUsers.body?.data || []).map((u: { email: string }) => u.email);
    ok(allUsers.status === 200 && allEmails.includes("manila-staff@coldprime.ph") && allEmails.includes("cebu-staff@coldprime.ph"),
      "GET /api/users (no active branch) shows all branches", `count=${allEmails.length}`);

    await j(admin, "/api/auth/switch-branch", { method: "POST", body: JSON.stringify({ branchId: "branch_manila" }) });
    const manilaUsers = await j(admin, "/api/users");
    const manilaEmails: string[] = (manilaUsers.body?.data || []).map((u: { email: string }) => u.email);
    ok(manilaEmails.includes("manila-staff@coldprime.ph") && !manilaEmails.includes("cebu-staff@coldprime.ph"),
      "GET /api/users filtered to active branch (Manila)", `count=${manilaEmails.length}`);

    await j(admin, "/api/auth/switch-branch", { method: "POST", body: JSON.stringify({ branchId: null }) });
    const restored = await j(admin, "/api/users");
    const restoredEmails: string[] = (restored.body?.data || []).map((u: { email: string }) => u.email);
    ok(restoredEmails.includes("cebu-staff@coldprime.ph"), "active branch cleared, all users visible again");

    // --- P4.5 import preview headers/rawData ------------------------------
    const aoa: unknown[][] = [
      ["", "", ""],
      ["", "", ""],
      ["Date", "Customer", "Email"],
      ["2026-01-05", `Probe Import ${STAMP}`, `probe-${STAMP}@example.com`],
    ];
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Customer");
    aoa.forEach((values, rowIdx) => {
      const sheetRow = ws.getRow(rowIdx + 1);
      values.forEach((value, colIdx) => {
        sheetRow.getCell(colIdx + 1).value = value as ExcelJS.CellValue;
      });
      sheetRow.commit();
    });
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const fd2 = new FormData();
    fd2.append("file", new File([new Uint8Array(xlsxBuf)], "probe.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    fd2.append("action", "preview");
    const imp = await j(admin, "/api/import", { method: "POST", body: fd2 });
    const sheet = imp.body?.sheets?.[0];
    ok(imp.status === 200 && (sheet?.headers || []).includes("Customer"),
      "import preview derives headers from header row", JSON.stringify(sheet?.headers));
    const row = (sheet?.rows || []).find((r: { company?: string }) => r.company === `Probe Import ${STAMP}`);
    ok(row?.rawData?.Customer === `Probe Import ${STAMP}` && row?.rawData?.Email === `probe-${STAMP}@example.com`,
      "rawData holds actual cell values", JSON.stringify(row?.rawData));

    // --- pages -------------------------------------------------------------
    const companiesPage = await fetch(`${BASE}/companies`, { headers: { cookie: admin }, redirect: "manual" });
    ok(companiesPage.status === 200, "GET /companies 200", `status ${companiesPage.status}`);
  } finally {
    await prisma.$disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
