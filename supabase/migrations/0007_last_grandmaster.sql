CREATE TABLE "prediction_outcomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fight_id" uuid NOT NULL,
	"actual_winner_id" uuid,
	"completed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fight_id" uuid NOT NULL,
	"prob_fighter_a" double precision NOT NULL,
	"confidence_band" text NOT NULL,
	"model_version" text NOT NULL,
	"generated_at" timestamp with time zone NOT NULL,
	"calibration_bucket" text NOT NULL,
	CONSTRAINT "predictions_prob_range" CHECK ("predictions"."prob_fighter_a" >= 0 AND "predictions"."prob_fighter_a" <= 1)
);
--> statement-breakpoint
ALTER TABLE "prediction_outcomes" ADD CONSTRAINT "prediction_outcomes_fight_id_fights_id_fk" FOREIGN KEY ("fight_id") REFERENCES "public"."fights"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_outcomes" ADD CONSTRAINT "prediction_outcomes_actual_winner_id_fighters_id_fk" FOREIGN KEY ("actual_winner_id") REFERENCES "public"."fighters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_fight_id_fights_id_fk" FOREIGN KEY ("fight_id") REFERENCES "public"."fights"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_prediction_outcomes_fight_id" ON "prediction_outcomes" USING btree ("fight_id");--> statement-breakpoint
CREATE INDEX "idx_prediction_outcomes_actual_winner_id" ON "prediction_outcomes" USING btree ("actual_winner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_predictions_fight_id_model_version" ON "predictions" USING btree ("fight_id","model_version");