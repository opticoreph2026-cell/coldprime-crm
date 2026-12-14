export {};

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

// Compare every Prisma model's expected table shape against the live DB:
//   - columns (@map-aware)
//   - foreign keys
//   - secondary/unique indexes
//
// A column-only audit cannot detect the failure mode this repo hit: a
// migration that creates a table and indexes but silently skips its foreign
// key. Missing FKs/indexes are reported as drift and exit non-zero.

type Field = { field: string; column: string; unique: boolean };
type Relation = { field: string; model: string; fields: string[]; references: string[] };
type IndexSpec = { columns: string[]; unique: boolean };
type Model = {
  name: string;
  table: string;
  fields: Field[];
  relations: Relation[];
  indexes: IndexSpec[];
};

type FkRow = {
  table_name: string;
  ref_table: string;
  columns: string[] | null;
  ref_columns: string[] | null;
};

type IndexRow = {
  table_name: string;
  index_name: string;
  is_unique: boolean;
  columns: string[] | null;
};

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim().split(/\s+/)[0])
    .filter(Boolean);
}

function parseIndexDirective(line: string): IndexSpec | null {
  const match = line.match(/^@@(index|unique)\(\[([^\]]*)\]/);
  if (!match) return null;
  return { columns: splitList(match[2]), unique: match[1] === "unique" };
}

function parseSchema(): Model[] {
  const src = fs.readFileSync(path.join(__dirname, "..", "prisma", "schema.prisma"), "utf8");
  const modelNames = new Set([...src.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]));
  const models: Model[] = [];
  const modelRe = /^model\s+(\w+)\s*\{/gm;
  let m: RegExpExecArray | null;

  while ((m = modelRe.exec(src))) {
    const name = m[1];
    let depth = 1;
    let i = modelRe.lastIndex;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      i++;
    }

    const body = src.slice(start, i - 1);
    const mapMatch = body.match(/@@map\("([^"]+)"\)/);
    const table = mapMatch ? mapMatch[1] : name;
    const fields: Field[] = [];
    const relations: Relation[] = [];
    const indexes: IndexSpec[] = [];

    for (const raw of body.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("//")) continue;

      if (line.startsWith("@@")) {
        const index = parseIndexDirective(line);
        if (index) indexes.push(index);
        continue;
      }

      const fm = line.match(/^(\w+)\s+([\w\[\]().,]+)/);
      if (!fm) continue;

      const field = fm[1];
      const typeRaw = fm[2];
      const typeName = typeRaw.replace(/\?$/, "");
      const isRelation = modelNames.has(typeName) || modelNames.has(typeName.replace(/\[\]$/, ""));
      const colMap = line.match(/@map\("([^"]+)"\)/);
      const column = colMap ? colMap[1] : field;

      if (!isRelation) {
        fields.push({ field, column, unique: /\s@unique(?:\s|$)/.test(line) });
      }

      const relMatch = line.match(/@relation\((.*)\)/);
      if (relMatch) {
        const args = relMatch[1];
        const fieldsMatch = args.match(/fields:\s*\[([^\]]*)\]/);
        const referencesMatch = args.match(/references:\s*\[([^\]]*)\]/);
        if (fieldsMatch && referencesMatch) {
          relations.push({
            field,
            model: typeName.replace(/\[\]$/, ""),
            fields: splitList(fieldsMatch[1]),
            references: splitList(referencesMatch[1]),
          });
        }
      }
    }

    models.push({ name, table, fields, relations, indexes });
  }

  return models;
}

function fieldColumn(model: Model, field: string): string {
  return model.fields.find((entry) => entry.field === field)?.column ?? field;
}

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  const sslmode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  const db = new Pool({
    connectionString: url.toString(),
    ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
  });

  const colsRes = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`
  );
  const dbCols = new Map<string, Set<string>>();
  for (const r of colsRes.rows as { table_name: string; column_name: string }[]) {
    if (!dbCols.has(r.table_name)) dbCols.set(r.table_name, new Set());
    dbCols.get(r.table_name)!.add(r.column_name);
  }

  const fkRes = await db.query(
    `SELECT cl.relname AS table_name,
            rcl.relname AS ref_table,
            (SELECT array_agg(a.attname::text ORDER BY k.ord)
             FROM unnest(con.conkey) WITH ORDINALITY k(attnum, ord)
             JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum) AS columns,
            (SELECT array_agg(a.attname::text ORDER BY k.ord)
             FROM unnest(con.confkey) WITH ORDINALITY k(attnum, ord)
             JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum) AS ref_columns
     FROM pg_constraint con
     JOIN pg_class cl ON cl.oid = con.conrelid
     JOIN pg_class rcl ON rcl.oid = con.confrelid
     JOIN pg_namespace n ON n.oid = cl.relnamespace
     WHERE con.contype = 'f' AND n.nspname = 'public'`
  );

  const indexRes = await db.query(
    `SELECT t.relname AS table_name,
            i.relname AS index_name,
            ix.indisunique AS is_unique,
            (SELECT array_agg(a.attname::text ORDER BY k.ord)
             FROM unnest(regexp_split_to_array(trim(ix.indkey::text), '\\s+')::smallint[])
                  WITH ORDINALITY k(attnum, ord)
             JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum) AS columns
     FROM pg_index ix
     JOIN pg_class i ON i.oid = ix.indexrelid
     JOIN pg_class t ON t.oid = ix.indrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public' AND ix.indisprimary = false AND ix.indpred IS NULL`
  );

  const actualFks = new Set<string>();
  for (const row of fkRes.rows as FkRow[]) {
    if (!row.columns || !row.ref_columns) continue;
    actualFks.add(`${row.table_name}|${row.columns.join(",")}|${row.ref_table}|${row.ref_columns.join(",")}`);
  }

  const actualIndexes = new Set<string>();
  for (const row of indexRes.rows as IndexRow[]) {
    if (!row.columns) continue;
    actualIndexes.add(`${row.table_name}|${row.columns.join(",")}|${row.is_unique}`);
  }

  const models = parseSchema();
  console.log(`Parsed ${models.length} models from schema.prisma\n`);

  const modelByName = new Map(models.map((model) => [model.name, model]));
  const expectedFks: { key: string; label: string }[] = [];
  const expectedIndexes = new Map<string, string>();

  for (const model of models) {
    for (const relation of model.relations) {
      const target = modelByName.get(relation.model);
      if (!target) continue;
      const local = relation.fields.map((field) => fieldColumn(model, field));
      const ref = relation.references.map((field) => fieldColumn(target, field));
      expectedFks.push({
        key: `${model.table}|${local.join(",")}|${target.table}|${ref.join(",")}`,
        label: `${model.name}.${relation.field}: ${model.table}(${local.join(", ")}) -> ${target.table}(${ref.join(", ")})`,
      });
    }

    for (const index of model.indexes) {
      const columns = index.columns.map((field) => fieldColumn(model, field));
      expectedIndexes.set(
        `${model.table}|${columns.join(",")}|${index.unique}`,
        `${model.table}(${columns.join(", ")})${index.unique ? " unique" : ""}`
      );
    }

    for (const field of model.fields.filter((entry) => entry.unique)) {
      expectedIndexes.set(
        `${model.table}|${field.column}|true`,
        `${model.table}(${field.column}) unique`
      );
    }
  }

  let problems = 0;
  for (const model of models) {
    const actual = dbCols.get(model.table);
    if (!actual) {
      console.log(`MISSING TABLE  ${model.name} -> "${model.table}" (table not in DB)`);
      problems++;
      continue;
    }
    const missing = model.fields.filter((f) => !actual.has(f.column));
    if (missing.length > 0) {
      console.log(`MISSING COLS   ${model.name} ("${model.table}"): ${missing.map((f) => `${f.column} (from ${f.field})`).join(", ")}`);
      problems++;
    }
  }

  const missingFks = expectedFks.filter((entry) => !actualFks.has(entry.key));
  for (const entry of missingFks) {
    console.log(`MISSING FK     ${entry.label}`);
    problems++;
  }

  const missingIndexes = [...expectedIndexes.entries()].filter(([key]) => !actualIndexes.has(key));
  for (const [, label] of missingIndexes) {
    console.log(`MISSING INDEX  ${label}`);
    problems++;
  }

  const schemaTables = new Set(models.map((model) => model.table));
  const orphans = [...dbCols.keys()].filter((table) => !schemaTables.has(table));
  if (orphans.length > 0) console.log(`\nDB-only tables (not in schema, harmless): ${orphans.join(", ")}`);

  for (const model of models) {
    const actual = dbCols.get(model.table);
    if (!actual) continue;
    const extra = [...actual].filter((column) => !model.fields.some((field) => field.column === column));
    if (extra.length > 0) console.log(`extra cols in ${model.table}: ${extra.join(", ")}`);
  }

  console.log(
    `\nForeign keys: ${expectedFks.length - missingFks.length}/${expectedFks.length} matched | ` +
      `Indexes: ${expectedIndexes.size - missingIndexes.length}/${expectedIndexes.size} matched`
  );
  console.log(`\n${problems === 0 ? "OK: schema and DB are in sync (columns, FKs, indexes)" : `FOUND ${problems} drift(s)`}`);
  await db.end();
  process.exit(problems > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
