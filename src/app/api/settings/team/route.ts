import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getAuth, runInternalSignup } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import type { PerfilComercial } from "@/lib/equipo-perfil";
import { esPerfilSistema } from "@/lib/permisos/perfiles";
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

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

/** Alta de cuenta de equipo (owner only): email + contraseña temporal (FR-061). */
export const POST = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Solo el propietario puede crear cuentas");
  }
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const auth = getAuth();
  let newUserId: string;
  try {
    const result = await runInternalSignup(() =>
      auth.api.signUpEmail({
        body: {
          name: body.data.name,
          email: body.data.email,
          password: body.data.password,
        },
      })
    );
    newUserId = result.user.id;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "No se pudo crear la cuenta";
    if (/exist/i.test(message)) {
      return apiError(409, "duplicate", "Ya existe una cuenta con ese correo");
    }
    return apiError(422, "invalid", message);
  }

  const db = getDb();
  await db
    .insert(schema.member)
    .values({
      id: newId("member"),
      organizationId: session.organizationId,
      userId: newUserId,
      role: "member",
    })
    .onConflictDoNothing();

  return Response.json({ ok: true }, { status: 201 });
});
