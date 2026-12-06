ALTER TABLE "school_exemptions" ADD COLUMN "applies_to" text;--> statement-breakpoint
ALTER TABLE "school_payments" ADD COLUMN "receipt_text" text;--> statement-breakpoint
ALTER TABLE "school_payments" ADD COLUMN "imported" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "school_receipt_books" ADD COLUMN "prefix" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "school_receipt_books" ADD COLUMN "name" text DEFAULT '' NOT NULL;