ALTER TABLE "rounds" DROP CONSTRAINT "rounds_fight_id_fights_id_fk";
--> statement-breakpoint
ALTER TABLE "fighters" ADD COLUMN "stance" text;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_fight_id_fights_id_fk" FOREIGN KEY ("fight_id") REFERENCES "public"."fights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_rounds_fighter_id" ON "rounds" USING btree ("fighter_id");