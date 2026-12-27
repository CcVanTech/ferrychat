import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  ALCANCES_CREDENCIAL,
  definicionDe,
  PERMISOS,
  type AlcanceCredencial,
  type Modulo,
  type Permiso,
} from "@/lib/permisos/catalogo";
import { evaluar, type Instancia, type Motivo, type Sujeto } from "@/lib/permisos/evaluar";
import { resolverMembresia } from "@/lib/permisos/membresia";
import { esPerfilSistema, type ClavePerfil, type Perfil } from "@/lib/permisos/perfiles";
import { agendaEnabled } from "@/server/agenda/flag";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { pedidosEnabled } from "@/server/orders/flag";
import { ErrorPermisos } from "./errores";

/**
 * 098 — Cargador de permisos efectivos en servidor.
 *
 * Lee la membresía, la asignación de perfil, las concesiones y las
 * excepciones vigentes en cada petición, con `scoped()` y sin caché de sujeto
 * ni de módulos. El único que decide es el evaluador puro; aquí solo se arma
 * el sujeto y, si llega credencial, se le pasa el alcance que exige cada
 * permiso para que la evalúe como techo (nunca concede).
 */

type Lector = Pick<ReturnType<typeof getDb>, "select">;

const idSchema = z.string().trim().min(1).max(160).regex(/^[A-Za-z0-9_.:-]+$/);
const credencialSchema = z
  .object({ alcances: z.array(z.enum(ALCANCES_CREDENCIAL)).max(ALCANCES_CREDENCIAL.length) })
  .strict();
const contextoMiembroSchema = z
  .object({
    organizationId: idSchema,
    memberId: idSchema,
    credencial: credencialSchema.optional(),
  })
  .strict();
const contextoUsuarioSchema = z
  .object({
    organizationId: idSchema,
    userId: idSchema,
    credencial: credencialSchema.optional(),
  })
  .strict();

export type ContextoEfectivoMiembro = {
  organizationId: string;
  memberId: string;
  credencial?: { alcances: readonly string[] };
};
export type ContextoEfectivoUsuario = {
  organizationId: string;
  userId: string;
  credencial?: { alcances: readonly string[] };
};

export type PerfilEfectivo =
  | "propietario"
  | ClavePerfil
  | "personalizado"
  | "sin_asignar"
  | "desconocido"
  | "sin_membresia";

export type EfectivoPermiso = { permiso: Permiso; permitido: boolean; motivo: Motivo };

export type Efectivos = {
  organizationId: string;
  userId: string;
  /** Membresía objetivo; null al consultar por usuario sin una fila aplicable. */
  miembroId: string | null;
  /** Membresía cuya asignación y excepciones se leyeron (resuelta como la sesión). */
  membresiaVigenteId: string | null;
  rolBase: string | null;
  perfil: PerfilEfectivo;
  modulos: Readonly<Record<Modulo, boolean>>;
  credencial: { alcances: AlcanceCredencial[] } | null;
  permitidos: Permiso[];
  detalle: EfectivoPermiso[];
};

function contextoInvalido(): never {
  throw new ErrorPermisos(422, "contexto_invalido", "El contexto de permisos no es válido");
}

function validarCredencial(valor: unknown): { alcances: AlcanceCredencial[] } | undefined {
  if (valor === undefined || valor === null) return undefined;
  const parsed = credencialSchema.safeParse(valor);
  if (!parsed.success) contextoInvalido();
  return { alcances: [...new Set(parsed.data.alcances)] };
}

function validarMiembro(contexto: unknown): {
  organizationId: string;
  memberId: string;
  credencial?: { alcances: AlcanceCredencial[] };
} {
  const parsed = contextoMiembroSchema.safeParse(contexto);
  if (!parsed.success) contextoInvalido();
  return {
    organizationId: parsed.data.organizationId,
    memberId: parsed.data.memberId,
    credencial: validarCredencial(parsed.data.credencial),
  };
}

function validarUsuario(contexto: unknown): {
  organizationId: string;
  userId: string;
  credencial?: { alcances: AlcanceCredencial[] };
} {
  const parsed = contextoUsuarioSchema.safeParse(contexto);
  if (!parsed.success) contextoInvalido();
  return {
    organizationId: parsed.data.organizationId,
    userId: parsed.data.userId,
    credencial: validarCredencial(parsed.data.credencial),
  };
}

/** Se lee en cada petición; los flags ya leen `process.env` directo. Sin caché. */
function modulosActuales(): Record<Modulo, boolean> {
  return {
    pedidos: pedidosEnabled(),
    agenda: agendaEnabled(),
    api: apiV1Enabled(),
  };
}

/**
 * Evalúa un permiso pasando por el evaluador único. Con credencial, elige el
 * alcance que la credencial trae y el permiso admite; si no hay ninguno, deja
 * que el evaluador deniegue por `credencial_insuficiente` (después de aplicar
 * módulos, protegidos, perfil y excepciones).
 */
function evaluarEfectivo(sujeto: Sujeto, permiso: Permiso, instancia: Instancia) {
  if (!sujeto.credencial) return evaluar(sujeto, permiso, instancia);
  const def = definicionDe(permiso);
  const alcance =
    (def.credencial ?? []).find((a) => sujeto.credencial!.alcances.includes(a)) ?? def.credencial?.[0];
  return evaluar(sujeto, permiso, instancia, {
    alcanceCredencial: alcance as AlcanceCredencial | undefined,
  });
}

type PerfilYCargado = {
  perfil: Perfil | null;
  etiqueta: PerfilEfectivo;
  excepciones: { permiso: string; efecto: string }[];
};

async function cargarPerfilYExcepciones(
  lector: Lector,
  organizationId: string,
  memberId: string
): Promise<PerfilYCargado> {
  const [asignacion] = await lector
    .select({
      systemProfile: schema.memberProfile.systemProfile,
      profileId: schema.memberProfile.profileId,
    })
    .from(schema.memberProfile)
    .where(
      scoped(schema.memberProfile.organizationId, organizationId, eq(schema.memberProfile.memberId, memberId))
    )
    .limit(1);

  let perfil: Perfil | null = null;
  let etiqueta: PerfilEfectivo = "sin_asignar";

  if (asignacion?.systemProfile) {
    if (esPerfilSistema(asignacion.systemProfile)) {
      perfil = { tipo: "sistema", clave: asignacion.systemProfile };
      etiqueta = asignacion.systemProfile;
    } else {
      // Un valor corrupto se entrega al evaluador para que deniegue por
      // `perfil_desconocido`; nunca se interpreta como un predefinido válido.
      perfil = { tipo: "sistema", clave: asignacion.systemProfile as ClavePerfil };
      etiqueta = "desconocido";
    }
  } else if (asignacion?.profileId) {
    const [existente] = await lector
      .select({ id: schema.permissionProfile.id })
      .from(schema.permissionProfile)
      .where(
        scoped(
          schema.permissionProfile.organizationId,
          organizationId,
          eq(schema.permissionProfile.id, asignacion.profileId)
        )
      )
      .limit(1);
    if (!existente) {
      perfil = { tipo: "otro" } as unknown as Perfil;
      etiqueta = "desconocido";
    } else {
      const concesiones = await lector
        .select({
          permiso: schema.permissionProfileGrant.permissionKey,
          alcance: schema.permissionProfileGrant.scope,
        })
        .from(schema.permissionProfileGrant)
        .where(
          scoped(
            schema.permissionProfileGrant.organizationId,
            organizationId,
            eq(schema.permissionProfileGrant.profileId, asignacion.profileId)
          )
        );
      perfil = { tipo: "personalizado", concesiones };
      etiqueta = "personalizado";
    }
  }

  const excepciones = await lector
    .select({
      permiso: schema.memberPermissionException.permissionKey,
      efecto: schema.memberPermissionException.effect,
    })
    .from(schema.memberPermissionException)
    .where(
      scoped(
        schema.memberPermissionException.organizationId,
        organizationId,
        eq(schema.memberPermissionException.memberId, memberId)
      )
    );

  return { perfil, etiqueta, excepciones };
}

function calcular(
  organizationId: string,
  sujeto: Sujeto,
  datos: {
    userId: string;
    miembroId: string | null;
    membresiaVigenteId: string | null;
    rolBase: string | null;
    perfil: PerfilEfectivo;
  }
): Efectivos {
  const modulos = modulosActuales();
  const instancia: Instancia = { organizacionId: organizationId, modulos };
  const detalle: EfectivoPermiso[] = PERMISOS.map((permiso) => {
    const decision = evaluarEfectivo(sujeto, permiso, instancia);
    return { permiso, permitido: decision.permitido, motivo: decision.motivo };
  });
  return {
    organizationId,
    ...datos,
    modulos,
    credencial: sujeto.credencial
      ? {
          alcances: sujeto.credencial.alcances.filter((a): a is AlcanceCredencial =>
            (ALCANCES_CREDENCIAL as readonly string[]).includes(a)
          ),
        }
      : null,
    permitidos: detalle.filter((d) => d.permitido).map((d) => d.permiso),
    detalle,
  };
}

/** Permisos efectivos de una membresía concreta, leídos en esta petición. */
export async function cargarEfectivosDeMiembro(
  contexto: ContextoEfectivoMiembro,
  lector: Lector = getDb()
): Promise<Efectivos> {
  const ctx = validarMiembro(contexto);
  const [objetivo] = await lector
    .select({
      id: schema.member.id,
      organizationId: schema.member.organizationId,
      userId: schema.member.userId,
      role: schema.member.role,
    })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, ctx.organizationId, eq(schema.member.id, ctx.memberId)))
    .limit(1);
  if (!objetivo) throw new ErrorPermisos(404, "not_found", "Miembro no encontrado");

  // Misma resolución que sesión/API/OAuth para filas repetidas; si no hay rol
  // legible, se evalúa el rol crudo para que el evaluador diga `rol_ilegible`.
  const filas = await lector
    .select({
      id: schema.member.id,
      organizationId: schema.member.organizationId,
      userId: schema.member.userId,
      role: schema.member.role,
    })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, ctx.organizationId, eq(schema.member.userId, objetivo.userId)));
  const resuelta = resolverMembresia(
    filas.map((f) => ({ membresiaId: f.id, organizacionId: f.organizationId, rolBase: f.role })),
    ctx.organizationId
  );
  const vigente = filas.length > 1 && resuelta?.rolBase !== "owner"
    ? { membresiaId: null, rolBase: "" }
    : resuelta ?? { membresiaId: objetivo.id, rolBase: objetivo.role };

  const cargado = vigente.membresiaId
    ? await cargarPerfilYExcepciones(lector, ctx.organizationId, vigente.membresiaId)
    : { perfil: null, excepciones: [], etiqueta: "desconocido" as const };
  const esPropietario = vigente.rolBase === "owner";
  const sujeto: Sujeto = {
    usuarioId: objetivo.userId,
    membresia: { organizacionId: ctx.organizationId, rolBase: vigente.rolBase },
    perfil: esPropietario ? null : cargado.perfil,
    excepciones: esPropietario ? [] : cargado.excepciones,
    credencial: ctx.credencial ? { alcances: ctx.credencial.alcances } : undefined,
  };
  return calcular(ctx.organizationId, sujeto, {
    userId: objetivo.userId,
    miembroId: objetivo.id,
    membresiaVigenteId: vigente.membresiaId,
    rolBase: vigente.rolBase,
    perfil: esPropietario ? "propietario" : cargado.etiqueta,
  });
}

/**
 * Permisos efectivos de una persona en la organización, resolviendo sus filas
 * como sesión/API/OAuth (gana `owner`; sin propietario, no toma un perfil de
 * una fila repetida). Sin membresía, el evaluador deniega con `sin_membresia`.
 */
export async function cargarEfectivosDeUsuario(
  contexto: ContextoEfectivoUsuario,
  lector: Lector = getDb()
): Promise<Efectivos> {
  const { organizationId, sujeto, datos } = await cargarSujetoDeUsuario(contexto, lector);
  return calcular(organizationId, sujeto, datos);
}

/** El mismo sujeto que evalúa `cargarEfectivosDeUsuario`, para reglas que necesitan el evaluador. */
export async function cargarSujetoDeUsuario(contexto: ContextoEfectivoUsuario, lector: Lector = getDb()) {
  const ctx = validarUsuario(contexto);
  const filas = await lector
    .select({
      id: schema.member.id,
      organizationId: schema.member.organizationId,
      userId: schema.member.userId,
      role: schema.member.role,
    })
    .from(schema.member)
    .where(scoped(schema.member.organizationId, ctx.organizationId, eq(schema.member.userId, ctx.userId)));

  if (filas.length === 0) {
    const sujeto: Sujeto = {
      usuarioId: ctx.userId,
      membresia: null,
      perfil: null,
      excepciones: [],
      credencial: ctx.credencial ? { alcances: ctx.credencial.alcances } : undefined,
    };
    return { organizationId: ctx.organizationId, sujeto, datos: {
      userId: ctx.userId,
      miembroId: null,
      membresiaVigenteId: null,
      rolBase: null,
      perfil: "sin_membresia" as PerfilEfectivo,
    } };
  }

  const resuelta = resolverMembresia(
    filas.map((f) => ({ membresiaId: f.id, organizacionId: f.organizationId, rolBase: f.role })),
    ctx.organizationId
  );
  const ordenadas = [...filas].sort((a, b) => a.id.localeCompare(b.id));
  const ambigua = filas.length > 1 && resuelta?.rolBase !== "owner";
  const vigente = ambigua
    ? { membresiaId: null, rolBase: "" }
    : resuelta ?? { membresiaId: ordenadas[0]!.id, rolBase: ordenadas[0]!.role };

  const cargado = vigente.membresiaId
    ? await cargarPerfilYExcepciones(lector, ctx.organizationId, vigente.membresiaId)
    : { perfil: null, excepciones: [], etiqueta: "desconocido" as const };
  const esPropietario = vigente.rolBase === "owner";
  const sujeto: Sujeto = {
    usuarioId: ctx.userId,
    membresia: { organizacionId: ctx.organizationId, rolBase: vigente.rolBase },
    perfil: esPropietario ? null : cargado.perfil,
    excepciones: esPropietario ? [] : cargado.excepciones,
    credencial: ctx.credencial ? { alcances: ctx.credencial.alcances } : undefined,
  };
  return { organizationId: ctx.organizationId, sujeto, datos: {
    userId: ctx.userId,
    miembroId: vigente.membresiaId,
    membresiaVigenteId: vigente.membresiaId,
    rolBase: vigente.rolBase,
    perfil: (esPropietario ? "propietario" : cargado.etiqueta) as PerfilEfectivo,
  } };
}
