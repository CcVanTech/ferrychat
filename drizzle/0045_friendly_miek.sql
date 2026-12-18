CREATE TABLE "promo_code" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"network" text,
	"kind" text NOT NULL,
	"value_minor" integer NOT NULL,
	"applies_to_all" boolean DEFAULT true NOT NULL,
	"valid_from" text,
	"valid_to" text,
	"max_uses" integer,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promo_code_item" (
	"promo_id" text NOT NULL,
	"inventory_item_id" text NOT NULL,
	CONSTRAINT "promo_code_item_promo_id_inventory_item_id_pk" PRIMARY KEY("promo_id","inventory_item_id")
);
--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "promo_code_id" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "discount_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promo_code" ADD CONSTRAINT "promo_code_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_item" ADD CONSTRAINT "promo_code_item_promo_id_promo_code_id_fk" FOREIGN KEY ("promo_id") REFERENCES "public"."promo_code"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_item" ADD CONSTRAINT "promo_code_item_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "promo_code_org_code_uq" ON "promo_code" USING btree ("organization_id","code");--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_promo_code_id_promo_code_id_fk" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_code"("id") ON DELETE set null ON UPDATE no action;