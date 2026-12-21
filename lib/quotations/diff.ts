export interface DiffableLine {
  id: string;
  section: string;
  category: string;
  description: string;
  quantity: string | number;
  unit: string;
  clientLineTotal: string | number;
  internalLineTotal?: string | number;
}

export interface LineDiffItem {
  key: string;
  status: "added" | "removed" | "changed";
  section: string;
  category: string;
  description: string;
  unit: string;
  oldQty?: string;
  newQty?: string;
  oldClientTotal?: string;
  newClientTotal?: string;
}

export interface RevisionDiffResult {
  added: LineDiffItem[];
  removed: LineDiffItem[];
  changed: LineDiffItem[];
  unchangedCount: number;
}

function lineKey(line: DiffableLine): string {
  return [
    line.section.trim().toLowerCase(),
    line.category.trim().toLowerCase(),
    line.description.trim().toLowerCase(),
    line.unit.trim().toLowerCase(),
  ].join("::");
}

function normNumStr(val: string | number | undefined | null): string {
  if (val === undefined || val === null || val === "") return "0";
  const num = Number(val);
  return Number.isFinite(num) ? num.toFixed(2) : String(val);
}

/**
 * Deterministic structural + quantity/amount diff between two quotation revisions.
 */
export function diffRevisionLines(
  baseLines: readonly DiffableLine[],
  targetLines: readonly DiffableLine[]
): RevisionDiffResult {
  const baseByKey = new Map<string, DiffableLine[]>();
  for (const line of baseLines) {
    const key = lineKey(line);
    const list = baseByKey.get(key) ?? [];
    list.push(line);
    baseByKey.set(key, list);
  }

  const targetByKey = new Map<string, DiffableLine[]>();
  for (const line of targetLines) {
    const key = lineKey(line);
    const list = targetByKey.get(key) ?? [];
    list.push(line);
    targetByKey.set(key, list);
  }

  const added: LineDiffItem[] = [];
  const removed: LineDiffItem[] = [];
  const changed: LineDiffItem[] = [];
  let unchangedCount = 0;

  const allKeys = new Set([...baseByKey.keys(), ...targetByKey.keys()]);
  for (const key of allKeys) {
    const leftList = baseByKey.get(key) ?? [];
    const rightList = targetByKey.get(key) ?? [];
    const maxLen = Math.max(leftList.length, rightList.length);

    for (let i = 0; i < maxLen; i++) {
      const left = leftList[i];
      const right = rightList[i];
      const indexedKey = `${key}#${i}`;

      if (!left && right) {
        added.push({
          key: indexedKey,
          status: "added",
          section: right.section,
          category: right.category,
          description: right.description,
          unit: right.unit,
          newQty: String(right.quantity),
          newClientTotal: normNumStr(right.clientLineTotal),
        });
      } else if (left && !right) {
        removed.push({
          key: indexedKey,
          status: "removed",
          section: left.section,
          category: left.category,
          description: left.description,
          unit: left.unit,
          oldQty: String(left.quantity),
          oldClientTotal: normNumStr(left.clientLineTotal),
        });
      } else if (left && right) {
        const qChanged = normNumStr(left.quantity) !== normNumStr(right.quantity);
        const totalChanged = normNumStr(left.clientLineTotal) !== normNumStr(right.clientLineTotal);
        if (qChanged || totalChanged) {
          changed.push({
            key: indexedKey,
            status: "changed",
            section: right.section,
            category: right.category,
            description: right.description,
            unit: right.unit,
            oldQty: String(left.quantity),
            newQty: String(right.quantity),
            oldClientTotal: normNumStr(left.clientLineTotal),
            newClientTotal: normNumStr(right.clientLineTotal),
          });
        } else {
          unchangedCount += 1;
        }
      }
    }
  }

  return { added, removed, changed, unchangedCount };
}
