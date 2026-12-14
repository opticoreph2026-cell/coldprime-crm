export {};

import "dotenv/config";
import { performance } from "node:perf_hooks";
import { Pool } from "pg";
import {
  buildCsvContent,
  groupRowsByStage,
  resolveVisibleColumnKeys,
  sortRowsBy,
} from "../lib/list-view";

const ROW_COUNT = 50_000;
const STAGES = [
  "New",
  "Contacted",
  "Documents Submitted",
  "Under Review",
  "Accredited",
  "Quotation Sent",
  "Negotiation",
  "Won",
];

type SynthRow = {
  id: string;
  name: string;
  region: string;
  status: string;
  estimatedValue: number;
  updatedAt: Date;
};

function generateRows(count: number): SynthRow[] {
  const rows: SynthRow[] = new Array(count);
  const regions = ["NCR", "REGION_VII", "REGION_IVA", "REGION_XI"];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    rows[i] = {
      id: `row_${i}`,
      name: `Coldprime Client ${(i * 7919) % count} Corp`,
      region: regions[i % regions.length],
      status: STAGES[i % STAGES.length],
      estimatedValue: ((i * 1337) % 5_000_000) + 50_000,
      updatedAt: new Date(now - (i % 365) * 86_400_000),
    };
  }
  return rows;
}

async function runDbProbe() {
  if (!process.env.DATABASE_URL) {
    console.log("DB probe skipped (DATABASE_URL not set).");
    return;
  }
  const u = new URL(process.env.DATABASE_URL);
  const sslmode = u.searchParams.get("sslmode");
  u.searchParams.delete("sslmode");
  const pool = new Pool({
    connectionString: u.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  });
  try {
    const t0 = performance.now();
    const res = await pool.query(
      `EXPLAIN ANALYZE SELECT id, name, status, accreditation_status
       FROM companies
       WHERE deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT 50`
    );
    const ms = (performance.now() - t0).toFixed(2);
    console.log(`Live DB paged companies query roundtrip: ${ms} ms`);
    for (const r of res.rows.slice(0, 4)) {
      console.log(`  ${r["QUERY PLAN"]}`);
    }
  } finally {
    await pool.end();
  }
}

async function main() {
  console.log(`Benchmarking ListView engine with ${ROW_COUNT.toLocaleString()} rows...`);
  const tGen0 = performance.now();
  const rows = generateRows(ROW_COUNT);
  const tGenMs = performance.now() - tGen0;

  const tFilter0 = performance.now();
  const filtered = rows.filter((r) => r.region === "REGION_VII" && r.estimatedValue >= 500_000);
  const tFilterMs = performance.now() - tFilter0;

  const tSort0 = performance.now();
  const sorted = sortRowsBy(filtered, "estimatedValue", "desc", (r, k) => r[k as keyof SynthRow]);
  const tSortMs = performance.now() - tSort0;

  const tKanban0 = performance.now();
  const buckets = groupRowsByStage(filtered, STAGES, (r) => r.status);
  const tKanbanMs = performance.now() - tKanban0;

  const tCols0 = performance.now();
  const visible = resolveVisibleColumnKeys(
    ["name", "region", "status", "estimatedValue", "updatedAt", "actions"],
    ["name", "actions"],
    ["name", "status", "estimatedValue"]
  );
  const tColsMs = performance.now() - tCols0;

  const tCsv0 = performance.now();
  const csv = buildCsvContent(
    ["Name", "Region", "Status", "Value"],
    sorted.slice(0, 500).map((r) => [r.name, r.region, r.status, r.estimatedValue])
  );
  const tCsvMs = performance.now() - tCsv0;

  console.log(`  Generated ${rows.length.toLocaleString()} rows: ${tGenMs.toFixed(2)} ms`);
  console.log(`  Filter (region+value -> ${filtered.length.toLocaleString()} rows): ${tFilterMs.toFixed(2)} ms`);
  console.log(`  Numeric sort (${sorted.length.toLocaleString()} rows): ${tSortMs.toFixed(2)} ms`);
  console.log(`  Kanban stage grouping (${buckets.length} stages): ${tKanbanMs.toFixed(2)} ms`);
  console.log(`  Column visibility resolution (${visible.length} cols): ${tColsMs.toFixed(2)} ms`);
  console.log(`  CSV export (500 rows, ${csv.length} bytes): ${tCsvMs.toFixed(2)} ms`);

  if (process.argv.includes("--db")) {
    await runDbProbe();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
