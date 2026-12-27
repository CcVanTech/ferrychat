import { randomUUID } from "node:crypto";
import { asc, eq, ne } from "drizzle-orm";
import { schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { ALCANCE_VIGENTE, definicionDe, esPermiso, type Permiso } from "@/lib/permisos/catalogo";
import { evaluar, type Sujeto } from "@/lib/permisos/evaluar";
import {
  esPerfilSistema,
  PERFILES_SISTEMA,
  PERMISOS_PERFIL,
  permisosDelegables,
  validarPerfilPersonalizado,
  type ClavePerfil,
  type Concesion,
  type Perfil,
} from "@/lib/permisos/perfiles";
import { esMotivoSinAsignar, type DetalleAuditoria } from "@/lib/permisos/auditoria";
import { AVISO_PERMISOS_PREPARATORIO, ETIQUETA_PERFIL_SISTEMA, ETIQUETA_PERMISO } from "@/lib/permisos/etiquetas";
import { esEfectoExcepcion, validarExcepcion, type EfectoExcepcion } from "@/lib/permisos/excepciones";
import {
  cargarMiembro,
  comprobarMiembroEditable,
  type ActorSesion,
} from "./acceso";
import { consultarAuditoria, registrarAuditoria, type FilaAuditoria } from "./auditoria";
import { cargarEfectivosDeMiembro } from "./efectivos";
import { ErrorPermisos } from "./errores";
import { conGestion, type Transaccion } from "./transaccion";
import { politicaAplicada } from "./politica";

/**
 * 098 — 2.1.4 / gestión de perfiles: perfiles personalizados, asignación,
 * excepciones y auditoría atómica. Solo Propietario; la organización y el
 * actor salen de la sesión del servidor y toda consulta usa `scoped()`.
 * No se escribe `member.role`: los accesos activos de producción siguen
 * intactos hasta que las rutas apliquen el evaluador (2.1.5–2.1.9).
 */

export type DestinoPerfil =
  | { tipo: "sistema"; clave: ClavePerfil }
  | { tipo: "personalizado"; id: string }
  | { tipo: "sin_asignar" };

const nuevoPerfilId = () => `pp_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

function validarNombre(nombre: string): string {
  const limpio = nombre.trim();
  if (limpio.length < 1 || limpio.length > 80) {
    throw new ErrorPermisos(422, "nombre_invalido", "El nombre del perfil es obligatorio (máximo 80 caracteres)");
  }
  return limpio;
}

function validarConcesiones(concesiones: readonly Concesion[]): Concesion[] {
  const errores = validarPerfilPersonalizado(concesiones);
  if (errores.length > 0) {
    const falta = errores.find((e) => e.requiere);
    const mensaje = falta
      ? `«${etiqueta(falta.permiso)}» necesita «${etiqueta(falta.requiere!)}»`
      : "El perfil contiene permisos no permitidos";
    throw new ErrorPermisos(422, "perfil_invalido", mensaje, undefined, {
      errores,
    });
  }
  return concesiones.map((c) => ({ permiso: c.permiso, alcance: ALCANCE_VIGENTE }));
}

const etiqueta = (permiso: string) => (esPermiso(permiso) ? ETIQUETA_PERMISO[permiso] : permiso);

function detallePermisos(permisos: readonly string[]): DetalleAuditoria {
  return { permisos: [...permisos].sort() };
}

type FilaAsignacion = {
  systemProfile: string | null;
  profileId: string | null;
  unassignedReason: string | null;
};

function detalleAsignacion(fila: FilaAsignacion | null): DetalleAuditoria | null {
  if (!fila) return null;
  if (fila.systemProfile && esPerfilSistema(fila.systemProfile)) return { perfilSistema: fila.systemProfile };
  if (fila.profileId) return { perfilId: fila.profileId };
  if (fila.unassignedReason && esMotivoSinAsignar(fila.unassignedReason)) return { motivo: fila.unassignedReason };
  return null;
}

async function clavesDePerfil(tx: Transaccion, organizationId: string, profileId: string): Promise<string[]> {
  const filas = await tx
    .select({ permiso: schema.permissionProfileGrant.permissionKey })
    .from(schema.permissionProfileGrant)
    .where(
      scoped(
        schema.permissionProfileGrant.organizationId,
        organizationId,
        eq(schema.permissionProfileGrant.profileId, profileId)
      )
    );
  return filas.map((f) => f.permiso);
}

function mismosPermisos(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((p, i) => p === sb[i]);
}

async function validarDestino(tx: Transaccion, organizationId: string, destino: DestinoPerfil): Promise<DestinoPerfil> {
  if (destino.tipo === "sistema") {
    if (!esPerfilSistema(destino.clave)) {
      throw new ErrorPermisos(422, "destino_invalido", "El perfil de sistema indicado no existe");
    }
    return { tipo: "sistema", clave: destino.clave };
  }
  if (destino.tipo === "personalizado") {
    const [perfil] = await tx
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(
        scoped(
          schema.permissionProfile.organizationId,
          organizationId,
          eq(schema.permissionProfile.id, destino.id)
        )
      )
      .limit(1);
    if (!perfil) throw new ErrorPermisos(404, "perfil_no_encontrado", "El perfil indicado no existe en este negocio");
    return { tipo: "personalizado", id: perfil.id };
  }
  return { tipo: "sin_asignar" };
}

export type EstadoEquipo = Awaited<ReturnType<typeof estadoDeEquipo>>;

export async function estadoDeEquipo(actor: ActorSesion) {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const miembros = await tx
      .select({
        id: schema.member.id,
        userId: schema.member.userId,
        role: schema.member.role,
        createdAt: schema.member.createdAt,
        nombre: schema.user.name,
        correo: schema.user.email,
      })
      .from(schema.member)
      .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(scoped(schema.member.organizationId, org))
      .orderBy(asc(schema.member.createdAt), asc(schema.member.id));

    const perfiles = await tx
      .select({
        id: schema.permissionProfile.id,
        nombre: schema.permissionProfile.name,
        origen: schema.permissionProfile.origin,
      })
      .from(schema.permissionProfile)
      .where(scoped(schema.permissionProfile.organizationId, org))
      .orderBy(asc(schema.permissionProfile.name), asc(schema.permissionProfile.id));

    const concesiones = await tx
      .select({
        profileId: schema.permissionProfileGrant.profileId,
        permiso: schema.permissionProfileGrant.permissionKey,
      })
      .from(schema.permissionProfileGrant)
      .where(scoped(schema.permissionProfileGrant.organizationId, org));

    const asignaciones = await tx
      .select({
        memberId: schema.memberProfile.memberId,
        systemProfile: schema.memberProfile.systemProfile,
        profileId: schema.memberProfile.profileId,
        unassignedReason: schema.memberProfile.unassignedReason,
        version: schema.memberProfile.version,
      })
      .from(schema.memberProfile)
      .where(scoped(schema.memberProfile.organizationId, org));

    const excepciones = await tx
      .select({
        memberId: schema.memberPermissionException.memberId,
        permiso: schema.memberPermissionException.permissionKey,
        efecto: schema.memberPermissionException.effect,
      })
      .from(schema.memberPermissionException)
      .where(scoped(schema.memberPermissionException.organizationId, org));

    const [revision] = await tx
      .select({
        migratedAt: schema.permissionReview.migratedAt,
        confirmedAt: schema.permissionReview.confirmedAt,
      })
      .from(schema.permissionReview)
      .where(scoped(schema.permissionReview.organizationId, org))
      .limit(1);

    const porPerfil = new Map<string, string[]>();
    for (const c of concesiones) {
      porPerfil.set(c.profileId, [...(porPerfil.get(c.profileId) ?? []), c.permiso]);
    }

    return {
      politicaActiva: await politicaAplicada(org, tx),
      perfilesSistema: PERFILES_SISTEMA.map((clave) => ({
        clave,
        permisos: [...PERMISOS_PERFIL[clave]].sort(),
      })),
      perfiles: perfiles.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        origen: p.origen,
        permisos: [...(porPerfil.get(p.id) ?? [])].sort(),
      })),
      permisosDelegables: permisosDelegables(),
      miembros: miembros.map((m) => {
        const asignacion = asignaciones.find((a) => a.memberId === m.id) ?? null;
        let perfil:
          | { tipo: "sistema"; clave: ClavePerfil }
          | { tipo: "personalizado"; id: string }
          | { tipo: "sin_asignar"; motivo: string | null };
        if (asignacion?.systemProfile && esPerfilSistema(asignacion.systemProfile)) {
          perfil = { tipo: "sistema", clave: asignacion.systemProfile };
        } else if (asignacion?.profileId) {
          perfil = { tipo: "personalizado", id: asignacion.profileId };
        } else {
          perfil = { tipo: "sin_asignar", motivo: asignacion?.unassignedReason ?? null };
        }
        return {
          id: m.id,
          userId: m.userId,
          nombre: m.nombre,
          correo: m.correo,
          rolBase: m.role,
          esPropietario: m.role === "owner",
          perfil,
          version: asignacion?.version ?? 0,
          excepciones: excepciones
            .filter((e) => e.memberId === m.id)
            .map((e) => ({ permiso: e.permiso, efecto: e.efecto }))
            .sort((a, b) => a.permiso.localeCompare(b.permiso)),
        };
      }),
      revision: revision
        ? {
            migrada: true,
            confirmada: revision.confirmedAt !== null,
            migradaEn: revision.migratedAt.toISOString(),
            confirmadaEn: revision.confirmedAt?.toISOString() ?? null,
          }
        : null,
    };
  });
}

export async function crearPerfil(
  actor: ActorSesion,
  entrada: { nombre: string; concesiones: Concesion[] }
): Promise<{ id: string; nombre: string; origen: "personalizado" | "migracion"; permisos: string[] }> {
  const nombre = validarNombre(entrada.nombre);
  const concesiones = validarConcesiones(entrada.concesiones);
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const [existente] = await tx
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(
        scoped(schema.permissionProfile.organizationId, org, eq(schema.permissionProfile.name, nombre))
      )
      .limit(1);
    if (existente) throw new ErrorPermisos(409, "nombre_duplicado", "Ya existe un perfil con ese nombre");

    const id = nuevoPerfilId();
    await tx.insert(schema.permissionProfile).values({
      id,
      organizationId: org,
      name: nombre,
      origin: "personalizado",
    });
    if (concesiones.length > 0) {
      await tx.insert(schema.permissionProfileGrant).values(
        concesiones.map((c) => ({
          organizationId: org,
          profileId: id,
          permissionKey: c.permiso,
          scope: ALCANCE_VIGENTE,
        }))
      );
    }
    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: "acceso.perfil_creado",
      resultado: "permitido",
      objetivoTipo: "perfil",
      objetivoId: id,
      despues: detallePermisos(concesiones.map((c) => c.permiso)),
    });
    return {
      id,
      nombre,
      origen: "personalizado" as const,
      permisos: concesiones.map((c) => c.permiso).sort(),
    };
  });
}

export async function editarPerfil(
  actor: ActorSesion,
  perfilId: string,
  entrada: { nombre: string; concesiones: Concesion[]; base?: { nombre: string; permisos: string[] } }
): Promise<{ id: string; nombre: string; permisos: string[]; sinCambios: boolean }> {
  const nombre = validarNombre(entrada.nombre);
  const concesiones = validarConcesiones(entrada.concesiones);
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const [perfil] = await tx
      .select({
        id: schema.permissionProfile.id,
        nombre: schema.permissionProfile.name,
        origen: schema.permissionProfile.origin,
      })
      .from(schema.permissionProfile)
      .where(
        scoped(schema.permissionProfile.organizationId, org, eq(schema.permissionProfile.id, perfilId))
      )
      .limit(1);
    if (!perfil) throw new ErrorPermisos(404, "not_found", "Perfil no encontrado");

    const [duplicado] = await tx
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(
        scoped(
          schema.permissionProfile.organizationId,
          org,
          eq(schema.permissionProfile.name, nombre),
          ne(schema.permissionProfile.id, perfilId)
        )
      )
      .limit(1);
    if (duplicado) throw new ErrorPermisos(409, "nombre_duplicado", "Ya existe un perfil con ese nombre");

    const actuales = await clavesDePerfil(tx, org, perfilId);
    const nuevos = concesiones.map((c) => c.permiso);
    if (perfil.nombre === nombre && mismosPermisos(actuales, nuevos)) {
      return { id: perfil.id, nombre, permisos: [...actuales].sort(), sinCambios: true };
    }
    const { base } = entrada;
    if (base && (base.nombre !== perfil.nombre || !mismosPermisos(base.permisos, actuales))) {
      throw new ErrorPermisos(
        409,
        "perfil_cambiado",
        "Este perfil cambió mientras editabas. Revisa sus permisos y vuelve a intentarlo"
      );
    }

    await tx
      .update(schema.permissionProfile)
      .set({ name: nombre, updatedAt: new Date() })
      .where(scoped(schema.permissionProfile.organizationId, org, eq(schema.permissionProfile.id, perfilId)));
    await tx
      .delete(schema.permissionProfileGrant)
      .where(
        scoped(schema.permissionProfileGrant.organizationId, org, eq(schema.permissionProfileGrant.profileId, perfilId))
      );
    if (concesiones.length > 0) {
      await tx.insert(schema.permissionProfileGrant).values(
        concesiones.map((c) => ({
          organizationId: org,
          profileId: perfilId,
          permissionKey: c.permiso,
          scope: ALCANCE_VIGENTE,
        }))
      );
    }
    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: "acceso.perfil_editado",
      resultado: "permitido",
      objetivoTipo: "perfil",
      objetivoId: perfilId,
      antes: detallePermisos(actuales),
      despues: detallePermisos(nuevos),
    });
    return { id: perfilId, nombre, permisos: [...nuevos].sort(), sinCambios: false };
  });
}

export async function borrarPerfil(actor: ActorSesion, perfilId: string): Promise<{ ok: true }> {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const [perfil] = await tx
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(
        scoped(schema.permissionProfile.organizationId, org, eq(schema.permissionProfile.id, perfilId))
      )
      .limit(1);
    if (!perfil) throw new ErrorPermisos(404, "not_found", "Perfil no encontrado");

    const [enUso] = await tx
      .select({ memberId: schema.memberProfile.memberId })
      .from(schema.memberProfile)
      .where(
        scoped(schema.memberProfile.organizationId, org, eq(schema.memberProfile.profileId, perfilId))
      )
      .limit(1);
    if (enUso) {
      throw new ErrorPermisos(
        409,
        "perfil_en_uso",
        "El perfil tiene personas asignadas; reasígnalas antes de borrarlo"
      );
    }

    const actuales = await clavesDePerfil(tx, org, perfilId);
    await tx
      .delete(schema.permissionProfile)
      .where(
        scoped(schema.permissionProfile.organizationId, org, eq(schema.permissionProfile.id, perfilId))
      );
    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: "acceso.perfil_borrado",
      resultado: "permitido",
      objetivoTipo: "perfil",
      objetivoId: perfilId,
      antes: detallePermisos(actuales),
    });
    return { ok: true as const };
  });
}

export async function asignarPerfil(
  actor: ActorSesion,
  memberId: string,
  destino: DestinoPerfil
): Promise<{ miembroId: string; perfil: DestinoPerfil; sinCambios: boolean }> {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const objetivo = await cargarMiembro(tx, org, memberId);
    comprobarMiembroEditable(objetivo, actor);
    const normalizado = await validarDestino(tx, org, destino);

    const [existente] = await tx
      .select({
        memberId: schema.memberProfile.memberId,
        systemProfile: schema.memberProfile.systemProfile,
        profileId: schema.memberProfile.profileId,
        unassignedReason: schema.memberProfile.unassignedReason,
        version: schema.memberProfile.version,
      })
      .from(schema.memberProfile)
      .where(
        scoped(schema.memberProfile.organizationId, org, eq(schema.memberProfile.memberId, memberId))
      )
      .limit(1);

    const igual =
      normalizado.tipo === "sin_asignar"
        ? !existente || (!existente.systemProfile && !existente.profileId)
        : normalizado.tipo === "sistema"
          ? existente?.systemProfile === normalizado.clave && existente.profileId === null
          : existente?.profileId === normalizado.id && existente.systemProfile === null;
    if (igual) return { miembroId: memberId, perfil: normalizado, sinCambios: true };

    const systemProfile = normalizado.tipo === "sistema" ? normalizado.clave : null;
    const profileId = normalizado.tipo === "personalizado" ? normalizado.id : null;
    const unassignedReason = normalizado.tipo === "sin_asignar" ? "manual" : null;
    const ahora = new Date();

    if (existente) {
      await tx
        .update(schema.memberProfile)
        .set({
          systemProfile,
          profileId,
          unassignedReason,
          version: existente.version + 1,
          updatedAt: ahora,
        })
        .where(
          scoped(schema.memberProfile.organizationId, org, eq(schema.memberProfile.memberId, memberId))
        );
    } else {
      await tx.insert(schema.memberProfile).values({
        memberId,
        organizationId: org,
        systemProfile,
        profileId,
        unassignedReason,
        version: 1,
        updatedAt: ahora,
      });
    }

    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: normalizado.tipo === "sin_asignar" ? "acceso.perfil_desasignado" : "acceso.perfil_asignado",
      resultado: "permitido",
      objetivoTipo: "membresia",
      objetivoId: memberId,
      antes: detalleAsignacion(existente ?? null),
      despues: detalleAsignacion({ systemProfile, profileId, unassignedReason }),
    });
    return { miembroId: memberId, perfil: normalizado, sinCambios: false };
  });
}

/** La persona editable y su perfil, leídos dentro de la transacción de gestión. */
async function cargarObjetivo(tx: Transaccion, actor: ActorSesion, memberId: string) {
    const org = actor.organizationId;
    const objetivo = await cargarMiembro(tx, org, memberId);
    comprobarMiembroEditable(objetivo, actor);

    const [asignacion] = await tx
      .select({
        systemProfile: schema.memberProfile.systemProfile,
        profileId: schema.memberProfile.profileId,
        version: schema.memberProfile.version,
      })
      .from(schema.memberProfile)
      .where(
        scoped(schema.memberProfile.organizationId, org, eq(schema.memberProfile.memberId, memberId))
      )
      .limit(1);

    let perfil: Perfil | null = null;
    if (asignacion?.systemProfile && esPerfilSistema(asignacion.systemProfile)) {
      perfil = { tipo: "sistema", clave: asignacion.systemProfile };
    } else if (asignacion?.profileId) {
      perfil = { tipo: "personalizado", concesiones: [] };
    }

    return { objetivo, perfil, profileId: asignacion?.profileId ?? null, version: asignacion?.version ?? 0 };
}

/** Valida, escribe y audita una excepción. La comparten el cambio suelto y el lote. */
async function aplicarExcepcion(
  tx: Transaccion,
  actor: ActorSesion,
  memberId: string,
  perfil: Perfil | null,
  permiso: string,
  efecto: EfectoExcepcion
): Promise<{ miembroId: string; permiso: string; efecto: EfectoExcepcion; sinCambios: boolean }> {
    const org = actor.organizationId;
    if (efecto !== "heredar" && !perfil) {
      throw new ErrorPermisos(409, "sin_asignar", "Asigna un perfil antes de fijar excepciones");
    }

    const validacion = validarExcepcion(perfil, permiso, efecto);
    if (!validacion.ok) {
      const porMotivo: Record<
        typeof validacion.motivo,
        { status: number; code: string; message: string }
      > = {
        permiso_desconocido: { status: 422, code: "permiso_desconocido", message: "El permiso indicado no existe" },
        protegido: {
          status: 422,
          code: "permiso_protegido",
          message: "Los permisos protegidos no se conceden ni deniegan por excepción",
        },
        efecto_desconocido: { status: 422, code: "efecto_desconocido", message: "El efecto indicado no existe" },
        perfil_desconocido: { status: 409, code: "perfil_ilegible", message: "El perfil asignado no es legible" },
        solo_por_excepcion: {
          status: 422,
          code: "excepcion_no_permitida",
          message: "Este permiso solo puede concederse por excepción en Admin o Supervisor",
        },
        nunca_en_perfil: {
          status: 422,
          code: "excepcion_no_permitida",
          message: "Este perfil no puede recibir este permiso, ni siquiera por excepción",
        },
        solo_predefinidos: {
          status: 422,
          code: "solo_predefinidos",
          message: "Los perfiles personalizados no pueden recibir este permiso",
        },
      };
      const m = porMotivo[validacion.motivo];
      throw new ErrorPermisos(m.status, m.code, m.message, undefined, { motivos: [validacion.motivo] });
    }

    const [existente] = await tx
      .select({
        effect: schema.memberPermissionException.effect,
      })
      .from(schema.memberPermissionException)
      .where(
        scoped(
          schema.memberPermissionException.organizationId,
          org,
          eq(schema.memberPermissionException.memberId, memberId),
          eq(schema.memberPermissionException.permissionKey, permiso)
        )
      )
      .limit(1);

    if (efecto === "heredar") {
      if (!existente) return { miembroId: memberId, permiso, efecto, sinCambios: true };
      await tx
        .delete(schema.memberPermissionException)
        .where(
          scoped(
            schema.memberPermissionException.organizationId,
            org,
            eq(schema.memberPermissionException.memberId, memberId),
            eq(schema.memberPermissionException.permissionKey, permiso)
          )
        );
      await registrarAuditoria(tx, {
        organizationId: org,
        actor: { tipo: "sesion", id: actor.userId },
        accion: "acceso.excepcion_retirada",
        permiso,
        resultado: "permitido",
        objetivoTipo: "membresia",
        objetivoId: memberId,
        antes: { permisos: [permiso], efecto: existente.effect },
      });
      return { miembroId: memberId, permiso, efecto, sinCambios: false };
    }

    if (existente?.effect === efecto) {
      return { miembroId: memberId, permiso, efecto, sinCambios: true };
    }

    const ahora = new Date();
    if (existente) {
      await tx
        .update(schema.memberPermissionException)
        .set({ effect: efecto, updatedAt: ahora })
        .where(
          scoped(
            schema.memberPermissionException.organizationId,
            org,
            eq(schema.memberPermissionException.memberId, memberId),
            eq(schema.memberPermissionException.permissionKey, permiso)
          )
        );
    } else {
      await tx.insert(schema.memberPermissionException).values({
        organizationId: org,
        memberId,
        permissionKey: permiso,
        effect: efecto,
        updatedAt: ahora,
      });
    }
    await registrarAuditoria(tx, {
      organizationId: org,
      actor: { tipo: "sesion", id: actor.userId },
      accion: existente ? "acceso.excepcion_cambiada" : "acceso.excepcion_creada",
      permiso,
      resultado: "permitido",
      objetivoTipo: "membresia",
      objetivoId: memberId,
      antes: existente ? { permisos: [permiso], efecto: existente.effect } : null,
      despues: { permisos: [permiso], efecto },
    });
    return { miembroId: memberId, permiso, efecto, sinCambios: false };
}

export async function fijarExcepcion(
  actor: ActorSesion,
  memberId: string,
  entrada: { permiso: string; efecto: string }
): Promise<{ miembroId: string; permiso: string; efecto: EfectoExcepcion; sinCambios: boolean }> {
  const { permiso, efecto } = entrada;
  if (!esPermiso(permiso)) throw new ErrorPermisos(422, "permiso_desconocido", "El permiso indicado no existe");
  if (!esEfectoExcepcion(efecto)) throw new ErrorPermisos(422, "efecto_desconocido", "El efecto indicado no existe");

  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const { perfil } = await cargarObjetivo(tx, actor, memberId);
    return aplicarExcepcion(tx, actor, memberId, perfil, permiso, efecto);
  });
}

export type LoteExcepciones = {
  cambios: readonly { permiso: string; efecto: EfectoExcepcion }[];
  /** Lo que la persona tenía cuando se abrió la edición. */
  base: { version: number; excepciones: readonly { permiso: string; efecto: string }[] };
};

/**
 * 123 — Varias excepciones en una sola transacción: o todas o ninguna. Repetir
 * el mismo lote no escribe nada; si la persona cambió desde que se abrió, 409.
 */
export async function fijarExcepciones(
  actor: ActorSesion,
  memberId: string,
  { cambios, base }: LoteExcepciones
): Promise<{ miembroId: string; cambiados: number }> {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const org = actor.organizationId;
    const { objetivo, perfil, profileId, version } = await cargarObjetivo(tx, actor, memberId);
    const actuales = await tx
      .select({
        permiso: schema.memberPermissionException.permissionKey,
        efecto: schema.memberPermissionException.effect,
      })
      .from(schema.memberPermissionException)
      .where(
        scoped(schema.memberPermissionException.organizationId, org, eq(schema.memberPermissionException.memberId, memberId))
      );
    const ahora = new Map(actuales.map((e) => [e.permiso, e.efecto]));
    const pendientes = cambios.filter((c) => (ahora.get(c.permiso) ?? "heredar") !== c.efecto);
    if (pendientes.length === 0) return { miembroId: memberId, cambiados: 0 };

    const firma = (l: readonly { permiso: string; efecto: string }[]) =>
      l.map((e) => `${e.permiso}=${e.efecto}`).sort().join(",");
    if (base.version !== version || firma(base.excepciones) !== firma(actuales)) {
      throw new ErrorPermisos(
        409,
        "persona_cambiada",
        "Esta persona cambió mientras editabas. Revisa sus permisos y vuelve a intentarlo"
      );
    }

    for (const c of pendientes) {
      await aplicarExcepcion(tx, actor, memberId, perfil, c.permiso, c.efecto);
      if (c.efecto === "heredar") ahora.delete(c.permiso);
      else ahora.set(c.permiso, c.efecto);
    }

    // Estado final: una «permitir» nueva necesita su requisito. Si no, se revierte todo.
    const sujeto: Sujeto = {
      usuarioId: objetivo.userId,
      membresia: { organizacionId: org, rolBase: objetivo.role },
      perfil:
        perfil?.tipo === "personalizado" && profileId
          ? {
              tipo: "personalizado",
              concesiones: (await clavesDePerfil(tx, org, profileId)).map((permiso) => ({
                permiso,
                alcance: ALCANCE_VIGENTE,
              })),
            }
          : perfil,
      excepciones: [...ahora].map(([permiso, efecto]) => ({ permiso, efecto })),
    };
    // Con todos los módulos: la dependencia no cambia porque uno esté apagado hoy.
    const instancia = { organizacionId: org, modulos: { pedidos: true, agenda: true, api: true } };
    for (const c of pendientes) {
      if (c.efecto === "permitir" && evaluar(sujeto, c.permiso, instancia).motivo === "requisito_ausente") {
        const falta = definicionDe(c.permiso as Permiso).requiere![0]!;
        throw new ErrorPermisos(422, "requisito_ausente", `«${etiqueta(c.permiso)}» necesita «${etiqueta(falta)}»`);
      }
    }
    return { miembroId: memberId, cambiados: pendientes.length };
  });
}

export async function listarAuditoria(
  actor: ActorSesion,
  opciones: { limite?: number; pagina?: number } = {}
) {
  const limite = Math.min(Math.max(opciones.limite ?? 50, 1), 100);
  const pagina = Math.max(opciones.pagina ?? 1, 1);
  return conGestion(actor, "auditoria.ver", async (tx) => {
    const consulta = await consultarAuditoria(actor.organizationId, { limite, pagina });
    return { ...consulta, eventos: await conNombres(tx, actor.organizationId, consulta.eventos) };
  });
}

/**
 * La auditoría solo guarda ids: los nombres se resuelven al leer, dentro del
 * negocio. Quien ya no existe queda en null y la pantalla usa un texto neutro.
 */
async function conNombres(tx: Transaccion, org: string, eventos: FilaAuditoria[]) {
  const personas = await tx
    .select({ id: schema.member.id, userId: schema.member.userId, nombre: schema.user.name })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(scoped(schema.member.organizationId, org));
  const perfiles = await tx
    .select({ id: schema.permissionProfile.id, nombre: schema.permissionProfile.name })
    .from(schema.permissionProfile)
    .where(scoped(schema.permissionProfile.organizationId, org));
  const porUsuario = new Map(personas.map((p) => [p.userId, p.nombre]));
  const porMiembro = new Map(personas.map((p) => [p.id, p.nombre]));
  const porPerfil = new Map(perfiles.map((p) => [p.id, p.nombre]));
  const nombrePerfil = (e: FilaAuditoria): string | null => {
    const detalle = [e.despues, e.antes].find((d) => d?.perfilSistema || d?.perfilId);
    if (detalle?.perfilSistema && esPerfilSistema(detalle.perfilSistema)) return ETIQUETA_PERFIL_SISTEMA[detalle.perfilSistema];
    const id = detalle?.perfilId ?? (e.objetivoTipo === "perfil" ? e.objetivoId : null);
    return (id && porPerfil.get(id)) || null;
  };
  return eventos.map((e) => ({
    ...e,
    actor: (e.actorId && porUsuario.get(e.actorId)) || null,
    persona: (e.objetivoTipo === "membresia" && e.objetivoId && porMiembro.get(e.objetivoId)) || null,
    perfil: nombrePerfil(e),
  }));
}


/**
 * 098 — Vista previa owner-only de los permisos efectivos
 * de una membresía. Usa el cargador por petición y distingue la evaluación
 * prevista de la política aplicada. No expone datos de otros
 * negocios: la organización sale de la sesión y el cargador usa `scoped()`.
 */
export async function vistaPreviaEfectivosDeMiembro(
  actor: ActorSesion,
  memberId: string,
  opciones: { credencial?: { alcances: readonly string[] } } = {}
) {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    const efectivos = await cargarEfectivosDeMiembro(
      { organizationId: actor.organizationId, memberId, credencial: opciones.credencial },
      tx
    );
    const activa = await politicaAplicada(actor.organizationId, tx);
    return {
      prevista: !activa,
      controlaOperaciones: activa,
      aviso: activa ? null : AVISO_PERMISOS_PREPARATORIO,
      efectivos,
    };
  });
}
