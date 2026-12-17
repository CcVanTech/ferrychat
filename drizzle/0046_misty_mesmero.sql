CREATE TABLE "business_setting" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"tax_id" text,
	"phone" text,
	"city" text,
	"address" text,
	"default_tax_bps" integer DEFAULT 1500 NOT NULL,
	"payment_methods" text DEFAULT 'efectivo,transferencia,tarjeta' NOT NULL,
	"transfer_info" text,
	"reminder_days" integer,
	"label_format" text DEFAULT 'a4' NOT NULL,
	"label_per_sheet" integer DEFAULT 8 NOT NULL,
	"label_show_phone" boolean DEFAULT true NOT NULL,
	"label_show_balance" boolean DEFAULT true NOT NULL,
	"member_perms" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "business_setting" ADD CONSTRAINT "business_setting_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;