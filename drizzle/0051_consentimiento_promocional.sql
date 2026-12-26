CREATE TABLE "contact_consent_event" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"finalidad" text DEFAULT 'promocional' NOT NULL,
	"estado" text NOT NULL,
	"occurred_at" timestamp (3) NOT NULL,
	"origen" text NOT NULL,
	"nota" text,
	"recorded_by_user_id" text NOT NULL,
	"recorded_at" timestamp (3) DEFAULT now() NOT NULL,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "contact_consent_event_finalidad_ck" CHECK ("contact_consent_event"."finalidad" = 'promocional'),
	CONSTRAINT "contact_consent_event_estado_ck" CHECK ("contact_consent_event"."estado" in ('otorgado', 'retirado')),
	CONSTRAINT "contact_consent_event_origen_ck" CHECK ("contact_consent_event"."origen" in ('whatsapp', 'otro_canal_escrito', 'llamada', 'presencial', 'formulario')),
	CONSTRAINT "contact_consent_event_nota_ck" CHECK (char_length("contact_consent_event"."nota") <= 240),
	CONSTRAINT "contact_consent_event_fecha_ck" CHECK ("contact_consent_event"."occurred_at" <= "contact_consent_event"."recorded_at")
);
--> statement-breakpoint
ALTER TABLE "contact_consent_event" ADD CONSTRAINT "contact_consent_event_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_consent_event" ADD CONSTRAINT "contact_consent_event_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_consent_event_clave_uq" ON "contact_consent_event" USING btree ("organization_id","contact_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "contact_consent_event_historial_idx" ON "contact_consent_event" USING btree ("organization_id","contact_id","occurred_at" DESC NULLS LAST);