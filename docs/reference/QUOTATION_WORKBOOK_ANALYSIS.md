# Quotation Workbook Analysis — CEC0622 (sanitized reference)

- **Source:** `CEC0622_Cebu_Doctors_Quotation_Automated.xlsx` (received 2026-12-05)
- **Purpose:** reference for the Phase 3 quotation/pricing engine (inputs I-1 and I-2)
- **Workbook:** 11 sheets, 708 BOQ lines, one client quotation + one internal costing quotation, procurement summaries, costing simulation, terms, validation checks
- **Status:** I-1 received (1 of 2–3 requested samples); I-2 **RESOLVED** 2026-12-05 — Julius answered the pricing, rounding, numbering, linter and fixture questions. The engine rules below are now the Phase 3a contract.
- **Revision 2026-12-05:** corrected rounding (the workbook does not round lines), quote-number format (`CEC0622` fits `CEC` + 4 digits), B24/B25 gating, linter mapping, item-master grouping and fixture policy.
- **Confidentiality:** the source workbook contains real customer and pricing data and is **not committed** (master operating rule 11). This repository version records the **rules, structure and validation logic only**; client identity, peso amounts, bank details and signatory names are withheld. The full figure-level analysis is kept with the source workbook outside the repo.

---

## 1. Workbook map

| Sheet | Role |
|---|---|
| `Guide` | Colour/workflow instructions; add/delete/rename rules |
| `Inputs` | Project header, VAT mode/rate, discount switches, equipment discount table, category mark-up table, sections/floors, units and sub-category lists |
| `BOQ` | Single data-entry sheet: one row per line item (1,700-line capacity) |
| `Quote Client` | Printable client quotation (10 columns, section subtotals, discount/VAT totals, amount in words) |
| `Quote Internal` | Same layout with internal/vendor prices — "CONFIDENTIAL (NOT FOR CLIENT)" |
| `Proc - Equipment` | Purchasing summary grouped by equipment description + unit, with supplier/lead time |
| `Proc - Materials` | Purchasing summary grouped by material description + unit |
| `Costing` | Internal margin/opex/tax/VAT/contingency simulation + crew budget |
| `Terms` | 12-section Terms & Conditions, bank details, signatories |
| `Checks` | 13 workbook health checks; all must be OK before sending |
| `Engine` | Hidden calculation engine — quotations, procurement and costing all read from it |

**Flow:** `Inputs` + `BOQ` → `Engine` → `Quote Client` / `Quote Internal` / `Proc-*` / `Costing` / `Checks`.

---

## 2. Quotation header fields (`Inputs` B5–B19)

The header block carries:

| Field | Notes |
|---|---|
| Customer, Address | Company name and billing address |
| Attention, position | Contact person and title |
| Contact | Optional phone/email |
| Project, Location | Project name and site address (may differ from billing address) |
| Subject | Free text; uppercased on the quote |
| Quotation No. | Free text in Excel; CRM must use the configured series (`CEC` + 4 digits, revisions `Rev n` — spec §12). `CEC0622` **does** fit the series; allocation moves to `DocumentSequence` (Phase 3b/1a). |
| Date | Issue date |
| Salutation / Intro | Editable greeting and opening paragraph |
| Prepared by, Checked by, Approved by | Name + title; printed on the Terms page |

---

## 3. Pricing rules (I-2 draft)

The workbook stores unrounded doubles and displays 2 decimals. The only `ROUND()` calls in the calculation path are the `Checks` comparisons and `Engine!AW2/AW4` (amount in words). Production deliberately adds **centavo-per-line** rounding; `legacy-unrounded` mode exists only for workbook parity. See §11 for the exact order.

### 3.1 Equipment lines

Equipment is priced by **grossing up the internal (vendor net) cost** using the vendor discount, then showing a **separate client discount line**:

```
Client unit material (SRP) = Internal unit material / (1 − Vendor discount %)
Client material total      = Qty × Client unit material
Client discount amount     = Client material total × Client discount %
Net equipment price        = Client material total − Client discount amount
```

The `LESS DISCOUNT` line is the sum of all equipment-line discount amounts. Labor is **not** discounted, and neither is non-equipment material. In production, round the unit SRP and the line material total to centavos first, then `round(rounded material × client %)`. A vendor price-book net price overrides the equipment-type table when present.

| Equipment type | Vendor discount | Client discount | Net multiplier on internal material |
|---|---:|---:|---:|
| VRV | 60% | 40% | 1.50× |
| SPLIT - RA | 45% | 25% | 1.3636× |
| SPLIT - SA | 40% | 20% | 1.3333× |
| WINDOW | 30% | 20% | 1.1429× |

Synthetic worked example (SPLIT-RA, internal unit cost 100.00):

```
SRP = 100.00 / (1 − 0.45) = 181.82
LESS DISCOUNT = 181.82 × 25% = 45.45
Net material = 136.36
```

If an equipment type is missing from the table, the line is flagged (`Equip type not in list`) and falls back to the category material mark-up.

### 3.2 Materials and labor lines

```
Client unit material = Internal unit material × (1 + Category material mark-up %)
Client unit labor    = Internal unit labor    × (1 + Category labor mark-up %)
Line total           = Qty × (Client material + Client labor)
```

Category table (defaults used in the sample):

| Category | Material | Labor | Notes |
|---|---:|---:|---|
| General Requirements | 50% | 60% | |
| A. EQUIPMENT | 0% | 60% | equipment uses the equipment table instead |
| B. REFRIGERANT PIPES | 50% | 60% | |
| C. ELECTRICAL WORKS | 50% | 60% | |
| D. DRAIN LINE | 50% | 60% | |
| E. CONSUMABLES, HANGER & BRACKET SUPPORT | 50% | 60% | |
| F. TESTING AND COMMISSIONING | 50% | 60% | |
| G. MISCELLANEOUS | 50% | 60% | |
| H. EQUIPMENT HAULING | 50% | 60% | |
| DUCTING WORKS | 50% | 60% | |

### 3.3 Discount and VAT

- **Client discount switch:** `Apply client discount = Yes/No`. When off, the SRP is shown without the `LESS DISCOUNT` line, **and the extra lump-sum discount is also off** — workbook `P3676 = IF(Apply_Disc="Yes", -(SUM(Q)+Extra_Disc), 0)`.
- **Extra lump-sum discount (PHP):** optional, inside the same `IF` as the per-line equipment discount.
- **VAT rate:** 12% (editable). Compute VAT **once on the net total after discount**, then round; never per line.
- **Client total display:**
  - `VAT Exclusive` → print `GRAND TOTAL (VAT EXCLUSIVE)` only; no VAT line.
  - `VAT Inclusive` → print `NET TOTAL (VAT EXCLUSIVE)`, `ADD: VAT (12%)`, then `GRAND TOTAL (VAT INCLUSIVE)`.
- The CRM stores **both** VAT-exclusive and VAT-inclusive amounts on every quote. The PDF display mode is per quote: **Exclusive (default), Inclusive, or Both**.
- Totals only print when at least one line exists; the discount line only prints when the discount is non-zero.

### 3.4 Ordering and layout

- Lines are sorted by **section order → category order → first appearance of the (section, category, subcategory) key → source row**. Section and category orders come from the `Inputs` lists; sub-category order is the first occurrence in the BOQ.
- Quote output shows section headers, category headers (`A. EQUIPMENT`, …), optional sub-category headers, and a **subtotal after each section**.
- Client quote columns: `ITEM NO. | AREA SERVED | DESCRIPTION | QTY | UNIT | MATERIAL COST | TOTAL MATERIAL COST | LABOR | TOTAL LABOR COST | TOTAL COST`.
- Internal quote uses the same 10 columns with internal prices.
- Limits in Excel: 1,700 BOQ lines, 2,200 quote display rows, 15 sections/categories. The CRM has no such limits; these checks become advisory or are retired (L-06/L-07/L-13).

---

## 4. Validation result (figures withheld)

- 708 BOQ lines: 316 equipment lines, 392 material/labor lines.
- 9 sections: General Requirements, Lower Ground, Upper Ground, Second, Third, Fourth, Fifth, Roof Deck, Ducting.
- 10 categories: General Requirements, A–H, Ducting Works.
- All 708 lines pass the workbook `Checks` sheet (`OK`).
- Engine totals, client quote totals, internal quote totals, section subtotals and procurement totals all tie out to the workbook's own checks.
- The full centavo-level totals are retained with the source workbook and will be used as a private golden-test fixture outside the repo. Production per-line rounding will differ from the workbook's unrounded totals; `legacy-unrounded` mode is what reproduces the workbook to the centavo.

---

## 5. Costing simulation (`Costing`)

Internal model on top of the net contract price:

| Assumption | W/o supporting docs | W/ supporting docs |
|---|---:|---:|
| Equipment cost counted | 0% | 100% |
| Materials cost counted | 20% | 100% |
| Labor cost counted | 75% | 75% |
| Representation | 2% of contract | 2% of contract |
| Opex | 8% of contract × 30% project share | same |
| Income tax | 25% | 25% |
| Contingency | 2% of contract | 2% of contract |
| VAT payable treated as cost | Yes | Yes |

> **Tax/BIR flag — do not automate the "without supporting docs" scenario.** It assumes only 20% of material and 0% of equipment costs are supported, which materially understates input VAT and overstates net income. The CRM implements the **with-supporting-docs** model by default; scenario rows remain editable. If the without-docs scenario is retained, keep it admin-only, clearly labelled, and never use it for client-facing documents.

> **75% labor:** both columns use `0.75`, labelled "Labor cost counted %" and carried from the 2026-11-05 costing. Julius confirmed **75% is intentional** (2026-12-05). Seed it as an **editable scenario default** with that provenance, not fixed logic; it never affects client pricing.

**Crew budget:** the workbook compares a crew budget against BOQ labor, leaving labor headroom for subcon margin. The exact figures are withheld here.

---

## 6. Procurement outputs

| Summary | Line groups |
|---|---:|
| Equipment | 89 |
| Materials & consumables | 167 |
| **Combined** | **256** |

- Workbook grouping key: `description + unit` across all floors.
- CRM grouping key: **item-master ID**. The importer fuzzy-matches to the item master with human confirmation; unmatched lines stay free text and are flagged. This is Phase 3b/4, not Phase 3a.
- Equipment summary also carries `Equipment Type`.
- `Supplier` and `Lead Time` columns exist but are **blank for all 708 lines** in this sample — vendor price lists (I-6) are still required.

---

## 7. Terms & Conditions inventory (`Terms`)

1. Payment Terms (bank transfer / dated check; PO + approved quotation; clearing before delivery; full settlement before release; prices ex-VAT; equipment 50% down / 50% one month before delivery; installation 20% down / 80% progress billing)
2. Delivery Terms (4 months from confirmed PO; delivery at site; indicative timelines; special handling/storage charges)
3. Validity of Quotation (30 calendar days; repricing after validity; revised quote for scope changes)
4. Warranty Terms (manufacturer policy; exclusions; 12 months parts/services or 18 months from invoice; 5 years compressor; 3 years outdoor PCB for RA/SA inverter)
5. Installation Conditions (site readiness, electrical/drainage/access, delays, commissioning after stable power)
6. Change Orders / Additional Charges
7. Cancellation Policy (restocking, custom items non-cancellable, mobilization/rebooking)
8. Limitation of Liability
9. Force Majeure
10. Confidentiality
11. Exclusions (mechanical/electrical/masonry/plumbing/ducting/carpentry/painting; lifting above 6 ft; permits; restoration; dismantling; site rectification)
12. Client Acceptance (signed PO/WO = acceptance)

**Bank details:** present in the workbook; store them in Setup per branch, never in the repo.

**Letterhead:** the workbook embeds the company letterhead (logo, Makati and Cebu offices, phone numbers, email, VAT TIN, website). Reuse is subject to Julius's approval; the CRM should render it from branch settings, not from a committed image containing live details.

---

## 8. Validation rules (`Checks`)

The workbook blocks sending unless all checks pass. These become `L-01`–`L-13` in sheet order, with `L-14`–`L-18` added from the spec:

| Rule | Workbook check | Meaning | CRM severity |
|---|---|---|---|
| L-01 | 1 | BOQ lines with any problem (roll-up) | Error roll-up |
| L-02 | 2 | Section/category not in list; missing description | Error |
| L-03 | 3 | Equipment type missing or not in list | Error |
| L-04 | 4 | Number entered as text | Error |
| L-05 | 5 | Qty 0 or no price | **Warning only** |
| L-06 | 6 | 1,700-line engine capacity | Advisory / retired |
| L-07 | 7 | 2,200 quotation display rows | Advisory / retired |
| L-08 | 8 | Internal quote items vs BOQ total | Blocking tie-out |
| L-09 | 9 | Client quote items vs BOQ total | Blocking tie-out |
| L-10 | 10 | Client subtotals vs items | Blocking tie-out |
| L-11 | 11 | Procurement vs BOQ material cost | Blocking tie-out (Phase 3b/4) |
| L-12 | 12 | Client price below internal cost | Error/warning |
| L-13 | 13 | 15 section/category entries | Advisory / retired |
| L-14 | spec | Unit mismatch | Error |
| L-15 | spec | Rate drift (stale markup/discount) | Error |
| L-16 | spec | Negative margin | Warning/error, threshold later |
| L-17 | spec | Expired price | Warning/error |
| L-18 | spec | Missing supplier/lead time | Warning |

**CRM implication:** implement the same checks, but with errors blocking issue/send and warnings requiring acknowledgement. The Excel capacity checks are advisory or retired; the CRM has no 1,700/2,200/15 limits.

---

## 9. Mapping to the CRM (Phase 3)

| Workbook concept | CRM entity / rule |
|---|---|
| `Inputs` header | `Quotation` header (company, contact, project, location, subject, number, date, validity, signatories, VAT mode, discount mode) |
| Equipment discount table | `EquipmentTypeDiscount` (type, vendor %, client %, effective dates) |
| Category mark-up table | `CategoryMarkup` (category, material %, labor %, show row, is equipment) |
| Sections/floors | `QuotationSection` (order, title, show header, subtotal label, work group) |
| `BOQ` line | `QuotationLine` (section, category, subcategory, area, description, qty, unit, equipment type, internal material/labor unit cost, supplier, lead time, item-master link; validation status). **Inputs only** — client prices are computed by the engine. |
| Totals block | `QuotationTotals` snapshot frozen at issue (internal totals, client before discount, discount, net, VAT-exclusive, VAT, VAT-inclusive, amount in words, engine version/profile hash) |
| `Quote Client` / `Quote Internal` | PDF renderers over the same data; internal PDF watermarked "CONFIDENTIAL" |
| `Proc - Equipment` / `Proc - Materials` | Procurement summary views grouped by description + unit |
| `Costing` | `CostingScenario` (assumptions + results), admin-only; default to with-supporting-docs |
| `Terms` | `TermsTemplate` per branch + `BankAccount` + signatories |
| `Checks` | `QuotationValidation` results; block send on errors |
| Revisions | Not in the workbook — CRM must add `revisionNumber`, reason, and immutable sent snapshots |

**Rules that must be configurable, not hard-coded:** equipment vendor/client discounts, category mark-ups, VAT rate/mode, discount switch/extra discount, validity days, payment/delivery terms, quote numbering, signatories, bank accounts, terms text, and rounding/words behaviour.

---

## 10. Resolved questions (I-2, 2026-12-05) and remaining inputs

**Resolved by Julius:**

1. **Equipment discount table:** the four pairs are current — VRV 60/40, SPLIT-RA 45/25, SPLIT-SA 40/20, WINDOW 30/20 — effective-dated per equipment type, with optional brand/vendor override. Vendor price-book net price wins over the type table.
2. **Mark-ups:** 50% material / 60% labor defaults; `A. EQUIPMENT` 0% material / 60% labor. Org defaults are snapshotted per quote.
3. **Costing scenarios:** editable rows; default with-supporting-docs; do not seed without-docs as built-in logic; visible only with cost-view capability.
4. **Quote numbering:** `CEC` + 4 digits; `CEC0622` fits; revisions `Rev n`.
5. **Rounding:** centavo-per-line production mode, half away from zero, integer centavos/exact decimals; legacy-unrounded mode for workbook parity.
6. **Defaults:** kept as quote/branch settings; 30-day validity, 4-month delivery, 50/50 equipment and 20/80 installation terms are configurable.
7. **Discount line:** equipment material only; never labor or non-equipment material; extra discount gated by B24.
8. **I-6:** Daikin, Everest/Unifresh and Hisense are only a seed list; Procurement will enter all vendors/products. Build bulk import with preview, confirmation, validity and duplicate detection; no hard-coded vendors.
9. **I-3:** T&Cs 1–12 seed verbatim as a versioned Setup template; PCAB/TIN/bank/signatories per branch in Setup.
10. **PDF layout:** still needed; the issued client PDF is part of I-1/I-3.
11. **I-4:** approval thresholds still pending; `UNCONFIRMED` placeholders block Phase 5 only.
12. **VAT display:** store both VAT-exclusive and VAT-inclusive; PDF option per quote is Exclusive (default), Inclusive, or Both.

**Still open:**

- **Resolved 2026-12-05:** document-control series continues at **CEC0758** (last issued CEC0757); the last number is configurable in Setup; one shared `CEC` series at launch, with per-branch series configurable later.
- **Resolved 2026-12-05:** the **75% labor-counted** scenario value is intentional and stays an editable default.
- **Resolved 2026-12-05:** **C-13 accepted** — private legacy parity + synthetic CI goldens + documented production deviation.
- I-1: 1–2 more quotations including a revision, plus the issued client PDF.
- I-3: PCAB/registration per branch and the client PDF layout.
- I-6: structured vendor price lists.

---

## 11. Arithmetic and rounding specification (Phase 3a contract)

Production mode is `centavo-per-line`; `legacy-unrounded` is test-only parity with this workbook. All money is integer centavos or exact decimal; no binary floats. Rounding is half away from zero (Excel `ROUND`), not banker's rounding.

1. **Internal unit costs:** round to centavos.
2. **Internal line amounts:** `round(qty × rounded unit)`; line internal total = material + labor.
3. **Client unit prices:** round SRP/markup to centavos.
4. **Client line amounts:** `round(qty × rounded unit)`.
5. **Equipment discount:** `round(rounded line client material × client discount %)`; equipment lines only.
6. **Line total before discount:** client material + client labor.
7. **Totals:** sum the rounded lines; do not re-round the sum.
8. **Extra discount:** included only when `Apply client discount = Yes`.
9. **Net total:** client total before discount − total discount.
10. **VAT:** `round(net total × VAT rate)`, once, on the net total.
11. **VAT-inclusive:** net total + VAT.

Workbook evidence for the ordering: `Engine!L5` grosses up equipment material; `Engine!M5 = E5*L5`; `Engine!Q5 = M5*AB5`; `Engine!P3676 = IF(Apply_Disc="Yes", -(SUM(Q)+Extra_Disc), 0)`; `Engine!P3677 = P3675+P3676`; `Engine!P3678 = P3677*VAT_Rate`; `Engine!P3679 = P3677+P3678`. The workbook does not round these cells; production adds steps 1–5.

---

## 12. Input register impact

| ID | Previous | New status |
|---|---|---|
| I-1 | BLOCKED | **PARTIAL (2026-12-05)** — 1 workbook received and analysed; request 1–2 more quotations incl. a revised quote and the issued client PDF |
| I-2 | BLOCKED | **RESOLVED (2026-12-05)** — rules, rounding, numbering, linter mapping and fixture policy confirmed; Phase 3a contract recorded in `docs/DECISIONS.md` §9 |
| I-3 | BLOCKED | **PARTIAL (2026-12-05)** — T&Cs 1–12, bank details, signatories and letterhead found; PCAB/registration per branch still missing |
| I-6 | BLOCKED (default allowed) | **PARTIAL (2026-12-05)** — vendor quotation PDFs for the Cebu project are available locally; still need structured price lists and other vendors |
