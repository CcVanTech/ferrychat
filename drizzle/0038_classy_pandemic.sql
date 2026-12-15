CREATE TABLE "order_change_event" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"order_id" text NOT NULL,
	"kind" text NOT NULL,
	"actor_user_id" text,
	"occurred_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "delivery_type" text DEFAULT 'retiro' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "order_change_event" ADD CONSTRAINT "order_change_event_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_change_event" ADD CONSTRAINT "order_change_event_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_change_event" ADD CONSTRAINT "order_change_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_change_event_org_order_idx" ON "order_change_event" USING btree ("organization_id","order_id","occurred_at");--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_delivery_type_check" CHECK ("customer_order"."delivery_type" IN ('retiro', 'domicilio'));--> statement-breakpoint
UPDATE "customer_order" SET "delivery_type" = 'domicilio' WHERE "delivery_address" IS NOT NULL AND "delivery_address" <> '';
