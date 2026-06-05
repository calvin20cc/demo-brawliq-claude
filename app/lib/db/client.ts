import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
}

// `prepare: false` is required for Supabase's transaction pooler (no prepared statements).
const client = postgres(connectionString, { prepare: false });

// Story 1.4 will pass `{ schema }` here once app/lib/db/schema.ts exists.
export const db = drizzle({ client });
