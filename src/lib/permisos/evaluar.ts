import {
  ALCANCE_VIGENTE,
  definicionDe,
  esPermiso,
  permiteExcepcionEn,
  PERMISOS,
  type AlcanceCredencial,
  type Modulo,
  type Permiso,
} from "./catalogo";
import { esRolBase } from "./membresia";
import { esPerfilSistema, PERMISOS_PERFIL, type ClavePerfil, type Perfil } from "./perfiles";

/**
 * 098 — Evaluador único y puro (contrato §3). El primero que deniega gana.
 * Las superficies lo aplican cuando la organización tiene la política activa.
 */

export type Sujeto = {
  usuarioId: string | null;
  membresia: { organizacionId: string; rolBase: string } | null;
  /** null = sin asignar. No cuenta para el propietario. */
  perfil: Perfil | null;
  excepciones: readonly { permiso: string; efecto: string }[];
  /** Presente cuando la petición llega con llave u OAuth: solo recorta. */
  credencial?: { alcances: readonly string[] };
};

export type Instancia = { organizacionId: string; modulos: Readonly<Record<Modulo, boolean>> };

/** Lo que la superficie exige además del permiso. */
export type Exigencia = { modulo?: Modulo; alcanceCredencial?: AlcanceCredencial };

export type Motivo =
  | "concedido"
  | "sin_identidad"
  | "sin_membresia"
  | "rol_ilegible"
  | "permiso_desconocido"
  | "modulo_apagado"
  | "protegido"
  | "sin_asignar"
  | "perfil_desconocido"
  | "alcance_no_disponible"
  | "excepcion_denegada"
  | "excepcion_invalida"
  | "sin_permiso"
  | "requisito_ausente"
  | "credencial_insuficiente";

export type Decision =
  | { permitido: true; motivo: "concedido"; alcance: "todos" }
  | { permitido: false; motivo: Exclude<Motivo, "concedido"> };

const no = (motivo: Exclude<Motivo, "concedido">): Decision => ({ permitido: false, motivo });

export function evaluar(sujeto: Sujeto, permiso: string, instancia: Instancia, exigencia: Exigencia = {}): Decision {
  if (!sujeto.usuarioId) return no("sin_identidad");
  const { membresia } = sujeto;
  if (!membresia || membresia.organizacionId !== instancia.organizacionId) return no("sin_membresia");
  if (!esRolBase(membresia.rolBase)) return no("rol_ilegible");
  if (!esPermiso(permiso)) return no("permiso_desconocido");

  const def = definicionDe(permiso);
  const modulos = [def.modulo, exigencia.modulo, sujeto.credencial ? ("api" as const) : undefined];
  if (modulos.some((m) => m !== undefined && instancia.modulos[m] !== true)) return no("modulo_apagado");

  if (membresia.rolBase !== "owner") {
    if (def.protegido) return no("protegido");
    const deLaPersona = porPerfilYExcepciones(sujeto, permiso);
    if (deLaPersona) return no(deLaPersona);
    // El requisito se mira sobre la persona: a la llave no se le piden más alcances.
    const persona = { ...sujeto, credencial: undefined };
    if (def.requiere?.some((r) => !evaluar(persona, r, instancia).permitido)) return no("requisito_ausente");
  }

  if (sujeto.credencial) {
    // La llave nunca concede: exige que la superficie declare su alcance, que la
    // credencial lo traiga y que el permiso admita ejercerse con él.
    const requerido = exigencia.alcanceCredencial;
    if (!requerido || !sujeto.credencial.alcances.includes(requerido) || !def.credencial?.includes(requerido)) {
      return no("credencial_insuficiente");
    }
  }

  return { permitido: true, motivo: "concedido", alcance: ALCANCE_VIGENTE };
}

/** El motivo para denegar a quien no es propietario, o null si el permiso le corresponde. */
function porPerfilYExcepciones(sujeto: Sujeto, permiso: Permiso): Exclude<Motivo, "concedido"> | null {
  const { perfil } = sujeto;
  if (!perfil) return "sin_asignar";

  let clave: ClavePerfil | null = null;
  let loIncluye: boolean;
  if (perfil.tipo === "sistema") {
    if (!esPerfilSistema(perfil.clave)) return "perfil_desconocido";
    clave = perfil.clave;
    loIncluye = PERMISOS_PERFIL[clave].has(permiso);
  } else if (perfil.tipo === "personalizado") {
    const concesiones = perfil.concesiones.filter((c) => c.permiso === permiso);
    // Un alcance reservado nunca se lee como «todos», ni con excepción.
    if (concesiones.some((c) => c.alcance !== ALCANCE_VIGENTE)) return "alcance_no_disponible";
    loIncluye = concesiones.length > 0 && !definicionDe(permiso).soloPorExcepcionEn;
  } else {
    return "perfil_desconocido";
  }

  if (!clave && definicionDe(permiso).soloPredefinidos) return "sin_permiso";

  const efectos = sujeto.excepciones.filter((e) => e.permiso === permiso).map((e) => e.efecto);
  if (efectos.includes("denegar")) return "excepcion_denegada";
  if (efectos.some((e) => e !== "permitir")) return "excepcion_invalida";
  if (efectos.length === 0) return loIncluye ? null : "sin_permiso";

  const def = definicionDe(permiso);
  if (!permiteExcepcionEn(permiso, clave)) return "excepcion_invalida";
  if (clave && (def.nuncaPorExcepcionEn as readonly string[] | undefined)?.includes(clave)) return "excepcion_invalida";
  return null;
}

/** Permisos que el sujeto tiene ahora por sí mismo (sin credencial). */
export function permisosDe(sujeto: Sujeto, instancia: Instancia): Permiso[] {
  const persona = { ...sujeto, credencial: undefined };
  return PERMISOS.filter((p) => evaluar(persona, p, instancia).permitido);
}

/**
 * Alta de cuentas: el propietario asigna cualquier perfil (también
 * personalizado); quien más tiene `equipo.alta` (el perfil Admin), solo
 * Vendedor o Bodega y sin superar sus propios permisos.
 */
export function puedeAsignarEnAlta(actor: Sujeto, destino: ClavePerfil | "personalizado", instancia: Instancia): boolean {
  if (!evaluar(actor, "equipo.alta", instancia).permitido) return false;
  if (actor.membresia?.rolBase === "owner") return destino === "personalizado" || esPerfilSistema(destino);
  if (destino !== "vendedor" && destino !== "bodega") return false;
  const todo: Instancia = { ...instancia, modulos: { pedidos: true, agenda: true, api: true } };
  const propios = new Set(permisosDe(actor, todo));
  return [...PERMISOS_PERFIL[destino]].every((p) => propios.has(p));
}
