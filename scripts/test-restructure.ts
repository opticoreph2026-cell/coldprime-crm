import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../lib/prisma/client/client";

function cfg() {
  const url = new URL(process.env.DATABASE_URL!);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool(cfg())) });

async function main() {
  // 1. opportunity + inquiry status definitions exist with semantics
  const opportunityStatuses = await prisma.statusDefinition.findMany({
    where: { type: "opportunity", isActive: true },
  });
  console.log(`opportunity status_definitions: ${opportunityStatuses.length}`);
  if (opportunityStatuses.length === 0) throw new Error("no opportunity statuses seeded");
  if (opportunityStatuses.some((row) => !row.semantic)) {
    throw new Error("opportunity statuses missing semantics");
  }
  const leadStatuses = await prisma.statusDefinition.findMany({ where: { type: "lead", isActive: true } });
  console.log(`lead (inquiry) status_definitions: ${leadStatuses.length}`);
  if (leadStatuses.length === 0) throw new Error("no lead statuses seeded");

  // 2. company type filter + accreditation update
  const company = await prisma.company.findFirst({ where: { branchId: "branch_cebu" } });
  if (!company) throw new Error("no company found");
  const updated = await prisma.company.update({
    where: { id: company.id },
    data: { type: "GENERAL_CONTRACTOR", accreditationStatus: "DOCUMENTS_SUBMITTED", accreditationSubmittedAt: new Date() },
  });
  console.log(`company type=${updated.type} accreditation=${updated.accreditationStatus} submittedAt=${updated.accreditationSubmittedAt ? "set" : "missing"}`);
  const filtered = await prisma.company.count({ where: { branchId: "branch_cebu", type: "GENERAL_CONTRACTOR" } });
  console.log(`companies filtered by type GENERAL_CONTRACTOR: ${filtered}`);

  // 3. opportunity + inquiry type fields
  const opportunity = await prisma.opportunity.findFirst({ where: { branchId: "branch_cebu" } });
  if (opportunity) {
    const o2 = await prisma.opportunity.update({
      where: { id: opportunity.id },
      data: { type: "ACCREDITATION" },
    });
    console.log(`opportunity type=${o2.type}`);
  } else {
    console.log("no opportunities yet (ok)");
  }
  const opportunityCount = await prisma.opportunity.count({ where: { type: "ACCREDITATION" } });
  console.log(`opportunities filtered by type ACCREDITATION: ${opportunityCount}`);
  const inquiryCount = await prisma.lead.count({ where: { branchId: "branch_cebu" } });
  console.log(`lead (inquiry) rows: ${inquiryCount}`);

  // 4. document create/read/delete
  const doc = await prisma.document.create({
    data: { branchId: "branch_cebu", companyId: company.id, category: "Company Profile", fileName: "smoke.pdf", fileUrl: "https://example.com/smoke.pdf" },
  });
  const fetched = await prisma.company.findFirst({ where: { id: company.id }, include: { documents: true } });
  console.log(`document created: ${doc.id}, company documents: ${fetched?.documents.length}`);
  await prisma.document.delete({ where: { id: doc.id } });
  console.log("document deleted");

  // 5. reset accreditation
  await prisma.company.update({ where: { id: company.id }, data: { type: "OTHER", accreditationStatus: "NOT_STARTED", accreditationSubmittedAt: null, accreditationDecisionAt: null } });
  console.log("company reset to defaults");

  console.log("SMOKE OK");
}

main().catch((e) => { console.error("FAILED:", e); process.exit(1); }).finally(() => prisma.$disconnect());
