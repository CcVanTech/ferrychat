ALTER TABLE "business_setting" ADD COLUMN "zona_fiscal" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "periodos_fiscales" jsonb;--> statement-breakpoint
ALTER TABLE "order_status_event" ADD COLUMN "fotografia_fiscal" jsonb;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_periodos_fiscales_array" CHECK (jsonb_typeof("inventory_item"."periodos_fiscales") = 'array');--> statement-breakpoint
ALTER TABLE "order_status_event" ADD CONSTRAINT "order_status_event_fotografia_confirmacion" CHECK ("order_status_event"."fotografia_fiscal" IS NULL OR ("order_status_event"."from_status" IS NOT DISTINCT FROM 'borrador' AND "order_status_event"."to_status" = 'confirmado'));