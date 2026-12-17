import "dotenv/config";
import { OPPORTUNITY_STATUS_SEED, LEAD_STATUS_SEED, type StatusSeed } from "../lib/status-seed";

const raw = process.env.DATABASE_URL!;
const url = new URL(raw);
url.searchParams.delete("sslmode");
process.env.DATABASE_URL = url.toString();

// Seeds the branch status definitions for both the Opportunity pipeline
// (type "opportunity") and true Lead inquiries (type "lead"), including
// semantics and probabilities. Idempotent upsert on branchId+name+type.
// Usage:
//   npx tsx scripts/seed-lead-statuses.ts
async function main() {
  const { prisma } = await import("../lib/prisma");

  const branches = await prisma.branch.findMany({ select: { id: true, name: true } });
  if (branches.length === 0) throw new Error("No branches found");

  const groups: { type: "opportunity" | "lead"; rows: StatusSeed[] }[] = [
    { type: "opportunity", rows: OPPORTUNITY_STATUS_SEED },
    { type: "lead", rows: LEAD_STATUS_SEED },
  ];

  let created = 0;
  let updated = 0;
  for (const branch of branches) {
    for (const group of groups) {
      for (const row of group.rows) {
        const found = await prisma.statusDefinition.findFirst({
          where: { branchId: branch.id, type: group.type, name: row.name },
          select: { id: true },
        });
        if (found) {
          await prisma.statusDefinition.update({
            where: { id: found.id },
            data: {
              semantic: row.semantic,
              probability: row.probability,
              sortOrder: row.sortOrder,
              isActive: true,
            },
          });
          updated++;
          continue;
        }
        await prisma.statusDefinition.create({
          data: {
            branchId: branch.id,
            type: group.type,
            name: row.name,
            semantic: row.semantic,
            probability: row.probability,
            sortOrder: row.sortOrder,
            isActive: true,
          },
        });
        created++;
      }
    }
  }

  await prisma.$disconnect();
  console.log(`DONE: ${created} created, ${updated} updated`);
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
