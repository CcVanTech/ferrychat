CREATE TABLE "bulk_message" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"segment_id" text,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"template_id" text,
	"simulated" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bulk_message_recipient" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"bulk_message_id" text NOT NULL,
	"contact_id" text,
	"contact_name" text NOT NULL,
	"mode" text NOT NULL,
	"rendered_text" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_segment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"color" text DEFAULT 'indigo' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "segment_id" text;--> statement-breakpoint
ALTER TABLE "bulk_message" ADD CONSTRAINT "bulk_message_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message" ADD CONSTRAINT "bulk_message_segment_id_contact_segment_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."contact_segment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message" ADD CONSTRAINT "bulk_message_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message" ADD CONSTRAINT "bulk_message_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message_recipient" ADD CONSTRAINT "bulk_message_recipient_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message_recipient" ADD CONSTRAINT "bulk_message_recipient_bulk_message_id_bulk_message_id_fk" FOREIGN KEY ("bulk_message_id") REFERENCES "public"."bulk_message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_message_recipient" ADD CONSTRAINT "bulk_message_recipient_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_segment" ADD CONSTRAINT "contact_segment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bulk_message_org_idx" ON "bulk_message" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "bulk_recipient_msg_idx" ON "bulk_message_recipient" USING btree ("bulk_message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_segment_org_name_uq" ON "contact_segment" USING btree ("organization_id","name");--> statement-breakpoint
ALTER TABLE "contact" ADD CONSTRAINT "contact_segment_id_contact_segment_id_fk" FOREIGN KEY ("segment_id") REFERENCES "public"."contact_segment"("id") ON DELETE set null ON UPDATE no action;