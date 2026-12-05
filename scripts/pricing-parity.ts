// Private legacy-parity harness for the CEC0622 workbook.
//
// The real workbook and its centavo-level snapshot must never be committed.
// Generate a private JSON file outside the repo:
//
//   {
//     "profile": { ...PricingProfile },
//     "lines": [ ...QuoteLine ],
//     "expected": {
//       "internalTotal": "...",
//       "clientTotalBeforeDiscount": "...",
//       "netExclusive": "...",
//       "vat": "...",
//       "grossInclusive": "..."
//     }
//   }
//
// Then run: npx tsx scripts/pricing-parity.ts path/to/private-fixture.json
// The script forces legacy-unrounded mode; production mode deliberately differs.

import fs from "node:fs";
import { priceQuote } from "../lib/pricing/engine";
import { validateQuote } from "../lib/pricing/linter";
import type { PricingProfile, QuoteLine } from "../lib/pricing/types";

interface ParityFixture {
  profile: PricingProfile;
  lines: QuoteLine[];
  expected: Partial<Record<keyof ReturnType<typeof priceQuote>["totals"], string>>;
}

function main(): void {
  const file = process.argv[2] ?? process.env.PRICING_PARITY_FIXTURE;
  if (!file) {
    console.error("Usage: npx tsx scripts/pricing-parity.ts <private-fixture.json>");
    process.exit(2);
  }

  let fixture: ParityFixture;
  try {
    fixture = JSON.parse(fs.readFileSync(file, "utf8")) as ParityFixture;
  } catch (error) {
    console.error(`Cannot read private fixture: ${error instanceof Error ? error.message : error}`);
    process.exit(2);
  }

  const profile: PricingProfile = { ...fixture.profile, roundingMode: "legacy-unrounded" };
  const result = priceQuote({ profile, lines: fixture.lines });
  const findings = validateQuote({ profile, lines: fixture.lines });
  const blocking = findings.filter((finding) => finding.blocking);

  let failed = false;
  for (const [key, expected] of Object.entries(fixture.expected)) {
    const actual = result.totals[key as keyof typeof result.totals];
    if (actual !== expected) {
      failed = true;
      console.error(`${key}: expected ${expected}, got ${actual}`);
    }
  }

  if (blocking.length > 0) {
    failed = true;
    for (const finding of blocking) {
      console.error(`${finding.code}: ${finding.message}`);
    }
  }

  if (failed) {
    console.error("PARITY FAILED");
    process.exit(1);
  }

  console.log(
    `PARITY OK (${fixture.lines.length} lines, engine ${result.engineVersion}, profile ${result.profileHash})`
  );
}

main();
