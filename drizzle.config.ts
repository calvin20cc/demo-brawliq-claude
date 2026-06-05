import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside the Next.js runtime, so load .env* ourselves.
loadEnvConfig(process.cwd());

// Fail fast with a clear message instead of letting `!` hand drizzle-kit an
// undefined url that surfaces as an opaque connection error (mirrors client.ts).
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./app/lib/db/schema.ts", // created in Story 1.4
  out: "./supabase/migrations",
  dbCredentials: {
    url: databaseUrl,
  },
});
