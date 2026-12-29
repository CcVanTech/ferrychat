CREATE TABLE "promo_code" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"code" text NOT NULL,
	"code_key" text NOT NULL,
	"description" text,
	"kind" text NOT NULL,
	"percent_bps" integer,
	"fixed_value_minor" bigint,
	"currency" text,
	"applies_to_all" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"max_uses" integer,
	"network" text,
	"created_by_user_id" text,
	"updated_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "promo_code_code_length" CHECK (char_length("promo_code"."code") BETWEEN 2 AND 30),
	CONSTRAINT "promo_code_kind_check" CHECK ("promo_code"."kind" IN ('percent', 'fixed')),
	CONSTRAINT "promo_code_value_check" CHECK (("promo_code"."kind" = 'percent' AND "promo_code"."percent_bps" BETWEEN 1 AND 10000 AND "promo_code"."fixed_value_minor" IS NULL AND "promo_code"."currency" IS NULL)
        OR ("promo_code"."kind" = 'fixed' AND "promo_code"."percent_bps" IS NULL AND "promo_code"."fixed_value_minor" > 0 AND "promo_code"."currency" IS NOT NULL)),
	CONSTRAINT "promo_code_max_uses_nonnegative" CHECK ("promo_code"."max_uses" IS NULL OR "promo_code"."max_uses" >= 0),
	CONSTRAINT "promo_code_valid_range" CHECK ("promo_code"."valid_from" IS NULL OR "promo_code"."valid_to" IS NULL OR "promo_code"."valid_from" <= "promo_code"."valid_to"),
	CONSTRAINT "promo_code_time_zone_nonempty" CHECK (char_length("promo_code"."time_zone") BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE TABLE "promo_code_family" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"family_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_family_pk" PRIMARY KEY("promo_id","family_id")
);
--> statement-breakpoint
CREATE TABLE "promo_code_item" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_item_pk" PRIMARY KEY("promo_id","inventory_item_id")
);
--> statement-breakpoint
CREATE TABLE "promo_redemption" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"promo_id" text NOT NULL,
	"order_id" text NOT NULL,
	"cycle" integer DEFAULT 0 NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"percent_bps" integer,
	"fixed_value_minor" bigint,
	"currency" text NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"discount_minor" bigint NOT NULL,
	"tax_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"breakdown" jsonb NOT NULL,
	"status" text DEFAULT 'activo' NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"released_at" timestamp,
	"released_by_user_id" text,
	"release_reason" text,
	CONSTRAINT "promo_redemption_status_check" CHECK ("promo_redemption"."status" IN ('activo', 'liberado')),
	CONSTRAINT "promo_redemption_totals_check" CHECK ("promo_redemption"."subtotal_minor" >= 0 AND "promo_redemption"."discount_minor" >= 0 AND "promo_redemption"."discount_minor" <= "promo_redemption"."subtotal_minor" AND "promo_redemption"."tax_minor" >= 0 AND "promo_redemption"."total_minor" >= 0),
	CONSTRAINT "promo_redemption_release_check" CHECK (("promo_redemption"."status" = 'activo' AND "promo_redemption"."released_at" IS NULL AND "promo_redemption"."release_reason" IS NULL)
      OR ("promo_redemption"."status" = 'liberado' AND "promo_redemption"."released_at" IS NOT NULL AND "promo_redemption"."release_reason" IN ('cancelado', 'borrador')))
);
--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "discount_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD COLUMN "line_discount_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_family" ADD CONSTRAINT "promo_code_family_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_family" ADD CONSTRAINT "promo_code_family_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_family" ADD CONSTRAINT "promo_code_family_family_fk" FOREIGN KEY ("organization_id","family_id") REFERENCES "public"."inventory_family"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_item" ADD CONSTRAINT "promo_code_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_item" ADD CONSTRAINT "promo_code_item_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_item" ADD CONSTRAINT "promo_code_item_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemption" ADD CONSTRAINT "promo_redemption_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemption" ADD CONSTRAINT "promo_redemption_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemption" ADD CONSTRAINT "promo_redemption_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemption" ADD CONSTRAINT "promo_redemption_released_by_user_id_user_id_fk" FOREIGN KEY ("released_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_redemption" ADD CONSTRAINT "promo_redemption_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "promo_code_org_code_key_uq" ON "promo_code" USING btree ("organization_id","code_key");--> statement-breakpoint
CREATE INDEX "promo_code_org_created_idx" ON "promo_code" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "promo_code_family_org_family_idx" ON "promo_code_family" USING btree ("organization_id","family_id");--> statement-breakpoint
CREATE INDEX "promo_code_item_org_item_idx" ON "promo_code_item" USING btree ("organization_id","inventory_item_id");--> statement-breakpoint
CREATE INDEX "promo_redemption_org_order_idx" ON "promo_redemption" USING btree ("organization_id","order_id","created_at");--> statement-breakpoint
CREATE INDEX "promo_redemption_org_promo_status_idx" ON "promo_redemption" USING btree ("organization_id","promo_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemption_active_order_uq" ON "promo_redemption" USING btree ("organization_id","order_id") WHERE "promo_redemption"."status" = 'activo';--> statement-breakpoint
CREATE UNIQUE INDEX "promo_redemption_order_cycle_uq" ON "promo_redemption" USING btree ("organization_id","order_id","cycle");--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_discount_bounds" CHECK ("customer_order"."discount_minor" >= 0 AND "customer_order"."discount_minor" <= "customer_order"."subtotal_minor");--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD CONSTRAINT "customer_order_line_discount_bounds" CHECK ("customer_order_line"."line_discount_minor" >= 0 AND "customer_order_line"."line_discount_minor" <= "customer_order_line"."line_subtotal_minor");