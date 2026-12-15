CREATE TABLE "customer_order" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"conversation_id" text,
	"contact_id" text NOT NULL,
	"status" text DEFAULT 'borrador' NOT NULL,
	"delivery_address" text,
	"currency" text NOT NULL,
	"subtotal_minor" bigint DEFAULT 0 NOT NULL,
	"tax_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint DEFAULT 0 NOT NULL,
	"confirmed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "customer_order_totals_nonnegative" CHECK ("customer_order"."subtotal_minor" >= 0 AND "customer_order"."tax_minor" >= 0 AND "customer_order"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customer_order_line" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"order_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"tax_rate_bps" integer,
	"line_subtotal_minor" bigint NOT NULL,
	"line_tax_minor" bigint NOT NULL,
	CONSTRAINT "customer_order_line_quantity_positive" CHECK ("customer_order_line"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_item" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"price_minor" bigint NOT NULL,
	"tax_rate_bps" integer,
	"stock" integer DEFAULT 0 NOT NULL,
	"minimum_stock" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_item_price_nonnegative" CHECK ("inventory_item"."price_minor" >= 0),
	CONSTRAINT "inventory_item_tax_range" CHECK ("inventory_item"."tax_rate_bps" IS NULL OR ("inventory_item"."tax_rate_bps" >= 0 AND "inventory_item"."tax_rate_bps" <= 10000)),
	CONSTRAINT "inventory_item_stock_nonnegative" CHECK ("inventory_item"."stock" >= 0),
	CONSTRAINT "inventory_item_minimum_nonnegative" CHECK ("inventory_item"."minimum_stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_movement" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	"order_id" text,
	"kind" text NOT NULL,
	"quantity_delta" integer NOT NULL,
	"stock_after" integer NOT NULL,
	"reason" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"actor_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movement_delta_nonzero" CHECK ("inventory_movement"."quantity_delta" <> 0),
	CONSTRAINT "inventory_movement_stock_nonnegative" CHECK ("inventory_movement"."stock_after" >= 0)
);
--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD CONSTRAINT "customer_order_line_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD CONSTRAINT "customer_order_line_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD CONSTRAINT "customer_order_line_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_order_org_status_idx" ON "customer_order" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "customer_order_org_conversation_idx" ON "customer_order" USING btree ("organization_id","conversation_id");--> statement-breakpoint
CREATE INDEX "customer_order_line_org_order_idx" ON "customer_order_line" USING btree ("organization_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_item_org_sku_uq" ON "inventory_item" USING btree ("organization_id","sku");--> statement-breakpoint
CREATE INDEX "inventory_item_org_stock_idx" ON "inventory_item" USING btree ("organization_id","stock");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_movement_org_idempotency_uq" ON "inventory_movement" USING btree ("organization_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "inventory_movement_org_item_created_idx" ON "inventory_movement" USING btree ("organization_id","inventory_item_id","created_at");