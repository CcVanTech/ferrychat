CREATE TABLE "send_request" (
	"organization_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"client_key" text NOT NULL,
	"status" text NOT NULL,
	"message_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "send_request_organization_id_conversation_id_client_key_pk" PRIMARY KEY("organization_id","conversation_id","client_key")
);
--> statement-breakpoint
ALTER TABLE "send_request" ADD CONSTRAINT "send_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "send_request" ADD CONSTRAINT "send_request_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movement_org_created_idx" ON "inventory_movement" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE INDEX "order_change_event_org_occurred_idx" ON "order_change_event" USING btree ("organization_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "order_payment_org_created_idx" ON "order_payment" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE INDEX "order_payment_org_voided_idx" ON "order_payment" USING btree ("organization_id","voided_at","id") WHERE "order_payment"."voided_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "order_status_event_org_occurred_idx" ON "order_status_event" USING btree ("organization_id","occurred_at","id");