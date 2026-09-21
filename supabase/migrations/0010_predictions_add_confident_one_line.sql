ALTER TABLE "predictions" ADD COLUMN "confident" boolean NOT NULL DEFAULT true;
ALTER TABLE "predictions" ADD COLUMN "one_line" text;
