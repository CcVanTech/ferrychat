ALTER TABLE "contact" ADD COLUMN "tax_id" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "company" text;--> statement-breakpoint
ALTER TABLE "contact_address" ADD COLUMN "province" text;--> statement-breakpoint
ALTER TABLE "contact_address" ADD COLUMN "is_primary" boolean DEFAULT false NOT NULL;