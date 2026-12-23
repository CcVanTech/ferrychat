import { definicionDe, esPermiso } from "./catalogo";
import { esPerfilSistema, type Perfil } from "./perfiles";

/**
 * 098 — Reglas puras de las excepciones individuales (contrato §3–§4).
 * `heredar` retira la excepción; `permitir` y `denegar` quedan acotados por
 * los límites del catálogo. D-10 sigue abierta: ningún personalizado recibe
 * `abonos.anular` ni siquiera por excepción.
 */

export type EfectoExcepcion = "permitir" | "denegar" | "heredar";

export type MotivoExcepcionInvalida =
  | "permiso_desconocido"
  | "protegido"
  | "efecto_desconocido"
  | "perfil_desconocido"
  | "solo_por_excepcion"
  | "nunca_en_perfil"
  | "solo_predefinidos";

export function esEfectoExcepcion(valor: string): valor is EfectoExcepcion {
  return valor === "permitir" || valor === "denegar" || valor === "heredar";
}

export function validarExcepcion(
  perfil: Perfil | null,
  permiso: string,
  efecto: string
): { ok: true } | { ok: false; motivo: MotivoExcepcionInvalida } {
  if (!esPermiso(permiso)) return { ok: false, motivo: "permiso_desconocido" };
  const def = definicionDe(permiso);
  if (def.protegido) return { ok: false, motivo: "protegido" };
  if (!esEfectoExcepcion(efecto)) return { ok: false, motivo: "efecto_desconocido" };
  if (efecto === "heredar") return { ok: true };
  if (!perfil) return { ok: false, motivo: "perfil_desconocido" };

  let clave: string | null = null;
  if (perfil.tipo === "sistema") {
    if (!esPerfilSistema(perfil.clave)) return { ok: false, motivo: "perfil_desconocido" };
    clave = perfil.clave;
  } else if (perfil.tipo !== "personalizado") {
    return { ok: false, motivo: "perfil_desconocido" };
  }

  if (def.soloPorExcepcionEn && clave !== def.soloPorExcepcionEn) return { ok: false, motivo: "solo_por_excepcion" };
  if (clave && (def.nuncaPorExcepcionEn as readonly string[] | undefined)?.includes(clave)) {
    return { ok: false, motivo: "nunca_en_perfil" };
  }
  if (def.soloPredefinidos && !clave) return { ok: false, motivo: "solo_predefinidos" };
  return { ok: true };
}
