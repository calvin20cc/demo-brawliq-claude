import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// jsdom can't open a real Postgres connection, so we guard the server-only
// CONVENTION instead: any module reading DATABASE_URL / SUPABASE_SECRET_KEY must
// `import "server-only"` so a client-component import fails the build (AC#4).
describe("db/client server-only guard", () => {
  const raw = readFileSync(path.resolve(process.cwd(), "app/lib/db/client.ts"), "utf8");
  // Strip comments so a commented-out line can't satisfy these guards — the
  // assertions must reflect real code, not documentation. (client.ts has no
  // `//` inside string literals, so the naive strip is safe here.)
  const source = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("imports 'server-only' so the secret connection string can't reach the client bundle", () => {
    expect(source).toMatch(/^\s*import\s+["']server-only["'];/m);
  });

  it("reads the connection string from DATABASE_URL", () => {
    expect(source).toContain("process.env.DATABASE_URL");
  });

  it("disables prepared statements for the Supabase transaction pooler", () => {
    expect(source).toMatch(/prepare:\s*false/);
  });
});
