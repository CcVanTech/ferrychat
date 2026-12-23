import { ALCANCE_VIGENTE } from "./catalogo";
import type { Diagnostico, Destino, MotivoBloqueo, Precondicion } from "./membresia";
import { EQUIPO_TRANSITORIO, type ClavePerfil, type Concesion } from "./perfiles";

/**
 * 098 — Plan puro de la asignación de perfiles a usuarios existentes
 * (compatibilidad §2). D-4, D-5 y D-10 siguen abiertas: el plan no adivina
 * roles ilegibles, no elige organización por orden, no asciende a nadie y
 * bloquea lo ambiguo con un motivo de catálogo cerrado.
 */

export const NOMBRE_PERFIL_MIGRACION = "Equipo (transitorio)";

/** Lo de Vendedor más existencias; nunca incluye protegidos ni `abonos.anular`. */
export const PERMISOS_MIGRACION: readonly Concesion[] = EQUIPO_TRANSITORIO.map((permiso) => ({
  permiso,
  alcance: ALCANCE_VIGENTE,
}));

export type ConflictoMigracion = "perfil_migracion_ocupado";

export type AccionMigracion =
  | { membresiaId: string; accion: "conservar_propietario" }
  | { membresiaId: string; accion: "sin_cambios"; estado: "ya_asignada" | "ya_bloqueada" }
  | { membresiaId: string; accion: "asignar_sistema"; clave: ClavePerfil }
  | { membresiaId: string; accion: "asignar_migracion" }
  | { membresiaId: string; accion: "bloquear"; motivo: MotivoBloqueo };

export type PlanMigracion = {
  precondiciones: Precondicion[];
  avisos: Diagnostico["avisos"];
  conflictos: ConflictoMigracion[];
  entradas: AccionMigracion[];
};

export type ContextoPlanMigracion = {
  /** Membresías que ya tienen fila en `member_profile`: no se vuelven a tocar. */
  yaAsignadas: ReadonlySet<string>;
  perfilMigracion: { id: string; origen: "migracion" | "personalizado" } | null;
};

function entradaDeDestino(destino: Destino, yaAsignada: boolean): AccionMigracion {
  const { membresiaId } = destino;
  if (destino.destino === "bloqueada") {
    return yaAsignada
      ? { membresiaId, accion: "sin_cambios", estado: "ya_bloqueada" }
      : { membresiaId, accion: "bloquear", motivo: destino.motivo };
  }
  if (destino.destino === "propietario") return { membresiaId, accion: "conservar_propietario" };
  if (yaAsignada) return { membresiaId, accion: "sin_cambios", estado: "ya_asignada" };
  return destino.destino === "admin"
    ? { membresiaId, accion: "asignar_sistema", clave: "admin" }
    : { membresiaId, accion: "asignar_migracion" };
}

export function planificarMigracion(
  diagnostico: Diagnostico,
  contexto: ContextoPlanMigracion
): PlanMigracion {
  if (diagnostico.precondiciones.length > 0) {
    return {
      precondiciones: [...diagnostico.precondiciones],
      avisos: [...diagnostico.avisos],
      conflictos: [],
      entradas: [],
    };
  }

  // El orden solo hace determinista la salida; nunca decide un destino.
  const entradas = diagnostico.destinos
    .map((destino) => entradaDeDestino(destino, contexto.yaAsignadas.has(destino.membresiaId)))
    .sort((a, b) => a.membresiaId.localeCompare(b.membresiaId));

  const necesitaPerfilMigracion = entradas.some((e) => e.accion === "asignar_migracion");
  if (necesitaPerfilMigracion && contexto.perfilMigracion?.origen === "personalizado") {
    return {
      precondiciones: [],
      avisos: [...diagnostico.avisos],
      conflictos: ["perfil_migracion_ocupado"],
      entradas: [],
    };
  }

  return {
    precondiciones: [],
    avisos: [...diagnostico.avisos],
    conflictos: [],
    entradas,
  };
}
