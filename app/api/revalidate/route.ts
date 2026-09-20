import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { lt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/app/lib/db/client";
import { revalidateIdempotencyKeys } from "@/app/lib/db/schema";

// `export const dynamic = "force-dynamic"` was removed: it is incompatible with
// nextConfig.cacheComponents = true (enabled in Story 1.10). POST handlers are
// inherently dynamic (they read the request body) and do not need this export.

const RequestSchema = z
  .object({
    paths: z.array(z.string()).max(50).default([]),
    tags: z.array(z.string()).max(50).default([]),
  })
  .refine((d) => d.paths.length + d.tags.length > 0, {
    message: "At least one path or tag is required.",
  });

function problem(status: number, title: string, detail: string): Response {
  return Response.json({ type: "about:blank", title, status, detail }, { status });
}

function verifyHmac(rawBody: string, authHeader: string | null): boolean {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !authHeader) return false;

  const match = authHeader.match(/^Bearer\s+(\d+)\.([0-9a-f]+)$/i);
  if (!match) return false;

  const [, tsStr, sig] = match;
  const ts = Number(tsStr);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(ts) || Math.abs(now - ts) > 60) return false;

  const expected = createHmac("sha256", secret).update(`${tsStr}.${rawBody}`).digest("hex");

  try {
    return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();

  if (!verifyHmac(rawBody, request.headers.get("authorization"))) {
    return problem(401, "Unauthorized", "Invalid or expired authorization token.");
  }

  let parsed: z.infer<typeof RequestSchema>;
  try {
    parsed = RequestSchema.parse(JSON.parse(rawBody));
  } catch {
    return problem(400, "Bad Request", "Request body must include at least one valid path or tag.");
  }

  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) {
    let inserted: { id: string }[];
    try {
      const now = new Date();
      // Fire-and-forget: expired-key cleanup must not block or fail the idempotency check.
      void db.delete(revalidateIdempotencyKeys).where(lt(revalidateIdempotencyKeys.expiresAt, now));

      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      inserted = await db
        .insert(revalidateIdempotencyKeys)
        .values({ key: idempotencyKey, expiresAt })
        .onConflictDoNothing()
        .returning({ id: revalidateIdempotencyKeys.id });
    } catch {
      return problem(503, "Service Unavailable", "Idempotency store temporarily unavailable.");
    }

    if (inserted.length === 0) {
      return Response.json({ revalidated: false, reason: "duplicate" });
    }
  }

  for (const path of parsed.paths) {
    revalidatePath(path);
  }
  for (const tag of parsed.tags) {
    // "max" = stale-while-revalidate semantics; recommended per Next.js 16 docs.
    revalidateTag(tag, "max");
  }

  return Response.json({
    revalidated: true,
    pathCount: parsed.paths.length,
    tagCount: parsed.tags.length,
  });
}
