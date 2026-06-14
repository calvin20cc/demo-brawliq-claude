import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside the Next.js runtime, so load .env* ourselves.
loadEnvConfig(process.cwd());

// drizzle-kit applies DDL, which the Supabase transaction pooler (the runtime
// DATABASE_URL) handles unreliably. Prefer a direct/session connection (DIRECT_URL)
// and fall back to DATABASE_URL so a single-connection setup still works.
// Fail fast with a clear message instead of letting `!` hand drizzle-kit an
// undefined url that surfaces as an opaque connection error (mirrors client.ts).
const directUrl = process.env.DIRECT_URL?.trim();
const migrationUrl = directUrl || process.env.DATABASE_URL?.trim();
if (!migrationUrl) {
  throw new Error(
    "Neither DIRECT_URL nor DATABASE_URL is set. Add one to .env.local (see .env.example)."
  );
}
if (!directUrl) {
  // Falling back to DATABASE_URL means DDL runs through the transaction pooler,
  // which applies multi-statement migrations (functions/triggers) unreliably.
  // Surface it loudly rather than letting migrations silently misapply.
  console.warn(
    "[drizzle] DIRECT_URL not set — running migrations through DATABASE_URL. " +
      "If this is the Supabase transaction pooler (port 6543), set DIRECT_URL " +
      "(port 5432) to apply DDL reliably (see .env.example)."
  );
} else {
  // Cross-check that DIRECT_URL and DATABASE_URL reference the same Supabase project.
  // Both should share the same project ref in the username (postgres.<ref>). A mismatch
  // means migrations target a different database than the runtime app — silent data loss.
  const runtimeUrl = process.env.DATABASE_URL?.trim();
  if (runtimeUrl) {
    const ref = (u: string) => {
      try {
        return new URL(u).username.split(".")[1] ?? null;
      } catch {
        return null;
      }
    };
    const dr = ref(directUrl);
    const rr = ref(runtimeUrl);
    if (dr && rr && dr !== rr) {
      console.warn(
        `[drizzle] DIRECT_URL and DATABASE_URL reference different Supabase projects ` +
          `(${dr} vs ${rr}). Migrations will target DIRECT_URL — verify both point to the same project.`
      );
    }
  }
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./app/lib/db/schema.ts",
  out: "./supabase/migrations",
  dbCredentials: {
    url: migrationUrl,
  },
});
