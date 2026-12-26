import type { Membresia } from "./identidad";

/**
 * 098 — Qué membresía cuenta y a qué perfil correspondería al migrar. Puro.
 * Una instalación = un negocio con varios empleados.
 */

/** Roles base legibles. Compuestos, vacíos o desconocidos no conceden nada. */
export const ROLES_BASE = ["owner", "admin", "member"] as const;

export function esRolBase(rol: string): boolean {
  return (ROLES_BASE as readonly string[]).includes(rol);
}

const porId = (a: Membresia, b: Membresia) => a.membresiaId.localeCompare(b.membresiaId);

/**
 * La membresía que vale en el negocio, igual para sesión, API y OAuth. Con
 * varias filas de la misma persona: la de `owner` exacto si la hay; si no,
 * discrepar da el menor privilegio. Sin ninguna fila legible, ninguna.
 */
export function resolverMembresia(membresias: readonly Membresia[], organizacionId: string): Membresia | null {
  const propias = membresias.filter((m) => m.organizacionId === organizacionId).sort(porId);
  const propietaria = propias.find((m) => m.rolBase === "owner");
  if (propietaria) return propietaria;
  const legible = propias.find((m) => esRolBase(m.rolBase));
  if (!legible) return null;
  return propias.every((m) => m.rolBase === legible.rolBase) ? legible : { ...legible, rolBase: "member" };
}

/**
 * Rol que ven sesión, API y OAuth en el negocio, o null sin membresía. Con una
 * sola fila es su valor tal cual (compuesto o desconocido incluidos: nunca pasa
 * por `owner` ni `admin`, y D-4 sigue abierta). Con varias decide
 * `resolverMembresia`; sin ninguna legible queda vacío.
 */
export function rolDeCompatibilidad(membresias: readonly Membresia[], organizacionId: string): string | null {
  const propias = membresias.filter((m) => m.organizacionId === organizacionId);
  if (propias.length <= 1) return propias[0]?.rolBase ?? null;
  return resolverMembresia(propias, organizacionId)?.rolBase ?? "";
}

export type MotivoBloqueo = "rol_compuesto" | "rol_desconocido" | "membresia_ambigua" | "membresia_repetida";

export type Destino =
  | { membresiaId: string; destino: "propietario" | "admin" | "equipo_transitorio" }
  | { membresiaId: string; destino: "bloqueada"; motivo: MotivoBloqueo };

/** Impiden asignar. No cambian quién puede entrar: piden revisión manual. */
export type Precondicion = "sin_organizacion" | "varias_organizaciones" | "sin_propietario";

export type Diagnostico = {
  precondiciones: Precondicion[];
  avisos: "varios_propietarios"[];
  destinos: Destino[];
};

/**
 * Qué asignaría la migración (compatibilidad §2). Solo diagnostica: la escritura
 * es 2.1.4. Una instalación es un negocio; con cero o varias organizaciones, o
 * sin un `owner` exacto, no se asigna nada. Nadie asciende.
 */
export function diagnosticarAsignaciones(
  organizaciones: readonly string[],
  membresias: readonly (Membresia & { usuarioId: string })[]
): Diagnostico {
  const bloqueo = (p: Precondicion): Diagnostico => ({ precondiciones: [p], avisos: [], destinos: [] });
  const [organizacionId] = organizaciones;
  if (!organizacionId) return bloqueo("sin_organizacion");
  if (organizaciones.length > 1) return bloqueo("varias_organizaciones");

  const porPersona = new Map<string, (Membresia & { usuarioId: string })[]>();
  for (const m of membresias.filter((x) => x.organizacionId === organizacionId).sort(porId)) {
    porPersona.set(m.usuarioId, [...(porPersona.get(m.usuarioId) ?? []), m]);
  }

  const destinos: Destino[] = [];
  let propietarios = 0;
  for (const filas of porPersona.values()) {
    const propietaria = filas.find((m) => m.rolBase === "owner");
    if (propietaria) propietarios += 1;
    const distintas = new Set(filas.map((m) => m.rolBase)).size > 1;
    for (const fila of filas) {
      const { membresiaId, rolBase } = fila;
      const bloqueada = (motivo: MotivoBloqueo) => destinos.push({ membresiaId, destino: "bloqueada", motivo });
      if (fila === propietaria) destinos.push({ membresiaId, destino: "propietario" });
      else if (propietaria) bloqueada("membresia_repetida");
      else if (distintas) bloqueada("membresia_ambigua");
      else if (rolBase === "admin") destinos.push({ membresiaId, destino: "admin" });
      else if (rolBase === "member") destinos.push({ membresiaId, destino: "equipo_transitorio" });
      else bloqueada(rolBase.includes(",") ? "rol_compuesto" : "rol_desconocido");
    }
  }

  if (propietarios === 0) return bloqueo("sin_propietario");
  return { precondiciones: [], avisos: propietarios > 1 ? ["varios_propietarios"] : [], destinos };
}
