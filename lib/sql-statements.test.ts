import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { splitSqlStatements } from "./sql-statements";

describe("splitSqlStatements", () => {
  it("splits simple statements and keeps trailing semicolons", () => {
    const statements = splitSqlStatements(`
      CREATE TABLE "a" ("id" TEXT);
      CREATE INDEX "a_id_idx" ON "a"("id");
    `);

    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("CREATE TABLE");
    expect(statements[1]).toContain("CREATE INDEX");
  });

  it("keeps DO $$ blocks intact", () => {
    const sql = `
      CREATE TABLE "t" ("id" TEXT);
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 't_fk') THEN
          ALTER TABLE "t" ADD CONSTRAINT "t_fk" FOREIGN KEY ("id") REFERENCES "x"("id");
        END IF;
      END $$;
      INSERT INTO "t" VALUES ('1');
    `;

    const statements = splitSqlStatements(sql);
    expect(statements).toHaveLength(3);
    expect(statements[1]).toContain("DO $$");
    expect(statements[1]).toContain("END IF;");
    expect(statements[1]).toContain("END $$");
    expect(statements[1].startsWith("END IF")).toBe(false);
  });

  it("handles tagged dollar quotes containing semicolons", () => {
    const statements = splitSqlStatements(`
      CREATE FUNCTION f() RETURNS void AS $body$
      BEGIN
        PERFORM 1;
        PERFORM 2;
      END;
      $body$ LANGUAGE plpgsql;
      SELECT 1;
    `);

    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("PERFORM 2;");
    expect(statements[1].trim()).toBe("SELECT 1;");
  });

  it("does not split on semicolons inside quoted strings or identifiers", () => {
    const statements = splitSqlStatements(`
      INSERT INTO "a;b" ("name") VALUES ('semi;colon');
      SELECT 'it''s;still one';
      ALTER TABLE "x" ADD COLUMN "y;z" TEXT;
    `);

    expect(statements).toHaveLength(3);
    expect(statements[0]).toContain('"a;b"');
    expect(statements[1]).toContain("it''s;still one");
  });

  it("handles E-strings with backslash-escaped quotes", () => {
    const statements = splitSqlStatements(`
      SELECT E'it\\'s; fine';
      SELECT 2;
    `);

    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("E'it\\'s; fine'");
  });

  it("skips line comments and nested block comments", () => {
    const statements = splitSqlStatements(`
      -- leading comment; not a statement
      /* outer /* nested; */ still outer; */
      CREATE TABLE "t" ("id" TEXT); -- trailing
      /* final comment only; */
    `);

    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain("CREATE TABLE");
  });

  it("treats $1 as a bind parameter, not a dollar quote", () => {
    const statements = splitSqlStatements("SELECT $1; SELECT $2;");
    expect(statements).toHaveLength(2);
  });

  it("splits the real 016 migration into five executable statements", () => {
    const file = path.join(process.cwd(), "prisma", "migrations", "016_document_sequence.sql");
    const sql = fs.readFileSync(file, "utf8");
    const statements = splitSqlStatements(sql);

    expect(statements).toHaveLength(5);
    const doBlock = statements.find((s) => s.startsWith("DO $$"));
    expect(doBlock).toBeDefined();
    expect(doBlock).toContain("document_sequences_branch_id_fkey");
    expect(doBlock).toContain("END $$;");
    expect(statements.some((s) => s.trim() === "END IF")).toBe(false);
  });
});
