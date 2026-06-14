CREATE TYPE "public"."fight_status" AS ENUM('scheduled', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."ingest_status" AS ENUM('running', 'success', 'failed');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"timestamp" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"actor_role" text,
	"action" text NOT NULL,
	"target_table" text,
	"target_id" uuid,
	"payload_jsonb" jsonb,
	"request_id" uuid
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"league_id" uuid NOT NULL,
	"data_source" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"event_date" timestamp with time zone,
	"location" text
);
--> statement-breakpoint
CREATE TABLE "fighters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"league_id" uuid NOT NULL,
	"data_source" text NOT NULL,
	"slug" text NOT NULL,
	"full_name" text NOT NULL,
	"nickname" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"league_id" uuid NOT NULL,
	"data_source" text NOT NULL,
	"event_id" uuid NOT NULL,
	"fighter_a_id" uuid NOT NULL,
	"fighter_b_id" uuid NOT NULL,
	"weight_class" text NOT NULL,
	"scheduled_rounds" integer NOT NULL,
	"bout_order" integer,
	"status" "fight_status" DEFAULT 'scheduled' NOT NULL,
	"winner_id" uuid,
	"method" text,
	"end_round" integer
);
--> statement-breakpoint
CREATE TABLE "ingest_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" "ingest_status" DEFAULT 'running' NOT NULL,
	"records_processed" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "leagues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"league_id" uuid NOT NULL,
	"data_source" text NOT NULL,
	"fight_id" uuid NOT NULL,
	"fighter_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"knockdowns" integer,
	"sig_strikes_landed" integer,
	"sig_strikes_attempted" integer,
	"takedowns_landed" integer,
	"takedowns_attempted" integer,
	"control_time_seconds" integer
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fighters" ADD CONSTRAINT "fighters_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fights" ADD CONSTRAINT "fights_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fights" ADD CONSTRAINT "fights_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fights" ADD CONSTRAINT "fights_fighter_a_id_fighters_id_fk" FOREIGN KEY ("fighter_a_id") REFERENCES "public"."fighters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fights" ADD CONSTRAINT "fights_fighter_b_id_fighters_id_fk" FOREIGN KEY ("fighter_b_id") REFERENCES "public"."fighters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fights" ADD CONSTRAINT "fights_winner_id_fighters_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."fighters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_fight_id_fights_id_fk" FOREIGN KEY ("fight_id") REFERENCES "public"."fights"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_fighter_id_fighters_id_fk" FOREIGN KEY ("fighter_id") REFERENCES "public"."fighters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_events_league_id_slug" ON "events" USING btree ("league_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_fighters_league_id_slug" ON "fighters" USING btree ("league_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_fights_event_id_fighter_a_id_fighter_b_id" ON "fights" USING btree ("event_id","fighter_a_id","fighter_b_id");--> statement-breakpoint
CREATE INDEX "idx_fights_event_id" ON "fights" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_leagues_slug" ON "leagues" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_rounds_fight_id_fighter_id_round_number" ON "rounds" USING btree ("fight_id","fighter_id","round_number");