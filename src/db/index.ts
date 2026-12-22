import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as dotenv from "dotenv";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  dotenv.config({ path: ".env.local" });
  dotenv.config();
}

declare global {
  var __twiggyPgPool: Pool | undefined;
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }
  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");

  return new Pool({
    connectionString,
    max: 10,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

export const pool = globalThis.__twiggyPgPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.__twiggyPgPool = pool;
}

export const db = drizzle(pool, { schema });
