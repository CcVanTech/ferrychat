CREATE TABLE "authorization_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"permission_key" text,
	"result" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"before" jsonb,
	"after" jsonb,
	CONSTRAINT "authorization_audit_actor_check" CHECK ("authorization_audit"."actor_type" IN ('sesion', 'llave', 'oauth', 'bot', 'sistema')),
	CONSTRAINT "authorization_audit_result_check" CHECK ("authorization_audit"."result" IN ('permitido', 'denegado'))
);
--> statement-breakpoint
CREATE TABLE "member_permission_exception" (
	"organization_id" text NOT NULL,
	"member_id" text NOT NULL,
	"permission_key" text NOT NULL,
	"effect" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "member_permission_exception_member_id_permission_key_pk" PRIMARY KEY("member_id","permission_key"),
	CONSTRAINT "member_permission_exception_effect_check" CHECK ("member_permission_exception"."effect" IN ('permitir', 'denegar'))
);
--> statement-breakpoint
CREATE TABLE "member_profile" (
	"member_id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"system_profile" text,
	"profile_id" text,
	"unassigned_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "member_profile_one_check" CHECK ("member_profile"."system_profile" IS NULL OR "member_profile"."profile_id" IS NULL),
	CONSTRAINT "member_profile_system_check" CHECK ("member_profile"."system_profile" IS NULL OR "member_profile"."system_profile" IN ('admin', 'supervisor', 'vendedor', 'bodega'))
);
--> statement-breakpoint
CREATE TABLE "permission_profile" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"origin" text DEFAULT 'personalizado' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "permission_profile_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "permission_profile_origin_check" CHECK ("permission_profile"."origin" IN ('personalizado', 'migracion'))
);
--> statement-breakpoint
CREATE TABLE "permission_profile_grant" (
	"organization_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"permission_key" text NOT NULL,
	"scope" text DEFAULT 'todos' NOT NULL,
	CONSTRAINT "permission_profile_grant_profile_id_permission_key_pk" PRIMARY KEY("profile_id","permission_key"),
	CONSTRAINT "permission_profile_grant_scope_check" CHECK ("permission_profile_grant"."scope" = 'todos')
);
--> statement-breakpoint
CREATE TABLE "permission_review" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"migrated_at" timestamp DEFAULT now() NOT NULL,
	"confirmed_at" timestamp,
	"confirmed_by_user_id" text
);
--> statement-breakpoint
ALTER TABLE "authorization_audit" ADD CONSTRAINT "authorization_audit_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permission_exception" ADD CONSTRAINT "member_permission_exception_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_permission_exception" ADD CONSTRAINT "member_permission_exception_member_fk" FOREIGN KEY ("organization_id","member_id") REFERENCES "public"."member"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_profile" ADD CONSTRAINT "member_profile_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_profile" ADD CONSTRAINT "member_profile_member_fk" FOREIGN KEY ("organization_id","member_id") REFERENCES "public"."member"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_profile" ADD CONSTRAINT "member_profile_profile_fk" FOREIGN KEY ("organization_id","profile_id") REFERENCES "public"."permission_profile"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_profile" ADD CONSTRAINT "permission_profile_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_profile_grant" ADD CONSTRAINT "permission_profile_grant_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_profile_grant" ADD CONSTRAINT "permission_profile_grant_profile_fk" FOREIGN KEY ("organization_id","profile_id") REFERENCES "public"."permission_profile"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_review" ADD CONSTRAINT "permission_review_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_review" ADD CONSTRAINT "permission_review_confirmed_by_user_id_user_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "authorization_audit_org_created_idx" ON "authorization_audit" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "member_permission_exception_org_idx" ON "member_permission_exception" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "member_profile_org_idx" ON "member_profile" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "permission_profile_org_name_uq" ON "permission_profile" USING btree ("organization_id","name");