CREATE TABLE "order_cost_authorization" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"order_id" text NOT NULL,
	"actor_user_id" text,
	"reason" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "order_cost_authorization_reason_length" CHECK (char_length("order_cost_authorization"."reason") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE "price_cost_authorization" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"price_minor" bigint NOT NULL,
	"cost_minor" bigint NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	"revoked_reason" text,
	"revoked_by_user_id" text,
	CONSTRAINT "price_cost_authorization_nonnegative" CHECK ("price_cost_authorization"."price_minor" >= 0 AND "price_cost_authorization"."cost_minor" >= 0),
	CONSTRAINT "price_cost_authorization_reason_length" CHECK (char_length("price_cost_authorization"."reason") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE "promo_award" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"promo_id" text NOT NULL,
	"order_id" text NOT NULL,
	"cycle" integer DEFAULT 0 NOT NULL,
	"code" text NOT NULL,
	"origin" text NOT NULL,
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
	CONSTRAINT "promo_award_status_check" CHECK ("promo_award"."status" IN ('activo', 'liberado')),
	CONSTRAINT "promo_award_origin_check" CHECK ("promo_award"."origin" IN ('codigo', 'automatica')),
	CONSTRAINT "promo_award_totals_check" CHECK ("promo_award"."subtotal_minor" >= 0 AND "promo_award"."discount_minor" >= 0 AND "promo_award"."discount_minor" <= "promo_award"."subtotal_minor" AND "promo_award"."tax_minor" >= 0 AND "promo_award"."total_minor" >= 0),
	CONSTRAINT "promo_award_release_check" CHECK (("promo_award"."status" = 'activo' AND "promo_award"."released_at" IS NULL AND "promo_award"."release_reason" IS NULL)
      OR ("promo_award"."status" = 'liberado' AND "promo_award"."released_at" IS NOT NULL AND "promo_award"."release_reason" IN ('cancelado', 'borrador')))
);
--> statement-breakpoint
CREATE TABLE "promo_code_category" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"category_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_category_pk" PRIMARY KEY("promo_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "promo_code_exclusion_category" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"category_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_exclusion_category_pk" PRIMARY KEY("promo_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "promo_code_exclusion_family" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"family_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_exclusion_family_pk" PRIMARY KEY("promo_id","family_id")
);
--> statement-breakpoint
CREATE TABLE "promo_code_exclusion_item" (
	"promo_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "promo_code_exclusion_item_pk" PRIMARY KEY("promo_id","inventory_item_id")
);
--> statement-breakpoint
ALTER TABLE "promo_code" ADD COLUMN "origin" text DEFAULT 'codigo' NOT NULL;--> statement-breakpoint
ALTER TABLE "promo_code" ADD COLUMN "fixed_scope" text;--> statement-breakpoint
ALTER TABLE "promo_code" ADD COLUMN "per_customer_limit" integer;--> statement-breakpoint
ALTER TABLE "promo_code" ADD COLUMN "minimum_eligible_minor" bigint;--> statement-breakpoint
ALTER TABLE "order_cost_authorization" ADD CONSTRAINT "order_cost_authorization_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_cost_authorization" ADD CONSTRAINT "order_cost_authorization_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_cost_authorization" ADD CONSTRAINT "order_cost_authorization_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_cost_authorization" ADD CONSTRAINT "price_cost_authorization_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_cost_authorization" ADD CONSTRAINT "price_cost_authorization_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_cost_authorization" ADD CONSTRAINT "price_cost_authorization_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_cost_authorization" ADD CONSTRAINT "price_cost_authorization_revoked_by_user_id_user_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_award" ADD CONSTRAINT "promo_award_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_award" ADD CONSTRAINT "promo_award_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_award" ADD CONSTRAINT "promo_award_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_award" ADD CONSTRAINT "promo_award_released_by_user_id_user_id_fk" FOREIGN KEY ("released_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_award" ADD CONSTRAINT "promo_award_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_category" ADD CONSTRAINT "promo_code_category_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_category" ADD CONSTRAINT "promo_code_category_category_id_inventory_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_category" ADD CONSTRAINT "promo_code_category_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_category" ADD CONSTRAINT "promo_code_exclusion_category_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_category" ADD CONSTRAINT "promo_code_exclusion_category_category_id_inventory_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_category" ADD CONSTRAINT "promo_code_exclusion_category_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_family" ADD CONSTRAINT "promo_code_exclusion_family_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_family" ADD CONSTRAINT "promo_code_exclusion_family_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_family" ADD CONSTRAINT "promo_code_exclusion_family_family_fk" FOREIGN KEY ("organization_id","family_id") REFERENCES "public"."inventory_family"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_item" ADD CONSTRAINT "promo_code_exclusion_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_item" ADD CONSTRAINT "promo_code_exclusion_item_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_exclusion_item" ADD CONSTRAINT "promo_code_exclusion_item_promo_fk" FOREIGN KEY ("organization_id","promo_id") REFERENCES "public"."promo_code"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_cost_authorization_org_order_idx" ON "order_cost_authorization" USING btree ("organization_id","order_id","created_at");--> statement-breakpoint
CREATE INDEX "price_cost_authorization_org_item_created_idx" ON "price_cost_authorization" USING btree ("organization_id","inventory_item_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "price_cost_authorization_active_item_uq" ON "price_cost_authorization" USING btree ("organization_id","inventory_item_id") WHERE "price_cost_authorization"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "promo_award_org_order_idx" ON "promo_award" USING btree ("organization_id","order_id","created_at");--> statement-breakpoint
CREATE INDEX "promo_award_org_promo_status_idx" ON "promo_award" USING btree ("organization_id","promo_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_award_active_promo_order_uq" ON "promo_award" USING btree ("organization_id","order_id","promo_id") WHERE "promo_award"."status" = 'activo';--> statement-breakpoint
CREATE UNIQUE INDEX "promo_award_order_cycle_promo_uq" ON "promo_award" USING btree ("organization_id","order_id","cycle","promo_id");--> statement-breakpoint
CREATE INDEX "promo_code_category_org_category_idx" ON "promo_code_category" USING btree ("organization_id","category_id");--> statement-breakpoint
CREATE INDEX "promo_code_exclusion_category_org_category_idx" ON "promo_code_exclusion_category" USING btree ("organization_id","category_id");--> statement-breakpoint
CREATE INDEX "promo_code_exclusion_family_org_family_idx" ON "promo_code_exclusion_family" USING btree ("organization_id","family_id");--> statement-breakpoint
CREATE INDEX "promo_code_exclusion_item_org_item_idx" ON "promo_code_exclusion_item" USING btree ("organization_id","inventory_item_id");--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_origin_check" CHECK ("promo_code"."origin" IN ('codigo', 'automatica'));--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_fixed_scope_check" CHECK ("promo_code"."fixed_scope" IS NULL OR "promo_code"."fixed_scope" IN ('global', 'linea'));--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_per_customer_nonnegative" CHECK ("promo_code"."per_customer_limit" IS NULL OR "promo_code"."per_customer_limit" >= 0);--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_minimum_nonnegative" CHECK ("promo_code"."minimum_eligible_minor" IS NULL OR "promo_code"."minimum_eligible_minor" >= 0);