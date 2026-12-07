ALTER TABLE "inventory_item" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "image_fit" text DEFAULT 'cover' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD COLUMN "image_bg" text DEFAULT 'auto' NOT NULL;