import { prisma } from "./prisma";
import type { StatusDefinition } from "./prisma/client/client";
import {
  STATUS_SEMANTICS,
  TERMINAL_SEMANTICS,
  type StatusSemantic,
} from "./enums";

export type StatusType =
  | "company"
  | "project"
  | "activity"
  | "industry"
  | "opportunity"
  | "lead";

export type StatusLike = Pick<StatusDefinition, "name" | "semantic" | "probability"> & {
  sortOrder?: number | null;
};

const SEMANTIC_SET = new Set<string>(STATUS_SEMANTICS);
const TERMINAL_SET = new Set<string>(TERMINAL_SEMANTICS);

export function isStatusSemantic(value: unknown): value is StatusSemantic {
  return typeof value === "string" && SEMANTIC_SET.has(value);
}

export function isTerminalSemantic(semantic: StatusSemantic | string | null | undefined): boolean {
  return typeof semantic === "string" && TERMINAL_SET.has(semantic);
}

export function isWonSemantic(semantic: StatusSemantic | string | null | undefined): boolean {
  return semantic === "won";
}

export function isLostSemantic(semantic: StatusSemantic | string | null | undefined): boolean {
  return semantic === "lost";
}

export function isOpenSemantic(semantic: StatusSemantic | string | null | undefined): boolean {
  return !isTerminalSemantic(semantic);
}

/**
 * Resolve the semantic for a status name from the branch's configured status
 * definitions. Unknown legacy status names fall back to "open" so no logic
 * ever depends on a literal status name.
 */
export function resolveStatusSemantic(
  status: string,
  definitions: readonly StatusLike[]
): StatusSemantic {
  const match = definitions.find((definition) => definition.name === status);
  return isStatusSemantic(match?.semantic) ? match.semantic : "open";
}

export function statusProbability(
  status: string,
  definitions: readonly StatusLike[]
): number {
  const match = definitions.find((definition) => definition.name === status);
  const semantic = resolveStatusSemantic(status, definitions);
  if (semantic === "won" || semantic === "converted") return 100;
  if (semantic === "lost" || semantic === "disqualified") return 0;
  if (match && typeof match.probability === "number") return match.probability;
  return 0;
}

export function statusSemanticLookup(
  definitions: readonly StatusLike[]
): Record<string, StatusSemantic> {
  const map: Record<string, StatusSemantic> = {};
  for (const definition of definitions) {
    if (isStatusSemantic(definition.semantic)) {
      map[definition.name] = definition.semantic;
    }
  }
  return map;
}

export function statusProbabilityLookup(
  definitions: readonly StatusLike[]
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const definition of definitions) {
    map[definition.name] = statusProbability(definition.name, definitions);
  }
  return map;
}

export function statusNamesWithSemantics(
  definitions: readonly StatusLike[],
  semantics: readonly StatusSemantic[]
): string[] {
  const wanted = new Set<string>(semantics);
  return [
    ...new Set(
      definitions
        .filter((definition) => {
          const semantic = isStatusSemantic(definition.semantic)
            ? definition.semantic
            : "open";
          return wanted.has(semantic);
        })
        .map((definition) => definition.name)
    ),
  ];
}

export function terminalStatusNamesFrom(definitions: readonly StatusLike[]): string[] {
  return statusNamesWithSemantics(definitions, TERMINAL_SEMANTICS);
}

export function openStatusNamesFrom(definitions: readonly StatusLike[]): string[] {
  const terminal = new Set(terminalStatusNamesFrom(definitions));
  return [
    ...new Set(
      definitions
        .filter((definition) => !terminal.has(definition.name))
        .map((definition) => definition.name)
    ),
  ];
}

export async function getStatusDefinitions(
  branchId: string,
  type: StatusType,
  includeInactive = false
): Promise<StatusDefinition[]> {
  return prisma.statusDefinition.findMany({
    where: { branchId, type, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function getStatusDefinitionsForScope(
  branchFilter: { branchId?: string },
  type: StatusType,
  includeInactive = false
): Promise<StatusDefinition[]> {
  return prisma.statusDefinition.findMany({
    where: { ...branchFilter, type, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

// Returns true when `status` is an active StatusDefinition for the branch.
// If the branch has no definitions of this type, accept any value (legacy data).
export async function isValidStatus(
  branchId: string,
  type: StatusType,
  status: string
): Promise<boolean> {
  const count = await prisma.statusDefinition.count({
    where: { branchId, type, isActive: true },
  });
  if (count === 0) return true;
  const found = await prisma.statusDefinition.findFirst({
    where: { branchId, type, name: status, isActive: true },
    select: { id: true },
  });
  return Boolean(found);
}

/** Pure stage default picker: always prefers `open` stages over terminal/side states. */
export function selectDefaultStatusName(definitions: readonly StatusLike[]): string | undefined {
  if (definitions.length === 0) return undefined;
  const sorted = [...definitions].sort((a, b) => {
    const sa = typeof a.sortOrder === "number" ? a.sortOrder : 0;
    const sb = typeof b.sortOrder === "number" ? b.sortOrder : 0;
    if (sa !== sb) return sa - sb;
    return a.name.localeCompare(b.name);
  });
  const firstOpen = sorted.find((d) => d.semantic === "open");
  if (firstOpen) return firstOpen.name;
  const firstNonTerminal = sorted.find((d) => !isTerminalSemantic(d.semantic));
  if (firstNonTerminal) return firstNonTerminal.name;
  return sorted[0]?.name;
}

export type StageIntent =
  | "new"
  | "contacted"
  | "technical_review"
  | "quoted"
  | "negotiation"
  | "won"
  | "lost";

/**
 * Resolve an active stage matching a lifecycle intent purely via semantic,
 * sortOrder, and probability bands (no hard-coded English status names).
 */
export function resolveStageByIntent<T extends StatusLike>(
  definitions: readonly T[],
  intent: StageIntent
): T | undefined {
  if (definitions.length === 0) return undefined;
  const sorted = [...definitions].sort((a, b) => {
    const sa = typeof a.sortOrder === "number" ? a.sortOrder : 0;
    const sb = typeof b.sortOrder === "number" ? b.sortOrder : 0;
    if (sa !== sb) return sa - sb;
    return a.name.localeCompare(b.name);
  });

  if (intent === "won") return sorted.find((d) => d.semantic === "won");
  if (intent === "lost") return sorted.find((d) => d.semantic === "lost");

  const openStages = sorted.filter((d) => d.semantic === "open");
  if (openStages.length === 0) return undefined;

  if (intent === "new") return openStages[0];
  if (intent === "contacted") {
    return (
      openStages.find((d) => (d.probability ?? 0) >= 18 && (d.probability ?? 0) <= 30) ??
      openStages[1] ??
      openStages[0]
    );
  }
  if (intent === "technical_review") {
    return (
      openStages.find((d) => (d.probability ?? 0) >= 31 && (d.probability ?? 0) <= 45) ??
      openStages[2] ??
      openStages[1]
    );
  }
  if (intent === "quoted") {
    return (
      openStages.find((d) => (d.probability ?? 0) >= 50 && (d.probability ?? 0) <= 65) ??
      openStages.find((d) => (d.probability ?? 0) >= 40 && (d.probability ?? 0) < 70) ??
      openStages[Math.min(3, openStages.length - 1)]
    );
  }
  // negotiation
  return (
    openStages.find((d) => (d.probability ?? 0) >= 70) ??
    openStages[openStages.length - 1]
  );
}

/** First active opening status for a type (branch-configured default). */
export async function defaultStatusName(
  branchId: string,
  type: StatusType,
  client: Pick<typeof prisma, "statusDefinition"> = prisma
): Promise<string | undefined> {
  const rows = await client.statusDefinition.findMany({
    where: { branchId, type, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true, semantic: true, probability: true, sortOrder: true },
  });
  return selectDefaultStatusName(rows);
}

export async function findStatusByName(
  branchId: string,
  type: StatusType,
  name: string
): Promise<StatusDefinition | null> {
  return prisma.statusDefinition.findFirst({
    where: { branchId, type, name, isActive: true },
  });
}

export async function findStatusBySemantic(
  branchId: string,
  type: StatusType,
  semantic: StatusSemantic
): Promise<StatusDefinition | null> {
  return prisma.statusDefinition.findFirst({
    where: { branchId, type, semantic, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function statusDefinitionsForFilter(
  branchFilter: { branchId?: string },
  type: StatusType
): Promise<StatusDefinition[]> {
  return getStatusDefinitionsForScope(branchFilter, type);
}

export async function terminalStatusNames(
  branchFilter: { branchId?: string },
  type: StatusType = "opportunity"
): Promise<string[]> {
  const definitions = await getStatusDefinitionsForScope(branchFilter, type);
  if (definitions.length === 0) return [];
  return terminalStatusNamesFrom(definitions);
}

export async function openStatusNames(
  branchFilter: { branchId?: string },
  type: StatusType = "opportunity"
): Promise<string[]> {
  const definitions = await getStatusDefinitionsForScope(branchFilter, type);
  if (definitions.length === 0) return [];
  return openStatusNamesFrom(definitions);
}

export async function statusNamesBySemantics(
  branchFilter: { branchId?: string },
  type: StatusType,
  semantics: readonly StatusSemantic[]
): Promise<string[]> {
  const definitions = await getStatusDefinitionsForScope(branchFilter, type);
  return statusNamesWithSemantics(definitions, semantics);
}
