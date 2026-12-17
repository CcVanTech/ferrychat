CREATE TABLE "promo_code_family" (
	"promo_id" text NOT NULL,
	"family_id" text NOT NULL,
	CONSTRAINT "promo_code_family_promo_id_family_id_pk" PRIMARY KEY("promo_id","family_id")
);
--> statement-breakpoint
ALTER TABLE "promo_code_family" ADD CONSTRAINT "promo_code_family_promo_id_promo_code_id_fk" FOREIGN KEY ("promo_id") REFERENCES "public"."promo_code"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_code_family" ADD CONSTRAINT "promo_code_family_family_id_inventory_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."inventory_family"("id") ON DELETE cascade ON UPDATE no action;