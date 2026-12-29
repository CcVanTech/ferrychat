CREATE TABLE "agent_module" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"commercial_enabled" boolean DEFAULT false NOT NULL,
	"commercial_enabled_at" timestamp,
	"activated" boolean DEFAULT false NOT NULL,
	"activated_at" timestamp,
	"activated_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "agent_module_activada_requiere_comercial" CHECK (not "agent_module"."activated" or "agent_module"."commercial_enabled")
);
--> statement-breakpoint
ALTER TABLE "agent_module" ADD CONSTRAINT "agent_module_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_module" ADD CONSTRAINT "agent_module_activated_by_user_id_user_id_fk" FOREIGN KEY ("activated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- 2.2 — Actualización sin desconectar instalaciones activas: cada organización
-- que a esta altura tenía respuestas automáticas encendidas conserva el módulo
-- habilitado y activado. Nadie más entra: las filas con enabled=false (o sin
-- perfil) no reciben fila y el módulo les queda deshabilitado. El interruptor
-- `agent_profile.enabled` no se toca.
INSERT INTO "agent_module" ("organization_id", "commercial_enabled", "commercial_enabled_at", "activated", "activated_at", "created_at", "updated_at")
SELECT "organization_id", true, now(), true, now(), now(), now()
FROM "agent_profile"
WHERE "enabled" = true
ON CONFLICT ("organization_id") DO NOTHING;