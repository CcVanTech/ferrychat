ALTER TABLE "customer_order_line" ADD COLUMN "unit_cost_minor" bigint;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "cost_minor" bigint;--> statement-breakpoint
ALTER TABLE "customer_order_line" ADD CONSTRAINT "customer_order_line_cost_nonnegative" CHECK ("customer_order_line"."unit_cost_minor" IS NULL OR "customer_order_line"."unit_cost_minor" >= 0);--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_cost_nonnegative" CHECK ("inventory_item"."cost_minor" IS NULL OR "inventory_item"."cost_minor" >= 0);