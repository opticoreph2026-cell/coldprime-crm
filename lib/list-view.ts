/**
 * Pure state, sorting, grouping, CSV export, column-visibility, and saved-view
 * persistence helpers for Phase 1b ListView.
 */

export type SortDirection = "asc" | "desc";
export type ListViewMode = "table" | "kanban";

export interface SavedListView {
  id: string;
  name: string;
  isBuiltIn?: boolean;
  filters?: Record<string, string>;
  sortBy?: string | null;
  sortDir?: SortDirection;
  visibleColumns?: string[];
  viewMode?: ListViewMode;
}

const STORAGE_PREFIX = "cp_list_views_v1:";
const COLUMNS_PREFIX = "cp_list_cols_v1:";

export function sortRowsBy<T>(
  rows: readonly T[],
  sortBy: string | null,
  sortDir: SortDirection,
  getSortValue: (row: T, key: string) => string | number | Date | null | undefined
): T[] {
  if (!sortBy) return [...rows];
  const factor = sortDir === "asc" ? 1 : -1;

  return [...rows].sort((a, b) => {
    const av = getSortValue(a, sortBy);
    const bv = getSortValue(b, sortBy);
    if (av === bv) return 0;
    if (av === null || av === undefined || av === "") return 1;
    if (bv === null || bv === undefined || bv === "") return -1;

    if (av instanceof Date || bv instanceof Date) {
      const at = av instanceof Date ? av.getTime() : new Date(String(av)).getTime();
      const bt = bv instanceof Date ? bv.getTime() : new Date(String(bv)).getTime();
      return (at - bt) * factor;
    }

    if (typeof av === "number" && typeof bv === "number") {
      return (av - bv) * factor;
    }

    return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}

export function resolveVisibleColumnKeys(
  allKeys: readonly string[],
  lockedKeys: readonly string[],
  storedKeys?: readonly string[] | null
): string[] {
  if (!storedKeys || storedKeys.length === 0) return [...allKeys];
  const validSet = new Set(storedKeys.filter((k) => allKeys.includes(k)));
  for (const locked of lockedKeys) {
    if (allKeys.includes(locked)) validSet.add(locked);
  }
  const ordered = allKeys.filter((k) => validSet.has(k));
  return ordered.length > 0 ? ordered : [...allKeys];
}

export function mergeSavedViews(
  builtIn: readonly SavedListView[],
  custom: readonly SavedListView[]
): SavedListView[] {
  const builtInIds = new Set(builtIn.map((v) => v.id));
  return [
    ...builtIn.map((v) => ({ ...v, isBuiltIn: true })),
    ...custom.filter((v) => !builtInIds.has(v.id)).map((v) => ({ ...v, isBuiltIn: false })),
  ];
}

export function groupRowsByStage<T>(
  rows: readonly T[],
  stages: readonly string[],
  getStage: (row: T) => string
): { stage: string; items: T[] }[] {
  const buckets = new Map<string, T[]>();
  for (const stage of stages) {
    buckets.set(stage, []);
  }
  for (const row of rows) {
    const stage = getStage(row) || "Other";
    const existing = buckets.get(stage);
    if (existing) {
      existing.push(row);
    } else {
      buckets.set(stage, [row]);
    }
  }
  return Array.from(buckets.entries()).map(([stage, items]) => ({ stage, items }));
}

export function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsvContent(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [
    headers.map(csvEscape).join(","),
    ...rows.map((cells) => cells.map(csvEscape).join(",")),
  ].join("\n");
}

export function exportRowsToCsv(
  filenamePrefix: string,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): void {
  const csv = buildCsvContent(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function readCustomViews(listKey: string): SavedListView[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${listKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCustomViews(listKey: string, views: readonly SavedListView[]): void {
  try {
    const customOnly = views.filter((v) => !v.isBuiltIn);
    localStorage.setItem(`${STORAGE_PREFIX}${listKey}`, JSON.stringify(customOnly));
  } catch {
    // Ignore private mode / quota errors
  }
}

export function readColumnPreferences(listKey: string): string[] | null {
  try {
    const raw = localStorage.getItem(`${COLUMNS_PREFIX}${listKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeColumnPreferences(listKey: string, keys: readonly string[]): void {
  try {
    localStorage.setItem(`${COLUMNS_PREFIX}${listKey}`, JSON.stringify(keys));
  } catch {
    // Ignore private mode / quota errors
  }
}
