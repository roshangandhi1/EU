CREATE TABLE "school_measurements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"created_by" text NOT NULL,
	"device_id" text NOT NULL,
	"device_time" timestamp with time zone NOT NULL,
	"server_time" timestamp with time zone NOT NULL,
	"updated_server_time" timestamp with time zone NOT NULL,
	"edited_device_time" timestamp with time zone NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"field_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"clock_suspect" boolean DEFAULT false NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"student_id" uuid NOT NULL,
	"measured_on" date NOT NULL,
	"height_cm" double precision,
	"weight_kg" double precision
);
--> statement-breakpoint
ALTER TABLE "school_classes" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "school_classes" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "school_payments" ADD COLUMN "corrects_id" uuid;--> statement-breakpoint
ALTER TABLE "school_students" ADD COLUMN "remarks" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "school_measurements_student" ON "school_measurements" USING btree ("student_id");