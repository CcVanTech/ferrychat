ALTER TABLE "contact" ADD COLUMN "national_id" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "customer_order" ADD COLUMN "payment_follow_up_note" text;--> statement-breakpoint
CREATE INDEX "contact_org_national_id_idx" ON "contact" USING btree ("organization_id","national_id");--> statement-breakpoint
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_payment_follow_up_note_check" CHECK (char_length("customer_order"."payment_follow_up_note") <= 200);