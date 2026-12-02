ALTER TABLE "programme_period_indicators" ADD COLUMN "planned_for_trigger" numeric;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress" numeric;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress_as_at" date;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress_note" text;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress_evidence_url" text;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress_by" text;--> statement-breakpoint
ALTER TABLE "programme_period_indicators" ADD COLUMN "progress_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "programme_periods" ADD COLUMN "trigger_share" numeric;--> statement-breakpoint
ALTER TABLE "programme_periods" ADD COLUMN "trigger_on" date;--> statement-breakpoint
-- Period 2: the next third-party assessment can be engaged at 70% of the period's total value; planned for 15 May 2027 (Roshan, 2 Dec 2026).
UPDATE "programme_periods" SET "trigger_share" = 0.7, "trigger_on" = '2027-05-15' WHERE "n" = 2 AND "starts_on" = '2026-10-17';--> statement-breakpoint
-- The plan to reach the trigger, per indicator (units in period 2).
UPDATE "programme_period_indicators" AS i SET "planned_for_trigger" = v.planned
FROM (VALUES ('1.1.1', 36), ('1.2.3', 480), ('2.1.1', 400), ('2.2.1', 260), ('3.1.1', 1), ('3.1.2', 1), ('3.1.3', 1), ('3.1.4', 350), ('3.2.1', 1), ('3.2.2', 550)) AS v(code, planned)
WHERE i."period_n" = 2 AND i."code" = v.code AND EXISTS (SELECT 1 FROM "programme_periods" p WHERE p."n" = 2 AND p."starts_on" = '2026-10-17');--> statement-breakpoint
-- Smallholders registered in period 2 so far (153 as at 2 Dec 2026, from Roshan's plan).
UPDATE "programme_period_indicators" SET "progress" = 153, "progress_as_at" = '2026-12-02', "progress_note" = 'From the programme''s 70% plan (2 Dec 2026).'
WHERE "period_n" = 2 AND "code" = '1.2.3' AND EXISTS (SELECT 1 FROM "programme_periods" p WHERE p."n" = 2 AND p."starts_on" = '2026-10-17');
