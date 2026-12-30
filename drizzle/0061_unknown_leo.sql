CREATE TABLE "mcp_confirmation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"credential_type" text NOT NULL,
	"credential_id" text NOT NULL,
	"requester" text NOT NULL,
	"tool" text NOT NULL,
	"title" text NOT NULL,
	"fingerprint" text NOT NULL,
	"origin" jsonb NOT NULL,
	"request_cipher" text NOT NULL,
	"request_iv" text NOT NULL,
	"request_tag" text NOT NULL,
	"state" text DEFAULT 'pendiente' NOT NULL,
	"approved_version" text,
	"changed" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mcp_confirmation" ADD CONSTRAINT "mcp_confirmation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_confirmation" ADD CONSTRAINT "mcp_confirmation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mcp_confirmation_peticion_uq" ON "mcp_confirmation" USING btree ("organization_id","credential_id","user_id","fingerprint");--> statement-breakpoint
CREATE INDEX "mcp_confirmation_org_expira_idx" ON "mcp_confirmation" USING btree ("organization_id","expires_at");