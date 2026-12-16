CREATE TABLE "contact_address" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"label" text NOT NULL,
	"street" text NOT NULL,
	"cross_street" text,
	"house_number" text,
	"sector" text,
	"city" text NOT NULL,
	"reference" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "payment_reminder_at" timestamp;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "payment_reminder_note" text;--> statement-breakpoint
ALTER TABLE "contact_address" ADD CONSTRAINT "contact_address_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_address" ADD CONSTRAINT "contact_address_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_address_org_contact_idx" ON "contact_address" USING btree ("organization_id","contact_id");