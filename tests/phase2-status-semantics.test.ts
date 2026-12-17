import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 2 exit gate: no hard-coded "Won"/"Lost" status-name checks remain.
 * Pipeline, terminal and outcome logic must resolve StatusDefinition.semantic.
 */

const ROOTS = ["app", "lib", "components"];
const EXCLUDED_FILES = new Set([
  path.join("lib", "prisma", "client"),
  path.join("lib", "status-seed.ts"),
  path.join("lib", "enums.ts"),
  path.join("lib", "reports", "kpi-map.ts"),
]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function isExcluded(relativePath: string): boolean {
  return [...EXCLUDED_FILES].some(
    (excluded) => relativePath === excluded || relativePath.startsWith(excluded + path.sep)
  );
}

const FORBIDDEN_PATTERNS: Array<{ name: string; regex: RegExp; bad: string }> = [
  {
    name: "comparison against a Won/Lost status name",
    regex: /(?:===|!==|==|!=)\s*["'](?:Won|Lost)["']/,
    bad: 'if (status === "Won") return;',
  },
  {
    name: "reversed comparison against a Won/Lost status name",
    regex: /["'](?:Won|Lost)["']\s*(?:===|!==|==|!=)/,
    bad: 'if ("Lost" !== status) return;',
  },
  {
    name: "status assigned to a Won/Lost literal",
    regex: /status\s*[:=]\s*["'](?:Won|Lost)["']/,
    bad: 'status: "Won",',
  },
  {
    name: "Won/Lost literal membership check",
    regex: /\.includes\(\s*["'](?:Won|Lost)["']\s*\)/,
    bad: 'if (terminalNames.includes("Lost")) return;',
  },
  {
    name: "Won/Lost literal in a status list",
    regex: /\[\s*["'](?:Won|Lost)["']\s*[,\]]/,
    bad: 'const closed = ["Won", "Lost"];',
  },
];

describe("phase 2 status semantics guard", () => {
  const files = ROOTS.flatMap((root) => walk(path.join(process.cwd(), root)))
    .map((file) => ({ file, relative: path.relative(process.cwd(), file) }))
    .filter((entry) => !isExcluded(entry.relative));

  it("scans application source files", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it("contains no hard-coded Won/Lost status-name checks", () => {
    const violations: string[] = [];
    for (const { file, relative } of files) {
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        for (const pattern of FORBIDDEN_PATTERNS) {
          if (pattern.regex.test(line)) {
            violations.push(`${relative}:${index + 1}: ${pattern.name}: ${line.trim()}`);
          }
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it("semantic guards detect the forbidden patterns (self-check)", () => {
    const semanticOnly = 'if (semantic === "won" || semantic === "lost") return;';
    for (const pattern of FORBIDDEN_PATTERNS) {
      expect(pattern.regex.test(pattern.bad), pattern.name).toBe(true);
      expect(pattern.regex.test(semanticOnly), pattern.name).toBe(false);
    }
  });
});
