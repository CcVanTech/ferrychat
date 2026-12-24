import { ETIQUETA_PERFIL_SISTEMA } from "@/lib/permisos/etiquetas";
import type { ClavePerfil } from "@/lib/permisos/perfiles";

/**
 * #14 — Perfil comercial que muestra Ajustes → Equipo. Es distinto del rol
 * técnico (`owner`/`admin`/`member`): una persona con rol técnico `member`
 * puede tener asignado Bodega, Vendedor o un perfil personalizado.
 */
export type PerfilComercial =
  | { tipo: "sistema"; clave: ClavePerfil }
  | { tipo: "personalizado"; id: string; nombre: string; origen?: "personalizado" | "migracion" }
  | { tipo: "sin_asignar"; motivo?: string | null }
  | { tipo: "desconocido" };

export type MiembroConPerfil = {
  rolBase: string;
  perfil?: PerfilComercial | null;
};

export type ResumenPerfilEquipo = {
  texto: string;
  /** Hay perfil asignado, pero la política todavía no controla accesos. */
  pendienteDeAplicar: boolean;
  sinPerfil: boolean;
  /** Rol técnico visible solo para quien no es propietario; null en propietario. */
  rolTecnico: string | null;
};

function etiquetaRolTecnico(rolBase: string): string {
  if (rolBase === "admin") return "Admin";
  if (rolBase === "member") return "Miembro";
  return rolBase || "Miembro";
}

export function resumenPerfilEquipo(
  miembro: MiembroConPerfil,
  politicaActiva: boolean
): ResumenPerfilEquipo {
  if (miembro.rolBase === "owner") {
    return {
      texto: "Propietario",
      pendienteDeAplicar: false,
      sinPerfil: false,
      rolTecnico: null,
    };
  }

  const rolTecnico = etiquetaRolTecnico(miembro.rolBase);
  const perfil = miembro.perfil;

  if (!perfil || perfil.tipo === "sin_asignar") {
    return { texto: "Sin perfil", pendienteDeAplicar: false, sinPerfil: true, rolTecnico };
  }
  if (perfil.tipo === "desconocido") {
    return { texto: "Perfil desconocido", pendienteDeAplicar: false, sinPerfil: false, rolTecnico };
  }
  if (perfil.tipo === "sistema") {
    return {
      texto: ETIQUETA_PERFIL_SISTEMA[perfil.clave] ?? "Perfil desconocido",
      pendienteDeAplicar: !politicaActiva,
      sinPerfil: false,
      rolTecnico,
    };
  }
  return {
    texto: perfil.nombre.trim() || "Perfil personalizado",
    pendienteDeAplicar: !politicaActiva,
    sinPerfil: false,
    rolTecnico,
  };
}
