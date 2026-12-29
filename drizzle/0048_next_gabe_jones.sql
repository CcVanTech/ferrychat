CREATE TABLE "order_refund" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"order_id" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"reason" text NOT NULL,
	"paid_at" timestamp NOT NULL,
	"actor_user_id" text,
	"idempotency_key" text,
	"voided_at" timestamp,
	"voided_by_user_id" text,
	"void_reason" text,
	"void_idempotency_key" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "order_refund_amount_positive" CHECK ("order_refund"."amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "order_refund" ADD CONSTRAINT "order_refund_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_refund" ADD CONSTRAINT "order_refund_order_id_customer_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_refund" ADD CONSTRAINT "order_refund_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_refund" ADD CONSTRAINT "order_refund_voided_by_user_id_user_id_fk" FOREIGN KEY ("voided_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_refund_org_order_idx" ON "order_refund" USING btree ("organization_id","order_id","paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "order_refund_order_idempotency_uq" ON "order_refund" USING btree ("order_id","idempotency_key") WHERE "order_refund"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "order_refund_order_void_idempotency_uq" ON "order_refund" USING btree ("order_id","void_idempotency_key") WHERE "order_refund"."void_idempotency_key" IS NOT NULL;