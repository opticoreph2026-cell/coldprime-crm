import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CAPABILITIES,
  ROUTE_ACCESS_MATRIX,
  isCapability,
  routeAccessFor,
} from "../../lib/access";

const API_DIR = path.join(process.cwd(), "app", "api");
const AUTH_CATCH_ALL = path.join("auth", "[...nextauth]", "route.ts");

interface RouteFile {
  file: string;
  routePath: string;
  methods: string[];
}

function walkRouteFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkRouteFiles(full));
    else if (entry.isFile() && entry.name === "route.ts") files.push(full);
  }
  return files;
}

function routeFiles(): RouteFile[] {
  return walkRouteFiles(API_DIR)
    .map((file) => {
      const relative = path.relative(API_DIR, file);
      if (relative === AUTH_CATCH_ALL) return null;
      const withoutFile = relative.replace(/route\.ts$/, "");
      const routePath = `/api/${withoutFile.split(path.sep).filter(Boolean).join("/")}`.replace(/\/$/, "");
      const source = fs.readFileSync(file, "utf8");
      const methods = [
        ...source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g),
      ].map((match) => match[1]);
      return { file, routePath, methods };
    })
    .filter((entry): entry is RouteFile => entry !== null);
}

function matrixKey(routePath: string, method: string): string {
  return `${method.toUpperCase()} ${routePath}`;
}

describe("route access matrix drift guard", () => {
  const files = routeFiles();
  const declared = new Set<string>();
  for (const rule of ROUTE_ACCESS_MATRIX) {
    for (const method of rule.methods) {
      declared.add(matrixKey(rule.path, method));
    }
  }

  it("finds and parses API route handlers", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it("declares a policy for every exported HTTP method", () => {
    const missing: string[] = [];
    for (const route of files) {
      expect(route.methods.length, `${route.routePath} has no parsable exports`).toBeGreaterThan(0);
      for (const method of route.methods) {
        if (!declared.has(matrixKey(route.routePath, method))) {
          missing.push(matrixKey(route.routePath, method));
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("has no stale matrix entries for removed routes or methods", () => {
    const actual = new Set<string>();
    for (const route of files) {
      for (const method of route.methods) actual.add(matrixKey(route.routePath, method));
    }
    const stale = [...declared].filter((key) => !actual.has(key));
    expect(stale).toEqual([]);
  });

  it("does not declare the same route + method twice", () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const rule of ROUTE_ACCESS_MATRIX) {
      for (const method of rule.methods) {
        const key = matrixKey(rule.path, method);
        if (seen.has(key)) duplicates.push(key);
        seen.add(key);
      }
    }
    expect(duplicates).toEqual([]);
  });

  it("only uses known capabilities", () => {
    for (const rule of ROUTE_ACCESS_MATRIX) {
      if (rule.access === "authenticated" || rule.access === "cron") continue;
      expect(isCapability(rule.access), `${rule.access} is not a declared capability`).toBe(true);
      expect(CAPABILITIES).toContain(rule.access);
    }
  });

  it("routes a real request pathname to the declared policy", () => {
    for (const rule of ROUTE_ACCESS_MATRIX) {
      const concrete = rule.path.replace(/\[[^\]]+\]/g, "sample-id");
      for (const method of rule.methods) {
        expect(routeAccessFor(concrete, method), `${method} ${concrete}`).toBe(rule.access);
      }
    }
  });

  it("requires every non-cron route file to call the shared route guard", () => {
    const ungated: string[] = [];
    for (const route of files) {
      const rules = ROUTE_ACCESS_MATRIX.filter((rule) => rule.path === route.routePath);
      const cronOnly =
        rules.length > 0 && rules.every((rule) => rule.methods.length > 0 && rule.access === "cron");
      if (cronOnly) continue;
      const source = fs.readFileSync(route.file, "utf8");
      if (!source.includes("requireRouteAccess(")) {
        ungated.push(route.routePath);
      }
    }
    expect(ungated).toEqual([]);
  });

  it("requires cron-only route files to validate the cron secret themselves", () => {
    const unguarded: string[] = [];
    for (const route of files) {
      const rules = ROUTE_ACCESS_MATRIX.filter((rule) => rule.path === route.routePath);
      const cronOnly =
        rules.length > 0 && rules.every((rule) => rule.methods.length > 0 && rule.access === "cron");
      if (!cronOnly) continue;
      const source = fs.readFileSync(route.file, "utf8");
      if (!source.includes("isValidCronAuth(")) {
        unguarded.push(route.routePath);
      }
    }
    expect(unguarded).toEqual([]);
  });
});
