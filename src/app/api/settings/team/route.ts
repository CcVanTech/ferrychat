import { eq } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { proveedorBetterAuth } from "@/lib/auth/proveedor";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { PerfilComercial } from "@/lib/equipo-perfil";
import { esPerfilSistema } from "@/lib/permisos/perfiles";
import { altaDePersona, opcionesDeAlta } from "@/server/permisos/alta";
import { altaPersonaSchema } from "@/server/permisos/entradas";
import { actorDeSesion, conErroresDePermisos } from "@/server/permisos/http";
import { politicaAplicada } from "@/server/permisos/politica";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session) => {
  const db = getDb();
  const org = session.organizationId;
  const [members, asignaciones, perfiles, politicaActiva] = await Promise.all([
    db
      .select({
        id: schema.member.id,
        role: schema.member.role,
        createdAt: schema.member.createdAt,
        name: schema.user.name,
        email: schema.user.email,
      })
      .from(schema.member)
      .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(scoped(schema.member.organizationId, org)),
    db
      .select({
        memberId: schema.memberProfile.memberId,
        systemProfile: schema.memberProfile.systemProfile,
        profileId: schema.memberProfile.profileId,
        unassignedReason: schema.memberProfile.unassignedReason,
      })
      .from(schema.memberProfile)
      .where(scoped(schema.memberProfile.organizationId, org)),
    db
      .select({
        id: schema.permissionProfile.id,
        nombre: schema.permissionProfile.name,
        origen: schema.permissionProfile.origin,
      })
      .from(schema.permissionProfile)
      .where(scoped(schema.permissionProfile.organizationId, org)),
    politicaAplicada(org, db),
  ]);

  const porMiembro = new Map(asignaciones.map((a) => [a.memberId, a]));
  const perfilPorId = new Map(perfiles.map((p) => [p.id, p]));

  return Response.json({
    // Aditivo 098: la pantalla solo monta el panel de perfiles si el servidor
    // ve rol propietario; las rutas nuevas vuelven a exigirlo por su cuenta.
    puedeGestionarPermisos: session.role === "owner",
    // null = no puede crear cuentas; si puede, con qué perfiles.
    alta: await opcionesDeAlta(actorDeSesion(session)),
    politicaActiva,
    members: members.map((m) => {
      const asignacion = porMiembro.get(m.id);
      let perfil: PerfilComercial;
      if (asignacion?.systemProfile) {
        perfil = esPerfilSistema(asignacion.systemProfile)
          ? { tipo: "sistema", clave: asignacion.systemProfile }
          : { tipo: "desconocido" };
      } else if (asignacion?.profileId) {
        const guardado = perfilPorId.get(asignacion.profileId);
        perfil = guardado
          ? { tipo: "personalizado", id: guardado.id, nombre: guardado.nombre, origen: guardado.origen }
          : { tipo: "desconocido" };
      } else {
        perfil = { tipo: "sin_asignar", motivo: asignacion?.unassignedReason ?? null };
      }
      return {
        id: m.id,
        role: m.role,
        name: m.name,
        email: m.email,
        createdAt: m.createdAt.toISOString(),
        perfil,
      };
    }),
  });
});

/** Alta de cuenta de equipo: correo, contraseña temporal y perfil (FR-061, 098). */
export const POST = withAuth(conErroresDePermisos(async (session, req: Request) => {
  const bruto: unknown = await req.json().catch(() => undefined);
  if (bruto === undefined) return apiError(422, "invalid_body", "El body debe ser JSON válido");
  const body = altaPersonaSchema.safeParse(bruto);
  if (!body.success) {
    // Sin el prefijo técnico «email:»: cada mensaje ya dice de qué campo habla.
    return apiError(422, "invalid_body", [...new Set(body.error.issues.map((i) => i.message))].join(". "));
  }
  const { reactivada } = await altaDePersona(proveedorBetterAuth, actorDeSesion(session), body.data);
  return Response.json({ ok: true, ...(reactivada && { reactivada }) }, { status: 201 });
}));
