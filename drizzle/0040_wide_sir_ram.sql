CREATE TABLE "business_setting" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"payments" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"company" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"printing" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_address" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"label" text,
	"street" text NOT NULL,
	"city" text,
	"sector" text,
	"reference" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_payment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"order_id" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"paid_at" timestamp NOT NULL,
	"created_by_user_id" text,
	"voided_at" timestamp,
	"voided_by_user_id" text,
	"void_reason" text,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "order_payment_amount_positive" CHECK ("order_payment"."amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "delivery_date" date;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "delivery_address_id" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "ship_date" date;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "shipment_state" text DEFAULT 'pendiente' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "restock_date" date;--> statement-breakpoint
ALTER TABLE "business_setting" ADD CONSTRAINT "business_setting_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_address" ADD CONSTRAINT "contact_address_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_address" ADD CONSTRAINT "contact_address_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_payment" ADD CONSTRAINT "order_payment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_payment" ADD CONSTRAINT "order_payment_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_payment" ADD CONSTRAINT "order_payment_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_payment" ADD CONSTRAINT "order_payment_voided_by_user_id_user_id_fk" FOREIGN KEY ("voided_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_address_org_contact_idx" ON "contact_address" USING btree ("organization_id","contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_address_one_primary_uq" ON "contact_address" USING btree ("contact_id") WHERE "contact_address"."is_primary";--> statement-breakpoint
CREATE INDEX "order_payment_org_order_idx" ON "order_payment" USING btree ("organization_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_payment_order_idempotency_uq" ON "order_payment" USING btree ("order_id","idempotency_key") WHERE "order_payment"."idempotency_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_delivery_address_id_contact_address_id_fk" FOREIGN KEY ("delivery_address_id") REFERENCES "public"."contact_address"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_order_org_ship_date_idx" ON "customer_order" USING btree ("organization_id","ship_date");--> statement-breakpoint
ALTER TABLE "contact" ADD CONSTRAINT "contact_origin_check" CHECK ("contact"."origin" IS NULL OR "contact"."origin" IN ('instagram', 'facebook', 'tiktok', 'whatsapp', 'otro'));--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_shipment_state_check" CHECK ("customer_order"."shipment_state" IN ('pendiente', 'en_camino'));