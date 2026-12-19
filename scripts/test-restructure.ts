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
  const branch = await prisma.branch.findUnique({ where: { id: "branch_cebu" } });
  if (!branch) throw new Error("branch_cebu missing — run npm run seed first");

  // 1. opportunity + inquiry status definitions exist with semantics
  const opportunityStatuses = await prisma.statusDefinition.findMany({
    where: { branchId: branch.id, type: "opportunity", isActive: true },
  });
  console.log(`opportunity status_definitions: ${opportunityStatuses.length}`);
  if (opportunityStatuses.length === 0) throw new Error("no opportunity statuses seeded");
  if (opportunityStatuses.some((row) => !row.semantic)) {
    throw new Error("opportunity statuses missing semantics");
  }
  const leadStatuses = await prisma.statusDefinition.findMany({
    where: { branchId: branch.id, type: "lead", isActive: true },
  });
  console.log(`lead (inquiry) status_definitions: ${leadStatuses.length}`);
  if (leadStatuses.length === 0) throw new Error("no lead statuses seeded");

  const company = await prisma.company.create({
    data: {
      branchId: branch.id,
      name: `__restructure_probe_${Date.now()}__`,
      type: "OTHER",
    },
  });

  try {
    // 2. company type filter + first-class accreditation update
    const updated = await prisma.company.update({
      where: { id: company.id },
      data: { type: "GENERAL_CONTRACTOR" },
    });
    console.log(`company type=${updated.type}`);
    const filtered = await prisma.company.count({
      where: { branchId: branch.id, type: "GENERAL_CONTRACTOR", name: company.name },
    });
    if (filtered !== 1) throw new Error("company type filter did not match probe company");
    console.log(`companies filtered by type GENERAL_CONTRACTOR: ${filtered}`);

    const accreditation = await prisma.accreditation.create({
      data: {
        branchId: company.branchId,
        companyId: company.id,
        status: "DOCUMENTS_SUBMITTED",
        submittedAt: new Date(),
      },
    });
    const updatedAccreditation = await prisma.accreditation.update({
      where: { id: accreditation.id },
      data: { status: "UNDER_REVIEW" },
    });
    console.log(
      `accreditation=${updatedAccreditation.id} status=${updatedAccreditation.status} submittedAt=${
        updatedAccreditation.submittedAt ? "set" : "missing"
      }`
    );
    const accreditationCount = await prisma.accreditation.count({
      where: { companyId: company.id, status: "UNDER_REVIEW" },
    });
    if (accreditationCount !== 1) throw new Error("accreditation status filter did not match");
    console.log(`accreditations filtered by status UNDER_REVIEW: ${accreditationCount}`);

    // 3. opportunity / inquiry reads (empty after the reset seed is fine)
    const opportunity = await prisma.opportunity.findFirst({ where: { branchId: branch.id } });
    console.log(
      opportunity ? `opportunity type=${opportunity.type}` : "no opportunities yet (ok)"
    );
    const inquiryCount = await prisma.lead.count({ where: { branchId: branch.id } });
    console.log(`lead (inquiry) rows: ${inquiryCount}`);

    // 4. document create/read/delete linked to the accreditation
    const doc = await prisma.document.create({
      data: {
        branchId: company.branchId,
        companyId: company.id,
        accreditationId: accreditation.id,
        category: "Company Profile",
        fileName: "smoke.pdf",
        fileUrl: "https://example.com/smoke.pdf",
      },
    });
    const fetched = await prisma.accreditation.findUnique({
      where: { id: accreditation.id },
      include: { documents: true },
    });
    console.log(`document created: ${doc.id}, accreditation documents: ${fetched?.documents.length}`);
    if (fetched?.documents.length !== 1) throw new Error("accreditation document link missing");
    await prisma.document.delete({ where: { id: doc.id } });
    console.log("document deleted");

    await prisma.accreditation.delete({ where: { id: accreditation.id } });
  } finally {
    await prisma.company.delete({ where: { id: company.id } });
  }
  console.log("probe company removed");

  console.log("SMOKE OK");
}

main()
  .catch((e) => {
    console.error("FAILED:", e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
