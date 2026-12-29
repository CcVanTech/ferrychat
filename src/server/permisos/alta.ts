import { randomUUID } from "node:crypto";
import { cifrarContrasena } from "@/lib/auth/cifrar-contrasena";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { puedeAsignarEnAlta, type Instancia } from "@/lib/permisos/evaluar";
import { CorreoDuplicado, DemasiadosIntentos, type PuertoIdentidad } from "@/lib/permisos/identidad";
import { resolverMembresia } from "@/lib/permisos/membresia";
import { PERFILES_SISTEMA, type ClavePerfil } from "@/lib/permisos/perfiles";
import { agendaEnabled } from "@/server/agenda/flag";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { pedidosEnabled } from "@/server/orders/flag";
import { bloquearGestion, type ActorSesion, type Transaccion } from "./acceso";
import { registrarAuditoria } from "./auditoria";
import { cortarAccesos } from "./cortar-accesos";
import { cargarSujetoDeUsuario } from "./efectivos";
import { ErrorPermisos } from "./errores";
import { politicaAplicada } from "./politica";

/**
 * 098 — Alta de cuentas de equipo. La membresía, el perfil y la auditoría van en
 * una sola transacción que vuelve a autorizar a quien crea; la cuenta la crea
 * el proveedor de identidad, que no comparte transacción: si algo falla se borra.
 */

export type PerfilDeAlta = { tipo: "sistema"; clave: ClavePerfil } | { tipo: "personalizado"; id: string };

export type OpcionesDeAlta = {
  perfilObligatorio: boolean;
  sistema: ClavePerfil[];
  personalizados: { id: string; nombre: string }[];
};

const prohibido = () => new ErrorPermisos(403, "forbidden", "No tienes permiso para crear esta cuenta");

/** Qué puede asignar quien crea, leído ahora. null = no puede crear cuentas. */
async function alcanceDelActor(tx: Transaccion, actor: ActorSesion) {
  const politica = await politicaAplicada(actor.organizationId, tx);
  if (!politica) {
    // Sin la política aplicada, como siempre: solo el propietario.
    const filas = await tx
      .select({ id: schema.member.id, organizationId: schema.member.organizationId, role: schema.member.role })
      .from(schema.member)
      .where(scoped(schema.member.organizationId, actor.organizationId, eq(schema.member.userId, actor.userId)));
    const vigente = resolverMembresia(
      filas.map((f) => ({ membresiaId: f.id, organizacionId: f.organizationId, rolBase: f.role })),
      actor.organizationId
    );
    return vigente?.rolBase === "owner" ? { politica, puede: () => true } : null;
  }
  const { sujeto } = await cargarSujetoDeUsuario({ organizationId: actor.organizationId, userId: actor.userId }, tx);
  const instancia: Instancia = {
    organizacionId: actor.organizationId,
    modulos: { pedidos: pedidosEnabled(), agenda: agendaEnabled(), api: apiV1Enabled() },
  };
  const puede = (destino: ClavePerfil | "personalizado") => puedeAsignarEnAlta(sujeto, destino, instancia);
  return PERFILES_SISTEMA.some(puede) ? { politica, puede } : null;
}

export async function opcionesDeAlta(actor: ActorSesion): Promise<OpcionesDeAlta | null> {
  return getDb().transaction(async (tx) => {
    const alcance = await alcanceDelActor(tx, actor);
    if (!alcance) return null;
    const personalizados = alcance.puede("personalizado")
      ? await tx
          .select({ id: schema.permissionProfile.id, nombre: schema.permissionProfile.name })
          .from(schema.permissionProfile)
          .where(scoped(schema.permissionProfile.organizationId, actor.organizationId))
          .orderBy(schema.permissionProfile.name)
      : [];
    return { perfilObligatorio: alcance.politica, sistema: PERFILES_SISTEMA.filter(alcance.puede), personalizados };
  });
}

/** Lanza si el actor no puede dar de alta con ese perfil. Devuelve el perfil validado. */
async function autorizarAlta(tx: Transaccion, actor: ActorSesion, perfil: PerfilDeAlta | undefined) {
  await bloquearGestion(tx);
  const alcance = await alcanceDelActor(tx, actor);
  if (!alcance) throw prohibido();
  if (!perfil) {
    if (alcance.politica) throw new ErrorPermisos(422, "perfil_obligatorio", "Elige un perfil para la persona");
    return;
  }
  if (!alcance.puede(perfil.tipo === "sistema" ? perfil.clave : "personalizado")) throw prohibido();
  if (perfil.tipo === "personalizado") {
    const [existe] = await tx
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(scoped(schema.permissionProfile.organizationId, actor.organizationId, eq(schema.permissionProfile.id, perfil.id)))
      .limit(1);
    if (!existe) throw new ErrorPermisos(404, "perfil_no_encontrado", "El perfil indicado no existe en este negocio");
  }
}

export async function altaDePersona(
  proveedor: PuertoIdentidad,
  actor: ActorSesion,
  datos: { name: string; email: string; password: string; perfil?: PerfilDeAlta }
): Promise<{ miembroId: string; reactivada?: { nombre: string } }> {
  // Antes de crear la cuenta: quien no puede, no deja ni rastro.
  await getDb().transaction((tx) => autorizarAlta(tx, actor, datos.perfil));

  let usuarioId: string;
  try {
    ({ usuarioId } = await proveedor.crearCuenta({ nombre: datos.name, correo: datos.email, clave: datos.password }));
  } catch (err) {
    if (err instanceof CorreoDuplicado) {
      const reactivada = await reactivarCuenta(actor, datos);
      if (reactivada) return reactivada;
      throw new ErrorPermisos(409, "duplicate", err.message);
    }
    if (err instanceof DemasiadosIntentos) throw new ErrorPermisos(429, "rate_limited", err.message);
    // El mensaje del proveedor puede traer datos: no se repite.
    throw new ErrorPermisos(422, "invalid", "No se pudo crear la cuenta");
  }

  try {
    return await getDb().transaction(async (tx) => {
      // Otra vez dentro de la operación: el permiso pudo retirarse mientras se creaba la cuenta.
      await autorizarAlta(tx, actor, datos.perfil);
      return vincular(tx, actor, usuarioId, datos.perfil, "acceso.cuenta_creada");
    });
  } catch (err) {
    await proveedor.eliminarCuenta(usuarioId);
    throw err;
  }
}

/** Membresía, perfil y constancia de quien entra al equipo. */
async function vincular(
  tx: Transaccion,
  actor: ActorSesion,
  usuarioId: string,
  perfil: PerfilDeAlta | undefined,
  accion: "acceso.cuenta_creada" | "acceso.cuenta_reactivada"
): Promise<{ miembroId: string }> {
  const miembroId = newId("member");
  const org = actor.organizationId;
  await tx.insert(schema.member).values({ id: miembroId, organizationId: org, userId: usuarioId, role: "member" });
  // 129 — La clave del alta la conoce quien la creó: al entrar, la persona pone la suya.
  await tx.update(schema.user).set({ mustChangePassword: true, updatedAt: new Date() }).where(eq(schema.user.id, usuarioId));
  const asignado = perfil && (perfil.tipo === "sistema" ? { perfilSistema: perfil.clave } : { perfilId: perfil.id });
  if (perfil) {
    await tx.insert(schema.memberProfile).values({
      memberId: miembroId,
      organizationId: org,
      systemProfile: perfil.tipo === "sistema" ? perfil.clave : null,
      profileId: perfil.tipo === "personalizado" ? perfil.id : null,
      version: 1,
    });
  }
  await registrarAuditoria(tx, {
    organizationId: org,
    actor: { tipo: "sesion", id: actor.userId },
    accion,
    permiso: "equipo.alta",
    resultado: "permitido",
    objetivoTipo: "membresia",
    objetivoId: miembroId,
    despues: asignado ?? null,
  });
  return { miembroId };
}

/**
 * 129 — Alta con el correo de alguien que se quitó: la misma persona vuelve con
 * contraseña nueva y sin nada de lo de antes. Solo el Propietario, y conserva el
 * nombre: cambiarlo reescribiría el historial. null = el correo no está retirado.
 */
async function reactivarCuenta(
  actor: ActorSesion,
  datos: { name: string; email: string; password: string; perfil?: PerfilDeAlta }
): Promise<{ miembroId: string; reactivada: { nombre: string } } | null> {
  const password = await cifrarContrasena(datos.password);
  return getDb().transaction(async (tx) => {
    await autorizarAlta(tx, actor, datos.perfil);
    const { user, account, member, removedMember } = schema;
    const [retirada] = await tx
      .select({ id: user.id, nombre: user.name })
      .from(user)
      .where(and(
        sql`lower(${user.email}) = lower(${datos.email})`,
        sql`exists (select 1 from ${removedMember} where ${removedMember.userId} = ${user.id} and ${removedMember.organizationId} = ${actor.organizationId})`,
        sql`not exists (select 1 from ${member} where ${member.userId} = ${user.id})`,
      ))
      .limit(1);
    if (!retirada) return null;
    const propias = await tx
      .select({ membresiaId: member.id, organizacionId: member.organizationId, rolBase: member.role })
      .from(member)
      .where(scoped(member.organizationId, actor.organizationId, eq(member.userId, actor.userId)));
    if (resolverMembresia(propias, actor.organizationId)?.rolBase !== "owner") {
      throw new ErrorPermisos(
        403, "solo_propietario",
        "Esta persona fue quitada del equipo. Pide al Propietario que la vuelva a añadir"
      );
    }
    await cortarAccesos(tx, actor.organizationId, retirada.id);
    await tx.delete(account).where(eq(account.userId, retirada.id));
    await tx.insert(account).values({
      id: randomUUID(), accountId: retirada.id, providerId: "credential", userId: retirada.id, password,
    });
    const vuelta = await vincular(tx, actor, retirada.id, datos.perfil, "acceso.cuenta_reactivada");
    return { ...vuelta, reactivada: { nombre: retirada.nombre } };
  });
}
