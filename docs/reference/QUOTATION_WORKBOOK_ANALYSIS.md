# Quotation Workbook Analysis — CEC0622 (sanitized reference)

- **Source:** `CEC0622_Cebu_Doctors_Quotation_Automated.xlsx` (received 2026-12-05)
- **Purpose:** reference for the Phase 3 quotation/pricing engine (inputs I-1 and I-2)
- **Workbook:** 11 sheets, 708 BOQ lines, one client quotation + one internal costing quotation, procurement summaries, costing simulation, terms, validation checks
- **Status:** I-1 received (1 of 2–3 requested samples); I-2 pricing rules extracted — **pending Julius sign-off**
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
| Quotation No. | Free text in Excel; CRM must use the configured series (`CEC` + 4 digits, revisions `Rev n` — spec §12) |
| Date | Issue date |
| Salutation / Intro | Editable greeting and opening paragraph |
| Prepared by, Checked by, Approved by | Name + title; printed on the Terms page |

---

## 3. Pricing rules (I-2 draft)

All monetary results are rounded to 2 decimals at the end; the amount in words uses pesos and centavos.

### 3.1 Equipment lines

Equipment is priced by **grossing up the internal (vendor net) cost** using the vendor discount, then showing a **separate client discount line**:

```
Client unit material (SRP) = Internal unit material / (1 − Vendor discount %)
Client discount amount      = Client material total × Client discount %
Net equipment price         = Client material total − Client discount amount
```

The `LESS DISCOUNT` line is the sum of all equipment-line discount amounts. Labor is **not** discounted.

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

- **Client discount switch:** `Apply client discount = Yes/No`. When off, the SRP is shown without the `LESS DISCOUNT` line.
- **Extra lump-sum discount (PHP):** optional, added to the equipment discount total.
- **VAT rate:** 12% (editable).
- **Client total display:**
  - `VAT Exclusive` → print `GRAND TOTAL (VAT EXCLUSIVE)` only; no VAT line.
  - `VAT Inclusive` → print `NET TOTAL (VAT EXCLUSIVE)`, `ADD: VAT (12%)`, then `GRAND TOTAL (VAT INCLUSIVE)`.
- The spec requires the quotation to show **both** VAT-inclusive and exclusive totals; the workbook can print either. Treat the spec as authoritative and render both, with the configured mode controlling the headline total. **Confirm with Julius.**
- Totals only print when at least one line exists; the discount line only prints when the discount is non-zero.

### 3.4 Ordering and layout

- Lines are sorted by **section order → category order → first appearance of the (section, category, subcategory) key → source row**. Section and category orders come from the `Inputs` lists; sub-category order is the first occurrence in the BOQ.
- Quote output shows section headers, category headers (`A. EQUIPMENT`, …), optional sub-category headers, and a **subtotal after each section**.
- Client quote columns: `ITEM NO. | AREA SERVED | DESCRIPTION | QTY | UNIT | MATERIAL COST | TOTAL MATERIAL COST | LABOR | TOTAL LABOR COST | TOTAL COST`.
- Internal quote uses the same 10 columns with internal prices.
- Limits in Excel: 1,700 BOQ lines, 2,200 quote display rows, 15 sections/categories. The CRM database removes these limits.

---

## 4. Validation result (figures withheld)

- 708 BOQ lines: 316 equipment lines, 392 material/labor lines.
- 9 sections: General Requirements, Lower Ground, Upper Ground, Second, Third, Fourth, Fifth, Roof Deck, Ducting.
- 10 categories: General Requirements, A–H, Ducting Works.
- All 708 lines pass the workbook `Checks` sheet (`OK`).
- Engine totals, client quote totals, internal quote totals, section subtotals and procurement totals all tie out to the workbook's own checks.
- The full centavo-level totals are retained with the source workbook and will be used as a private golden-test fixture in Phase 3.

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

> **Tax/BIR flag — do not automate the "without supporting docs" scenario.** It assumes only 20% of material and 0% of equipment costs are supported, which materially understates input VAT and overstates net income. The CRM should implement the **with-supporting-docs** model only unless Accounting explicitly approves scenario modeling; if retained, keep it admin-only, clearly labelled, and never use it for client-facing documents.

**Crew budget:** the workbook compares a crew budget against BOQ labor, leaving labor headroom for subcon margin. The exact figures are withheld here.

---

## 6. Procurement outputs

| Summary | Line groups |
|---|---:|
| Equipment | 89 |
| Materials & consumables | 167 |
| **Combined** | **256** |

- Grouping key: `description + unit` across all floors.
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

The workbook blocks sending unless all checks pass:

1. BOQ lines with any problem (missing section/category, invalid equipment type, text numbers, qty 0/no price, client price below internal cost)
2. Section/category not in the Inputs lists (line would be hidden)
3. Equipment type missing or not in the discount table
4. Numbers entered as text
5. Qty 0 or no price (warning only)
6. Lines beyond engine capacity
7. Quote display rows over capacity
8. Internal quote items vs BOQ total = 0
9. Client quote items vs BOQ total = 0
10. Client subtotals vs items = 0
11. Procurement totals vs BOQ material cost = 0
12. Client price below internal cost (count)
13. Section/category list longer than 15 entries

**CRM implication:** implement the same checks as non-blocking line warnings + a blocking "ready to send" gate (all errors resolved; warnings acknowledged).

---

## 9. Mapping to the CRM (Phase 3)

| Workbook concept | CRM entity / rule |
|---|---|
| `Inputs` header | `Quotation` header (company, contact, project, location, subject, number, date, validity, signatories, VAT mode, discount mode) |
| Equipment discount table | `EquipmentTypeDiscount` (type, vendor %, client %, effective dates) |
| Category mark-up table | `CategoryMarkup` (category, material %, labor %, show row, is equipment) |
| Sections/floors | `QuotationSection` (order, title, show header, subtotal label, work group) |
| `BOQ` line | `QuotationLine` (section, category, subcategory, area, description, qty, unit, equipment type, internal material/labor unit cost, supplier, lead time; computed client prices/totals; validation status) |
| Totals block | `QuotationTotals` snapshot (internal totals, client before discount, discount, net, VAT, grand total, amount in words) |
| `Quote Client` / `Quote Internal` | PDF renderers over the same data; internal PDF watermarked "CONFIDENTIAL" |
| `Proc - Equipment` / `Proc - Materials` | Procurement summary views grouped by description + unit |
| `Costing` | `CostingScenario` (assumptions + results), admin-only; default to with-supporting-docs |
| `Terms` | `TermsTemplate` per branch + `BankAccount` + signatories |
| `Checks` | `QuotationValidation` results; block send on errors |
| Revisions | Not in the workbook — CRM must add `revisionNumber`, reason, and immutable sent snapshots |

**Rules that must be configurable, not hard-coded:** equipment vendor/client discounts, category mark-ups, VAT rate/mode, discount switch/extra discount, validity days, payment/delivery terms, quote numbering, signatories, bank accounts, terms text, and rounding/words behaviour.

---

## 10. Open questions for Julius (I-2 sign-off)

1. **Equipment discount table:** are the four vendor/client percentages current, and do they apply by equipment type only — or also by brand/supplier? Should changes be effective-dated?
2. **Mark-ups:** confirm the 50% material / 60% labor defaults for every category (A. EQUIPMENT material = 0%). Any category-specific exceptions beyond this sample?
3. **Costing scenarios:** confirm the CRM should implement **only** the "with supporting docs" scenario. The "without supporting docs" scenario is a tax-compliance risk and should not be automated without Accounting/BIR approval.
4. **Quote numbering:** spec §12 says `CEC` + 4 digits and revisions as `Rev n`; the sample uses free text. Confirm the series and branch prefix.
5. **Rounding:** 2 decimals and amount-in-words as shown — any rounding to the nearest peso?
6. **Defaults:** should 30-day validity, 4-month delivery, 50/50 equipment and 20/80 installation terms be branch defaults or per-quote?
7. **Discount line:** confirm the client discount applies to equipment material only (not labor, not materials).
8. **I-6:** supplier and lead time are blank in this sample — vendor price lists are still needed for procurement. Vendor quotation PDFs for the same project (Daikin VRV and DX) are available locally and can seed the first price list, subject to confirmation.
9. **I-3:** can the 12 Terms & Conditions sections be seeded verbatim? Need PCAB/registration details per branch (not present in this workbook).
10. **PDF layout:** replicate the 10-column layout and letterhead? The embedded logo/letterhead can be reused.
11. **I-4:** approval thresholds for discounts are still required before Phase 5.
12. **VAT display:** spec requires both inclusive and exclusive totals; the workbook prints one. Confirm both should appear on the client PDF.

---

## 11. Input register impact

| ID | Previous | New status |
|---|---|---|
| I-1 | BLOCKED | **PARTIAL (2026-12-05)** — 1 workbook received and analysed; request 1–2 more quotations incl. a revised quote and the issued client PDF |
| I-2 | BLOCKED | **IN REVIEW (2026-12-05)** — rules extracted above; awaiting Julius sign-off |
| I-3 | BLOCKED | **PARTIAL (2026-12-05)** — T&Cs 1–12, bank details, signatories and letterhead found; PCAB/registration per branch still missing |
| I-6 | BLOCKED (default allowed) | **PARTIAL (2026-12-05)** — vendor quotation PDFs for the Cebu project are available locally; still need structured price lists and other vendors |
