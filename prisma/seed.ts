import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../lib/prisma/client/client";
import bcrypt from "bcryptjs";
import { OPPORTUNITY_STATUS_SEED, LEAD_STATUS_SEED } from "../lib/status-seed";

function parseDatabaseUrl(url: string) {
  const u = new URL(url);
  const sslmode = u.searchParams.get("sslmode");
  return {
    host: u.hostname,
    port: parseInt(u.port) || 5432,
    database: u.pathname.replace(/^\//, ""),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    // Supabase pooler chain has a self-signed root — encrypt without CA verify;
    // local/CI Postgres with ?sslmode=disable uses plain TCP.
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  };
}

const opts = parseDatabaseUrl(process.env.DATABASE_URL!);
const pool = new pg.Pool({ ...opts });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding Coldprime CRM database...");

  // Seed branches
  const cebuBranch = await prisma.branch.upsert({
    where: { slug: "cebu" },
    update: {},
    create: { id: "branch_cebu", name: "Cebu Office", slug: "cebu", domain: "cebu.coldprime-crm.vercel.app" },
  });
  const manilaBranch = await prisma.branch.upsert({
    where: { slug: "manila" },
    update: {},
    create: { id: "branch_manila", name: "Manila Office", slug: "manila", domain: "manila.coldprime-crm.vercel.app" },
  });
  console.log(`Branches: ${cebuBranch.name}, ${manilaBranch.name}`);

  // Seed users
  // Fresh installs only — existing users are never updated (rotate via scripts/rotate-admin-password.ts)
  const seedPassword = process.env.SEED_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
  if (!seedPassword) {
    throw new Error("Set SEED_ADMIN_PASSWORD (or ADMIN_PASSWORD) in .env before running prisma/seed.ts — no default password is bundled.");
  }
  const passwordHash = await bcrypt.hash(seedPassword, 10);

  const headAdmin = await prisma.user.upsert({
    where: { email: "admin@coldprime.ph" },
    update: {},
    create: {
      email: "admin@coldprime.ph",
      name: "Head Administrator",
      password: passwordHash,
      role: "HEAD_ADMIN",
      branchId: cebuBranch.id,
    },
  });

  const cebuStaff = await prisma.user.upsert({
    where: { email: "cebu-staff@coldprime.ph" },
    update: {},
    create: {
      email: "cebu-staff@coldprime.ph",
      name: "Cebu Staff",
      password: passwordHash,
      role: "STAFF",
      branchId: cebuBranch.id,
    },
  });

  const manilaStaff = await prisma.user.upsert({
    where: { email: "manila-staff@coldprime.ph" },
    update: {},
    create: {
      email: "manila-staff@coldprime.ph",
      name: "Manila Staff",
      password: passwordHash,
      role: "STAFF",
      branchId: manilaBranch.id,
    },
  });
  console.log(`Users: ${headAdmin.email} (HEAD_ADMIN), ${cebuStaff.email} (STAFF), ${manilaStaff.email} (STAFF)`);

  // Seed status definitions for each branch
  const companyStatuses = ["Active", "Inactive", "Pending", "Prospect", "Archived"];
  const projectStatuses = [
    "Quotation", "Approved", "Installation", "Testing",
    "Commissioning", "Completed", "On Hold", "Cancelled",
  ];
  const activityTypes = [
    "Phone Call", "Email", "SMS", "Meeting", "Site Visit", "Site Inspection", "Follow-Up",
    "Quotation Sent", "Quotation Follow-Up", "Accreditation Follow-Up",
    "Data Gathering", "Other",
  ];
  const industries = [
    "General Contractor", "Architectural", "Construction",
    "Business Process Outsourcing (BPO)", "Security Systems", "Hotel",
    "Hospital", "Restaurant", "Retail", "Government", "Manufacturing",
    "Real Estate", "Education", "IT / Technology", "Healthcare", "Other",
  ];
  const allStatuses = [
    ...companyStatuses.map((s) => ({ name: s, type: "company", semantic: null as string | null, probability: null as number | null, sortOrder: 0 })),
    ...projectStatuses.map((s) => ({ name: s, type: "project", semantic: null as string | null, probability: null as number | null, sortOrder: 0 })),
    ...activityTypes.map((s) => ({ name: s, type: "activity", semantic: null as string | null, probability: null as number | null, sortOrder: 0 })),
    ...industries.map((s) => ({ name: s, type: "industry", semantic: null as string | null, probability: null as number | null, sortOrder: 0 })),
    // Opportunity pipeline stages (formerly the legacy Lead pipeline) plus
    // true Lead (Inquiry) intake statuses. Semantics/probabilities drive
    // all pipeline, win/loss and terminal logic.
    ...OPPORTUNITY_STATUS_SEED.map((s) => ({ name: s.name, type: "opportunity", semantic: s.semantic as string | null, probability: s.probability as number | null, sortOrder: s.sortOrder })),
    ...LEAD_STATUS_SEED.map((s) => ({ name: s.name, type: "lead", semantic: s.semantic as string | null, probability: s.probability as number | null, sortOrder: s.sortOrder })),
  ];

  // Seed status definitions for both branches
  for (const branch of [cebuBranch, manilaBranch]) {
    for (const status of allStatuses) {
      await prisma.statusDefinition.upsert({
        where: { branchId_name_type: { branchId: branch.id, name: status.name, type: status.type } },
        update: { semantic: status.semantic, probability: status.probability, sortOrder: status.sortOrder },
        create: {
          branchId: branch.id,
          name: status.name,
          type: status.type,
          semantic: status.semantic,
          probability: status.probability,
          sortOrder: status.sortOrder,
          isActive: true,
        },
      });
    }
  }

  await prisma.documentSequence.upsert({
    where: { key: "quote:CEC" },
    update: {},
    create: {
      id: "seq_quote_cec",
      key: "quote:CEC",
      prefix: "CEC",
      lastNumber: 757,
      padWidth: 4,
      description: "Shared Coldprime quotation number series (CEC0758+)",
    },
  });

  await prisma.documentSequence.upsert({
    where: { key: "inv:SI" },
    update: {},
    create: {
      id: "seq_inv_si",
      key: "inv:SI",
      prefix: "SI",
      lastNumber: 0,
      padWidth: 5,
      description: "Shared Coldprime sales invoice number series (SI00001+)",
    },
  });

  await prisma.documentSequence.upsert({
    where: { key: "design:DES" },
    update: {},
    create: {
      id: "seq_des_des",
      key: "design:DES",
      prefix: "DES",
      lastNumber: 0,
      padWidth: 4,
      description: "Design request sequence (DES0001+)",
    },
  });

  await prisma.documentSequence.upsert({
    where: { key: "po:PO" },
    update: {},
    create: {
      id: "seq_po_po",
      key: "po:PO",
      prefix: "PO",
      lastNumber: 0,
      padWidth: 5,
      description: "Purchasing purchase order sequence (PO00001+)",
    },
  });

  await prisma.documentSequence.upsert({
    where: { key: "srv:SRV" },
    update: {},
    create: {
      id: "seq_srv_srv",
      key: "srv:SRV",
      prefix: "SRV",
      lastNumber: 0,
      padWidth: 4,
      description: "Service ticket sequence (SRV0001+)",
    },
  });

  // Seed default branch profile settings leaving PCAB, VAT TIN, SEC Reg, and Terms blank
  for (const branch of [cebuBranch, manilaBranch]) {
    await prisma.branchProfile.upsert({
      where: { branchId: branch.id },
      update: {},
      create: {
        id: `bp_${branch.id}`,
        branchId: branch.id,
        letterheadName: `Coldprime HVAC & IAQ Solutions (${branch.name})`,
        city: branch.name,
        termsTitle: "Terms and Conditions",
        termsItems: [],
        discountApprovalEnabled: false,
        maxAutoDiscountBps: 2500,
        minAutoMarginBps: 1500,
        poApprovalThreshold: 500000,
        approverRole: "HEAD_ADMIN",
      },
    });
  }

  console.log("Seeded reference data for both branches");
  console.log("Seeding complete!");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
