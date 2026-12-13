import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "./prisma/client/client";

// Supabase pooler presents a cert chain with a self-signed root, so full TLS
// verification fails. Strip sslmode from the URL (pg 8.23 treats
// sslmode=require as verify-full) and encrypt without CA verification —
// unless ?sslmode=disable is explicitly set (local / CI Postgres).
function dbConfig() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    return { connectionString: undefined, ssl: { rejectUnauthorized: false } };
  }
  try {
    const url = new URL(raw);
    const sslmode = url.searchParams.get("sslmode");
    url.searchParams.delete("sslmode");
    return {
      connectionString: url.toString(),
      ssl: sslmode === "disable" ? false : { rejectUnauthorized: false },
    };
  } catch {
    return { connectionString: raw, ssl: { rejectUnauthorized: false } };
  }
}

export function createPrismaClient() {
  const pool = new pg.Pool(dbConfig());
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}
