# PHASE REPORT — Phase 3a: Quotation Pricing Engine

Release: R1 (Revenue spine) · Cut line: Phases 0–6
Status: **BUILT — pure library, CI green on main.** No deploy, no database change, no UI.
Created: 2026-12-05 · Updated: 2026-12-05
Authority: `docs/DECISIONS.md` §9 (I-2 resolved 2026-12-05) and C-12.

## Scope

Phase 3a is the pure pricing library described in C-12 and D5. It has no DB, Prisma, React or Next imports and no dependency on Phase 0 or Phase 1.

| Area | Delivered |
|---|---|
| Contract and validation | `lib/pricing/types.ts` — Zod schemas, `PricingProfile`, `QuoteLine`, output types, engine version `3a.1.0` |
| Money arithmetic | `lib/pricing/decimal.ts` — bigint coefficient + scale, half away from zero, exact decimals, no binary floats |
| Engine | `lib/pricing/engine.ts` — `priceQuote({ lines, profile })`, equipment gross-up, markups, discounts, VAT, ordering, section subtotals, amount in words |
| Rule resolution | `lib/pricing/rules.ts` — effective-dated equipment rules, brand/vendor specificity, price-book precedence |
| Linter | `lib/pricing/linter.ts` — `L-01`–`L-18`, blocking/warning/advisory, tie-outs, capacity advisories |
| DTOs | `lib/pricing/dto.ts` — client projection excludes cost/margin/vendor-discount/price-book fields; internal projection is explicit |
| Hash | `lib/pricing/hash.ts` — deterministic profile hash for snapshots and L-15 |
| Fixture | `lib/pricing/fixtures/synthetic-quote.ts` — 40 synthetic lines covering every branch |
| Private parity | `scripts/pricing-parity.ts` — reads a private JSON snapshot outside the repo; forces `legacy-unrounded` |
| Tests | `lib/pricing/decimal.test.ts`, `engine.test.ts`, `linter.test.ts` |

## Rules implemented

- **Rounding (A1):** production mode `centavo-per-line`; round internal unit cost, internal line total, client unit price, client line total, then discount; totals sum rounded lines. VAT is computed once on the net total and rounded. Legacy-unrounded mode is test-only.
- **Discount controls (A3):** client discount applies to equipment material only; `Apply client discount` gates both the per-line discount and the extra lump-sum discount. Labor and non-equipment materials are never discounted.
- **Equipment pricing:** `SRP = internal ÷ (1 − vendor discount)`; client discount is a separate `LESS DISCOUNT` total.
- **Markups:** category material/labor basis points; `A. EQUIPMENT` defaults to 0% material / 60% labor in the fixture. Line override is material/labor markup only.
- **Price book (C5):** vendor net price overrides the equipment-type table; type table is the fallback; brand/vendor rules take precedence; expired entries raise L-17 and are not used.
- **VAT:** always computes ex-VAT, VAT and VAT-inclusive totals; `vatDisplayMode` controls the headline. VAT is not computed per line.
- **Ordering:** section order → category order → first appearance of section/category/subcategory → source order; section subtotals.
- **Amount in words:** peso/centavo wording matching the workbook pattern (`... Pesos and ... Centavos`).
- **Linter:** `L-01` roll-up, `L-02` section/category/description, `L-03` equipment type, `L-04` text numbers, `L-05` qty/no price (warning), `L-06`/`L-07`/`L-13` capacity advisories, `L-08`–`L-11` tie-outs, `L-12` below-cost, `L-14` unit mismatch, `L-15` profile drift, `L-16` negative margin, `L-17` expired price, `L-18` supplier/lead time.

## Test evidence

- CI run **47481866763** (run #21) on commit **`5c1a496`**: **success** (`https://github.com/opticoreph2026-cell/coldprime-crm/actions/runs/47481866763`).
- `npm test`: **103/103 passing** (11 files), including **32** pricing tests.
- `npx tsc --noEmit`: clean.
- `npm run lint`: 0 errors, 5 pre-existing warnings in `lib/outbox.test.ts`.
- Synthetic fixture (production centavo mode):
  - internal total `2,457,841.21`
  - client before discount `4,467,870.17`
  - total discount `867,045.98`
  - net exclusive `3,600,824.19`
  - VAT `432,098.90`
  - gross inclusive `4,032,923.09`
  - margin `1,142,982.98`
- Same fixture in `legacy-unrounded` mode: net `3,600,822.97`, VAT `432,098.76`, gross `4,032,921.73`. This is the intended production deviation and the parity target for the private workbook.
- Linter returns no findings on the synthetic fixture.
- DTO test asserts the client projection does not contain `internalMaterial`, `vendorDiscount` or `margin`.

## Private CEC0622 parity

`scripts/pricing-parity.ts` is deliberately data-free. It accepts a private JSON snapshot with `profile`, `lines` and `expected` totals, forces `legacy-unrounded`, and compares to the centavo:

```text
npx tsx scripts/pricing-parity.ts path/to/private-cec0622-fixture.json
```

The real workbook, its figures and the snapshot stay outside the repo. CI runs only the synthetic fixture. Evidence from the private run is recorded here when Julius provides/authorises it; it is not committed.

## Linter mapping verification

Julius's assumption is confirmed: in `Checks` row order, checks **6, 7 and 13** are the 1,700-line capacity, 2,200 display-row and 15-section/category checks. They are advisory in the CRM. `L-05` (qty 0 / no price) remains warning-only. `L-08`–`L-11` are the blocking tie-outs.

## Not in Phase 3a

Database models/migrations, item master, persisted price-book tables, importer UI/Excel grid paste, quotation builder, PDF renderer, approvals, issue/send freeze, `DocumentSequence` allocation, and the full procurement tie-out (`L-11` is evaluated only when a procurement total is supplied). Those are Phase 3b/4/5 or Phase 1a.

## Gate status

- Phase 3a is a pure library and is merged behind CI (run 47481866763 on `5c1a496`); **nothing deploys**.
- Phase 0 is **closed / confirmed (2026-12-15)**: CI is green (latest #44, `7fd1034`, both jobs including `backup-smoke`; 153/153 tests); the C-19 backup pipeline is live with production run #2 (and post-migration run #3) green; passphrase escrow is complete; `019_repair_constraints.sql` is applied with live schema audit **0 drift**; and `UI_AUDIT.md`/`DATA_AUDIT.md` are signed off. No staging deploy is required (C-14).
- Phase 1a is **NOT MET** (permission sets, app visibility, executable access matrix, `tests/access/`, Opportunity registry/pages). Phase 1b is **CONDITIONALLY ACCEPTED** (C-17). Neither is waived.
- Phase 2 remains blocked until Phase 1a remediation passes (Phase 0 is confirmed).
- Phase 4 remains **blocked** until Phase 1a passes.
- C-13 **accepted 2026-12-05**: private `legacy-unrounded` parity + synthetic CI goldens + documented production deviation. The private parity harness follows that approach.
- I-11 **resolved 2026-12-05:** next document-control number is **CEC0758** (last issued CEC0757); the last number is configurable in Setup; one shared `CEC` series at launch. The engine already accepts the quote number as input; allocation is Phase 1a/3b.

## Next

1. ~~Run CI on `main`; record the run id.~~ Done: run **47481866763** (run #21) on `5c1a496` is green.
2. ~~Julius reviews this report and confirms C-13 / 75% labor intent.~~ **CONFIRMED 2026-12-05:** C-13 accepted; 75% labor is intentional. Numbering is resolved: next is CEC0758.
3. Phase 3a is complete as a library. Do not start Phase 3b/4 or Phase 2 until the gate conditions in C-12 are met.
