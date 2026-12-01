ALTER TABLE "borehole_faults" ALTER COLUMN "severity" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "borehole_settings" ADD COLUMN "ticket_types" jsonb;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "kind" text DEFAULT 'fault' NOT NULL;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "source" text DEFAULT 'visit' NOT NULL;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "type_key" text;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "assignee_id" text;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "closed_outcome" text;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "closed_note" text;--> statement-breakpoint
ALTER TABLE "borehole_faults" ADD COLUMN "closed_by" text;--> statement-breakpoint
CREATE INDEX "borehole_faults_site_idx" ON "borehole_faults" USING btree ("scope_id","closed_on");