/**
 * Standard Philippine HVAC & MEP picklists for Phase 1b+ record forms,
 * filters, and reporting. Branch/tenant status values remain admin-configurable
 * in Setup -> Statuses.
 */

export type PicklistOption = {
  value: string;
  label: string;
  group?: string;
};

export const PH_REGIONS: PicklistOption[] = [
  { value: "NCR", label: "NCR — Metro Manila", group: "Luzon" },
  { value: "REGION_VII", label: "Region VII — Central Visayas (Cebu)", group: "Visayas" },
  { value: "REGION_IVA", label: "Region IV-A — CALABARZON", group: "Luzon" },
  { value: "REGION_III", label: "Region III — Central Luzon", group: "Luzon" },
  { value: "REGION_VI", label: "Region VI — Western Visayas (Iloilo / Bacolod)", group: "Visayas" },
  { value: "REGION_VIII", label: "Region VIII — Eastern Visayas", group: "Visayas" },
  { value: "REGION_XI", label: "Region XI — Davao Region", group: "Mindanao" },
  { value: "REGION_X", label: "Region X — Northern Mindanao (CDO)", group: "Mindanao" },
  { value: "OTHER_PH", label: "Other Philippine Province", group: "Other" },
];

export const HVAC_SYSTEM_TYPES: PicklistOption[] = [
  { value: "VRF_VRV", label: "VRF / VRV Multi-Split System" },
  { value: "CHILLED_WATER", label: "Chilled Water / Chiller & AHU" },
  { value: "DX_PACKAGED", label: "DX Split / Ducted / Packaged Unit" },
  { value: "VENTILATION_EXHAUST", label: "Mechanical Ventilation & Exhaust" },
  { value: "PRECISION_CLEANROOM", label: "Precision Cooling / Cleanroom" },
  { value: "BMS_CONTROLS", label: "HVAC BMS & Controls" },
];

export const PROJECT_DELIVERY_SCOPES: PicklistOption[] = [
  { value: "DESIGN_BUILD", label: "Design & Build" },
  { value: "SUPPLY_INSTALL", label: "Supply & Install" },
  { value: "EQUIPMENT_SUPPLY", label: "Equipment Supply Only" },
  { value: "MAINTENANCE", label: "Preventive Maintenance Contract" },
  { value: "TESTING_COMMISSIONING", label: "Testing & Commissioning (TAB)" },
];

export const BUILDING_SECTORS: PicklistOption[] = [
  { value: "HEALTHCARE", label: "Hospital / Medical Center" },
  { value: "COMMERCIAL_OFFICE", label: "Commercial / Office Building" },
  { value: "BPO", label: "BPO / IT Facility" },
  { value: "HOSPITALITY", label: "Hotel / Resort / Hospitality" },
  { value: "RETAIL_MALL", label: "Retail / Commercial Mall" },
  { value: "INDUSTRIAL_COLD_STORAGE", label: "Industrial / Cold Storage" },
  { value: "CLEANROOM_LAB", label: "Cleanroom / Laboratory" },
  { value: "INSTITUTIONAL", label: "Government / Institutional" },
];

export const PAYMENT_TERMS_PH: PicklistOption[] = [
  { value: "50_40_10", label: "50% DP / 40% Delivery / 10% Commissioning" },
  { value: "30_40_20_10", label: "30% DP / 40% Progress / 20% Testing / 10% Retention" },
  { value: "COD", label: "Cash on Delivery (COD)" },
  { value: "NET_30", label: "Net 30 Days" },
  { value: "NET_60", label: "Net 60 Days" },
];

export function findPicklistLabel(options: readonly PicklistOption[], value: string | null | undefined): string {
  if (!value) return "—";
  return options.find((opt) => opt.value === value)?.label ?? value;
}

export function groupPicklistOptions(options: readonly PicklistOption[]): Record<string, PicklistOption[]> {
  const grouped: Record<string, PicklistOption[]> = {};
  for (const opt of options) {
    const key = opt.group || "Options";
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(opt);
  }
  return grouped;
}
