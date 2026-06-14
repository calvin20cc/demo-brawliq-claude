CREATE TABLE "revalidate_idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"key" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_revalidate_idempotency_keys_key" ON "revalidate_idempotency_keys" USING btree ("key");--> statement-breakpoint
CREATE INDEX "idx_revalidate_idempotency_keys_expires_at" ON "revalidate_idempotency_keys" USING btree ("expires_at");