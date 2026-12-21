CREATE TABLE "inventory_family" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	CONSTRAINT "inventory_family_not_own_parent" CHECK ("inventory_family"."parent_id" <> "inventory_family"."id"),
	CONSTRAINT "inventory_family_name_length" CHECK (char_length("inventory_family"."name") BETWEEN 1 AND 60 AND "inventory_family"."name_key" <> '')
);
--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "family_id" text;--> statement-breakpoint
ALTER TABLE "inventory_family" ADD CONSTRAINT "inventory_family_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_family_org_id_uq" ON "inventory_family" USING btree ("organization_id","id");--> statement-breakpoint
ALTER TABLE "inventory_family" ADD CONSTRAINT "inventory_family_parent_fk" FOREIGN KEY ("organization_id","parent_id") REFERENCES "public"."inventory_family"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_family_root_name_uq" ON "inventory_family" USING btree ("organization_id","name_key") WHERE "inventory_family"."parent_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_family_child_name_uq" ON "inventory_family" USING btree ("organization_id","parent_id","name_key") WHERE "inventory_family"."parent_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_family_fk" FOREIGN KEY ("organization_id","family_id") REFERENCES "public"."inventory_family"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_item_org_family_idx" ON "inventory_item" USING btree ("organization_id","family_id");
