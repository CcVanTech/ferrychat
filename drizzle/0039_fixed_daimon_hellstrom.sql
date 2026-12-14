CREATE INDEX IF NOT EXISTS "customer_order_org_contact_created_idx" ON "customer_order" USING btree ("organization_id","contact_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_order_org_created_idx" ON "customer_order" USING btree ("organization_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_order_line_inventory_item_idx" ON "customer_order_line" USING btree ("inventory_item_id");
