ALTER TABLE "business_setting" ADD COLUMN "default_collection_mode" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "collection_mode" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "collection_responsible_member_id" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_collection_responsible_member_id_member_id_fk" FOREIGN KEY ("collection_responsible_member_id") REFERENCES "public"."member"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_order_org_collection_responsible_idx" ON "customer_order" USING btree ("organization_id","collection_responsible_member_id");--> statement-breakpoint
ALTER TABLE "business_setting" ADD CONSTRAINT "business_setting_default_collection_mode_check" CHECK ("business_setting"."default_collection_mode" IN ('anticipado', 'credito', 'contraentrega'));--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_collection_mode_check" CHECK ("customer_order"."collection_mode" IN ('anticipado', 'credito', 'contraentrega'));