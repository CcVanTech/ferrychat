import type { ClavePerfil } from "@/lib/permisos/perfiles";

/** 123 — Formas de la API de Equipo y su cliente, sin cambios de contrato. */

export type PerfilSistema = { clave: ClavePerfil; permisos: string[] };
export type PerfilGuardado = { id: string; nombre: string; origen: "personalizado" | "migracion"; permisos: string[] };
export type MiembroPermisos = {
  id: string;
  userId: string;
  nombre: string;
  correo: string;
  rolBase: string;
  esPropietario: boolean;
  perfil:
    | { tipo: "sistema"; clave: ClavePerfil }
    | { tipo: "personalizado"; id: string }
    | { tipo: "sin_asignar"; motivo: string | null };
  version: number;
  excepciones: { permiso: string; efecto: string }[];
};
/** Con qué perfiles puede crear cuentas quien mira (`GET /api/settings/team`). */
export type OpcionesDeAlta = {
  perfilObligatorio: boolean;
  sistema: ClavePerfil[];
  personalizados: { id: string; nombre: string }[];
};
export type Revision = { migrada: boolean; confirmada: boolean; migradaEn: string; confirmadaEn: string | null };
export type EstadoPermisos = {
  politicaActiva: boolean;
  perfilesSistema: PerfilSistema[];
  perfiles: PerfilGuardado[];
  permisosDelegables: string[];
  miembros: MiembroPermisos[];
  revision: Revision | null;
};

export async function mensajeDeError(res: Response | null): Promise<string> {
  if (!res) return "No se pudo conectar con el servidor";
  const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return data?.error?.message ?? "No se pudo completar la operación";
}

export async function pedir(url: string, method: string, body?: unknown): Promise<Response | null> {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
}
