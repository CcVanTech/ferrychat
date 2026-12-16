CREATE TABLE "inventory_family" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "family_id" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "restock_date" text;--> statement-breakpoint
ALTER TABLE "inventory_family" ADD CONSTRAINT "inventory_family_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_family_org_idx" ON "inventory_family" USING btree ("organization_id","parent_id","position");--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_family_id_inventory_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."inventory_family"("id") ON DELETE set null ON UPDATE no action;