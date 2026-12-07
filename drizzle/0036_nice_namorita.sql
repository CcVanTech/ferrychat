CREATE TABLE "inventory_category" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"icon" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_category_name_length" CHECK (char_length("inventory_category"."name") BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "category_id" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "image_asset_id" text;--> statement-breakpoint
ALTER TABLE "inventory_category" ADD CONSTRAINT "inventory_category_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_category_org_key_uq" ON "inventory_category" USING btree ("organization_id","name_key");--> statement-breakpoint
CREATE INDEX "inventory_category_org_pos_idx" ON "inventory_category" USING btree ("organization_id","position");--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_category_id_inventory_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_image_asset_id_media_asset_id_fk" FOREIGN KEY ("image_asset_id") REFERENCES "public"."media_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_item_org_category_idx" ON "inventory_item" USING btree ("organization_id","category_id");