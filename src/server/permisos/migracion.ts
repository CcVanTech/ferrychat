import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { diagnosticarAsignaciones, esRolBase, type Diagnostico, type Precondicion } from "@/lib/permisos/membresia";
import {
  NOMBRE_PERFIL_MIGRACION,
  PERMISOS_MIGRACION,
  planificarMigracion,
  type AccionMigracion,
  type ConflictoMigracion,
} from "@/lib/permisos/migracion";
import { bloquearGestion } from "./acceso";
import { registrarAuditoria } from "./auditoria";
import { ErrorPermisos } from "./errores";
import { conGestion, type Transaccion } from "./transaccion";
import { ACCION_APLICAR_POLITICA, politicaAplicada } from "./politica";

/**
 * 098 — 2.1.4: asignación de usuarios existentes (compatibilidad §2).
 *
 * - El modo por defecto es diagnóstico: no escribe nada.
 * - `aplicar: true` corre en UNA transacción con bloqueo; si no se puede
 *   auditar, no se aplica.
 * - No asigna con varias organizaciones, sin propietario, con rol ilegible ni
 *   membresías ambiguas (D-4/D-5): esas quedan visibles para revisión manual.
 * - Serena: las filas de `member_profile` ya existentes no se vuelven a tocar.
 * - El propietario no recibe fila de perfil: su acceso lo da `member.role`.
 */

type Lector = Pick<ReturnType<typeof getDb>, "select">;

type Contexto = {
  organizaciones: string[];
  diagnostico: Diagnostico;
  yaAsignadas: ReadonlySet<string>;
  perfilMigracion: { id: string; origen: "migracion" | "personalizado" } | null;
  revisionExistente: boolean;
};

export type ResumenMigracion = {
  perfilesCreados: number;
  asignacionesCreadas: number;
  bloqueosRegistrados: number;
  revisionCreada: boolean;
  sinCambios: number;
};

export type ResultadoMigracion = {
  modo: "diagnostico" | "aplicado";
  aplicado: boolean;
  organizacionId: string | null;
  precondiciones: Precondicion[];
  avisos: Diagnostico["avisos"];
  conflictos: ConflictoMigracion[];
  entradas: AccionMigracion[];
  perfilMigracionId: string | null;
  revisionExistente: boolean;
  resumen: ResumenMigracion;
};

const vacio = (): ResumenMigracion => ({
  perfilesCreados: 0,
  asignacionesCreadas: 0,
  bloqueosRegistrados: 0,
  revisionCreada: false,
  sinCambios: 0,
});

const nuevoPerfilId = () => `pp_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

async function leerContexto(lector: Lector): Promise<Contexto> {
  const orgs = await lector.select({ id: schema.organization.id }).from(schema.organization);
  const organizaciones = orgs.map((o) => o.id).sort();
  const membresias = await lector
    .select({
      membresiaId: schema.member.id,
      organizacionId: schema.member.organizationId,
      usuarioId: schema.member.userId,
      rolBase: schema.member.role,
    })
    .from(schema.member);
  const diagnostico = diagnosticarAsignaciones(organizaciones, membresias);

  // Solo con una organización y sin precondiciones hay un destino único; con
  // varias no se elige ninguna por orden.
  const organizacionId =
    diagnostico.precondiciones.length === 0 && organizaciones.length === 1 ? organizaciones[0]! : null;

  if (!organizacionId) {
    return {
      organizaciones,
      diagnostico,
      yaAsignadas: new Set(),
      perfilMigracion: null,
      revisionExistente: false,
    };
  }

  const existentes = await lector
    .select({ memberId: schema.memberProfile.memberId, organizationId: schema.memberProfile.organizationId })
    .from(schema.memberProfile)
    .where(scoped(schema.memberProfile.organizationId, organizacionId));
  const perfiles = await lector
    .select({
      id: schema.permissionProfile.id,
      organizationId: schema.permissionProfile.organizationId,
      origen: schema.permissionProfile.origin,
    })
    .from(schema.permissionProfile)
    .where(
      scoped(
        schema.permissionProfile.organizationId,
        organizacionId,
        eq(schema.permissionProfile.name, NOMBRE_PERFIL_MIGRACION)
      )
    );
  const perfil = perfiles[0];
  const revision = await lector
    .select({ organizationId: schema.permissionReview.organizationId })
    .from(schema.permissionReview)
    .where(scoped(schema.permissionReview.organizationId, organizacionId))
    .limit(1);

  return {
    organizaciones,
    diagnostico,
    yaAsignadas: new Set(existentes.map((e) => e.memberId)),
    perfilMigracion: perfil ? { id: perfil.id, origen: perfil.origen } : null,
    revisionExistente: revision.length > 0,
  };
}

function armarResultado(
  modo: ResultadoMigracion["modo"],
  aplicado: boolean,
  contexto: Contexto,
  plan: ReturnType<typeof planificarMigracion>,
  perfilMigracionId: string | null,
  resumen: ResumenMigracion
): ResultadoMigracion {
  const organizacionId =
    contexto.diagnostico.precondiciones.length === 0 && contexto.organizaciones.length === 1
      ? contexto.organizaciones[0]!
      : null;
  return {
    modo,
    aplicado,
    organizacionId,
    precondiciones: plan.precondiciones,
    avisos: plan.avisos,
    conflictos: plan.conflictos,
    entradas: plan.entradas,
    perfilMigracionId,
    revisionExistente: contexto.revisionExistente,
    resumen,
  };
}

/** Preflight y ejecución. Por defecto NO escribe: modo diagnóstico. */
export async function ejecutarMigracion(opciones: { aplicar?: boolean } = {}): Promise<ResultadoMigracion> {
  if (!opciones.aplicar) {
    const contexto = await leerContexto(getDb());
    const plan = planificarMigracion(contexto.diagnostico, {
      yaAsignadas: contexto.yaAsignadas,
      perfilMigracion: contexto.perfilMigracion,
    });
    const resumen = vacio();
    if (plan.precondiciones.length === 0 && plan.conflictos.length === 0) {
      resumen.perfilesCreados =
        plan.entradas.some((e) => e.accion === "asignar_migracion") && !contexto.perfilMigracion ? 1 : 0;
      resumen.asignacionesCreadas = plan.entradas.filter(
        (e) => e.accion === "asignar_sistema" || e.accion === "asignar_migracion"
      ).length;
      resumen.bloqueosRegistrados = plan.entradas.filter((e) => e.accion === "bloquear").length;
      resumen.revisionCreada = !contexto.revisionExistente;
      resumen.sinCambios = plan.entradas.filter((e) => e.accion === "sin_cambios").length;
    }
    return armarResultado(
      "diagnostico",
      false,
      contexto,
      plan,
      contexto.perfilMigracion?.id ?? null,
      resumen
    );
  }

  return getDb().transaction(async (tx) => {
    await bloquearGestion(tx);
    // Releer dentro de la transacción con el bloqueo tomado: dos ejecuciones
    // simultáneas se serializan y la segunda ve lo que hizo la primera.
    const contexto = await leerContexto(tx);
    const plan = planificarMigracion(contexto.diagnostico, {
      yaAsignadas: contexto.yaAsignadas,
      perfilMigracion: contexto.perfilMigracion,
    });
    const resumen = vacio();
    if (plan.precondiciones.length > 0 || plan.conflictos.length > 0) {
      return armarResultado("aplicado", false, contexto, plan, contexto.perfilMigracion?.id ?? null, resumen);
    }

    const organizacionId = contexto.organizaciones[0]!;
    let perfilMigracionId = contexto.perfilMigracion?.origen === "migracion" ? contexto.perfilMigracion.id : null;

    const necesitaPerfil = plan.entradas.some((e) => e.accion === "asignar_migracion");
    if (necesitaPerfil && !perfilMigracionId) {
      perfilMigracionId = nuevoPerfilId();
      await tx.insert(schema.permissionProfile).values({
        id: perfilMigracionId,
        organizationId: organizacionId,
        name: NOMBRE_PERFIL_MIGRACION,
        origin: "migracion",
      });
      if (PERMISOS_MIGRACION.length > 0) {
        await tx.insert(schema.permissionProfileGrant).values(
          PERMISOS_MIGRACION.map((c) => ({
            organizationId: organizacionId,
            profileId: perfilMigracionId!,
            permissionKey: c.permiso,
            scope: c.alcance,
          }))
        );
      }
      resumen.perfilesCreados += 1;
    }

    for (const entrada of plan.entradas) {
      if (entrada.accion === "conservar_propietario") continue;
      if (entrada.accion === "sin_cambios") {
        resumen.sinCambios += 1;
        continue;
      }

      const valores =
        entrada.accion === "asignar_sistema"
          ? { systemProfile: entrada.clave, profileId: null, unassignedReason: null }
          : entrada.accion === "asignar_migracion"
            ? { systemProfile: null, profileId: perfilMigracionId, unassignedReason: null }
            : { systemProfile: null, profileId: null, unassignedReason: entrada.motivo };

      const insertadas = await tx
        .insert(schema.memberProfile)
        .values({
          memberId: entrada.membresiaId,
          organizationId: organizacionId,
          ...valores,
          version: 1,
        })
        .onConflictDoNothing()
        .returning({ memberId: schema.memberProfile.memberId });
      if (insertadas.length === 0) {
        resumen.sinCambios += 1;
        continue;
      }

      if (entrada.accion === "bloquear") {
        resumen.bloqueosRegistrados += 1;
        await registrarAuditoria(tx, {
          organizationId: organizacionId,
          actor: { tipo: "sistema" },
          accion: "migracion.sin_asignar",
          resultado: "denegado",
          objetivoTipo: "membresia",
          objetivoId: entrada.membresiaId,
          despues: { motivo: entrada.motivo },
        });
      } else {
        resumen.asignacionesCreadas += 1;
        await registrarAuditoria(tx, {
          organizationId: organizacionId,
          actor: { tipo: "sistema" },
          accion: "migracion.asignada",
          resultado: "permitido",
          objetivoTipo: "membresia",
          objetivoId: entrada.membresiaId,
          despues:
            entrada.accion === "asignar_sistema"
              ? { perfilSistema: entrada.clave }
              : { perfilId: perfilMigracionId! },
        });
      }
    }

    if (!contexto.revisionExistente) {
      const insertada = await tx
        .insert(schema.permissionReview)
        .values({ organizationId: organizacionId })
        .onConflictDoNothing()
        .returning({ organizationId: schema.permissionReview.organizationId });
      if (insertada.length > 0) resumen.revisionCreada = true;
    }

    return armarResultado("aplicado", true, contexto, plan, perfilMigracionId, resumen);
  });
}

/** Confirma el aviso de revisión (solo Propietario). Idempotente y auditado. */
export async function confirmarRevision(actor: { organizationId: string; userId: string }): Promise<{
  confirmada: boolean;
  sinCambios: boolean;
}> {
  return conGestion(actor, "equipo.perfiles", async (tx: Transaccion) => {
    const [revision] = await tx
      .select({
        organizationId: schema.permissionReview.organizationId,
        confirmedAt: schema.permissionReview.confirmedAt,
      })
      .from(schema.permissionReview)
      .where(scoped(schema.permissionReview.organizationId, actor.organizationId))
      .limit(1);
    if (!revision) {
      throw new ErrorPermisos(409, "sin_revision", "No hay un aviso de revisión de migración en este negocio");
    }
    if (revision.confirmedAt) return { confirmada: true, sinCambios: true };

    await tx
      .update(schema.permissionReview)
      .set({ confirmedAt: new Date(), confirmedByUserId: actor.userId })
      .where(scoped(schema.permissionReview.organizationId, actor.organizationId));
    await registrarAuditoria(tx, {
      organizationId: actor.organizationId,
      actor: { tipo: "sesion", id: actor.userId },
      accion: "migracion.revision_confirmada",
      resultado: "permitido",
      objetivoTipo: "organizacion",
      objetivoId: actor.organizationId,
    });
    return { confirmada: true, sinCambios: false };
  });
}

/** Confirmación distinta a la revisión histórica, que solo descartaba el aviso. */
export async function aplicarPoliticaRevisada(actor: { organizationId: string; userId: string }) {
  return conGestion(actor, "equipo.perfiles", async (tx) => {
    if (await politicaAplicada(actor.organizationId, tx)) return { activa: true, sinCambios: true };
    const contexto = await leerContexto(tx);
    if (!contexto.revisionExistente || contexto.organizaciones.length !== 1 ||
        contexto.organizaciones[0] !== actor.organizationId) {
      throw new ErrorPermisos(409, "sin_revision", "Aplica primero la migración de perfiles en un negocio válido");
    }
    const filas = await tx.select({ usuario: schema.member.userId, rol: schema.member.role, id: schema.member.id })
      .from(schema.member).where(scoped(schema.member.organizationId, actor.organizationId));
    const propietarios = new Set(filas.filter((f) => f.rol === "owner").map((f) => f.usuario));
    const vistas = new Set<string>();
    for (const f of filas) {
      if (propietarios.has(f.usuario)) continue;
      if (!esRolBase(f.rol) || vistas.has(f.usuario) || !contexto.yaAsignadas.has(f.id)) {
        throw new ErrorPermisos(409, "requiere_revision", "Hay membresías pendientes o ambiguas; revisa el diagnóstico antes de aplicar permisos");
      }
      vistas.add(f.usuario);
    }
    await tx.update(schema.permissionReview)
      .set({ confirmedAt: new Date(), confirmedByUserId: actor.userId })
      .where(scoped(schema.permissionReview.organizationId, actor.organizationId));
    await registrarAuditoria(tx, {
      organizationId: actor.organizationId, actor: { tipo: "sesion", id: actor.userId },
      accion: ACCION_APLICAR_POLITICA, resultado: "permitido", objetivoTipo: "organizacion",
      objetivoId: actor.organizationId,
    });
    return { activa: true, sinCambios: false };
  });
}
